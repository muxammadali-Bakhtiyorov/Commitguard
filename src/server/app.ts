import crypto from 'node:crypto';
import express from 'express';
import {
  type AuthenticatedRequest,
  extractUserApiKeys,
  redactApiKeysFromText,
  requireFirebaseAuth,
} from './auth.ts';
import {
  runCommitGuardPipeline,
  runCommitGuardPipelineStream,
} from './guardrailPipeline.ts';
import { lookupPublicEmailForPerson } from './freeSearch.ts';
import {
  getServerAiStatus,
  normalizeModel,
  runProfileChatUpdate,
  runProfilePdfImport,
  runScoutSearch,
  runWriterDraft,
  runWriterDraftBatch,
  testUserApiKey,
} from './outreachPipeline.ts';
import { runDeterministicSlopGate } from './slopGate.ts';
import {
  auditLedgerStore,
  getGoldenScenarios,
  getGoldVoiceSamples,
  getPmTasksStore,
  getPoliciesStore,
  getProductsStore,
  pendingDraftStore,
  pmTasksStore,
  policiesStore,
} from './store.ts';
import type {
  AccessibleModelId,
  AgentMode,
  ApiKeySlotId,
  AppLang,
  BusinessProfile,
  ChannelId,
  OutreachLead,
  OutreachProfile,
  PmTask,
  PolicyDocument,
  ProductItem,
  ProjectStatus,
  ToneProfile,
} from '../shared/types.ts';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Baseline browser security headers (intentionally omits X-Frame-Options for embedded preview)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

const standardJsonParser = express.json({ limit: '1mb' });
const pdfJsonParser = express.json({ limit: '12mb' });
app.use((req, res, next) => {
  if (req.path.endsWith('/profile/import-pdf')) {
    return pdfJsonParser(req, res, next);
  }
  return standardJsonParser(req, res, next);
});

// Bounded in-memory sliding-window rate limiter keyed by verified user ID (fallback: IP)
const rateBuckets = new Map<string, number[]>();
function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const now = Date.now();
    const actor = req.caller?.uid || req.ip || 'unknown';
    const key = `${bucketName}:${actor}`;
    const cutoff = now - windowMs;
    const recent = (rateBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSec}s and try again.`,
      });
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    if (rateBuckets.size > 500) {
      for (const [k, list] of rateBuckets.entries()) {
        if (list.length === 0 || list[list.length - 1] <= cutoff) {
          rateBuckets.delete(k);
        }
      }
    }
    return next();
  };
}
type Response = express.Response;
type NextFunction = express.NextFunction;

const limitAiHeavy = createRateLimiter('ai_heavy', 12, 60_000);
const limitAiStandard = createRateLimiter('ai_std', 24, 60_000);
const limitLookup = createRateLimiter('lookup', 40, 60_000);
const limitKeyTest = createRateLimiter('key_test', 15, 60_000);
const limitLight = createRateLimiter('light', 60, 60_000);

function resolveLang(raw: unknown): AppLang {
  if (raw === 'ru') return 'ru';
  if (raw === 'uz') return 'uz';
  return 'en';
}

function localizedError(
  err: unknown,
  lang: AppLang,
  fallbackEn: string,
  fallbackRu: string,
  fallbackUz: string,
  secrets: Array<string | undefined> = []
): string {
  if (err instanceof Error && err.message.trim()) {
    return secrets.length > 0 ? redactApiKeysFromText(err.message, secrets) : err.message;
  }
  if (lang === 'ru') return fallbackRu;
  if (lang === 'uz') return fallbackUz;
  return fallbackEn;
}

function userKeySecrets(userKeys: ReturnType<typeof extractUserApiKeys>): Array<string | undefined> {
  return [
    userKeys.gemini,
    userKeys.geminiScout,
    userKeys.openrouter,
    userKeys.groq,
    userKeys.customApiKey,
  ];
}

function sanitizeExcludeList(raw: unknown, maxItems = 150, maxLen = 200): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

const RECIPIENT_EMAIL_REGEX = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

function isValidRecipientEmail(raw: unknown): boolean {
  return typeof raw === 'string' && RECIPIENT_EMAIL_REGEX.test(raw.trim());
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'commitguard' });
});

// Read-only AI key presence & accessible models (never exposes secrets)
app.get('/api/v1/ai/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getServerAiStatus());
});

// Verify a user-supplied BYOK API key without storing or logging it
const VALID_KEY_SLOTS = new Set<ApiKeySlotId>([
  'gemini',
  'gemini_scout',
  'openrouter',
  'groq',
  'custom',
]);
app.post('/api/v1/keys/test', requireFirebaseAuth, limitKeyTest, async (req, res) => {
  const body = (req.body ?? {}) as { slot?: ApiKeySlotId; lang?: AppLang };
  const lang = resolveLang(body.lang);
  const slot = body.slot;
  if (!slot || !VALID_KEY_SLOTS.has(slot)) {
    return res.status(400).json({ error: 'Valid key slot is required.' });
  }
  const userKeys = extractUserApiKeys(req);
  try {
    const result = await testUserApiKey({ slot, userKeys, lang });
    return res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Key verification failed.';
    const safeMsg = redactApiKeysFromText(msg, [
      userKeys.gemini,
      userKeys.geminiScout,
      userKeys.openrouter,
      userKeys.groq,
      userKeys.customApiKey,
    ]);
    return res.status(400).json({ ok: false, error: safeMsg });
  }
});

// Free, zero-AI-token public email lookup from live web snippets
app.post('/api/v1/contacts/find-email', requireFirebaseAuth, limitLookup, async (req, res) => {
  const body = (req.body ?? {}) as { name?: string; organization?: string; sourceUrl?: string };
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 140) : '';
  const organization = typeof body.organization === 'string' ? body.organization.trim().slice(0, 160) : '';
  const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim().slice(0, 500) : '';
  if (!name) {
    return res.status(400).json({ error: 'Contact name is required.' });
  }
  try {
    const found = await lookupPublicEmailForPerson({
      name,
      organization,
      sourceUrl: sourceUrl || undefined,
    });
    return res.json({ found });
  } catch {
    return res.json({ found: null });
  }
});

// Full proactive outreach pipeline (SSE streaming: Scout AI -> Writer AI)
app.post('/api/v1/outreach/run', requireFirebaseAuth, limitAiHeavy, async (req, res) => {
  const userKeys = extractUserApiKeys(req);
  const body = (req.body ?? {}) as {
    prompt?: string;
    mode?: AgentMode;
    scoutModel?: AccessibleModelId;
    writerModel?: AccessibleModelId;
    count?: number;
    lang?: AppLang;
    includeSignature?: boolean;
    profile?: Partial<OutreachProfile>;
    campaignId?: string;
    excludeNames?: string[];
    excludeEmails?: string[];
    excludeUrls?: string[];
  };

  const lang = resolveLang(body.lang);
  const prompt = (typeof body.prompt === 'string' ? body.prompt : '').trim().slice(0, 1500);
  if (!prompt) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'Опишите, кого вы хотите найти и с какой целью написать.'
          : lang === 'uz'
            ? 'Kimni topishni va nima maqsadda xat yozishni tasvirlab bering.'
            : 'Describe who you want to reach out to and what you want to ask.',
    });
  }

  const mode: AgentMode = body.mode === 'single' ? 'single' : 'dual';
  const scoutModel = normalizeModel(body.scoutModel, 'gemini-helium');
  const writerModel = mode === 'single' ? scoutModel : normalizeModel(body.writerModel, 'gemini-4-hydrogen');
  const count = Math.max(1, Math.min(8, Number(body.count) || 4));
  const includeSignature = body.includeSignature !== false;
  const campaignId = (body.campaignId || `CAMP-${Date.now().toString(36).toUpperCase()}`).slice(0, 64);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  function sendSse(event: string, data: unknown) {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    (res as unknown as { flush?: () => void }).flush?.();
  }

  try {
    sendSse('stage', {
      phase: 'scouting',
      mode,
      scoutModel,
      writerModel,
      message:
        lang === 'ru'
          ? mode === 'dual'
            ? 'Scout AI ищет реальные контакты и публичные адреса...'
            : 'AI ищет реальные контакты и публичные адреса...'
          : lang === 'uz'
            ? mode === 'dual'
              ? 'Scout AI haqiqiy kontaktlar va ochiq emaillarni qidirmoqda...'
              : 'AI haqiqiy kontaktlar va ochiq emaillarni qidirmoqda...'
            : mode === 'dual'
              ? 'Scout AI is searching the live web for real contacts and public emails...'
              : 'AI is searching the live web for real contacts and public emails...',
    });

    const scoutResult = await runScoutSearch({
      prompt,
      profile: body.profile,
      model: scoutModel,
      count,
      lang,
      campaignId,
      userKeys,
      excludeNames: sanitizeExcludeList(body.excludeNames, 150, 140),
      excludeEmails: sanitizeExcludeList(body.excludeEmails, 150, 200),
      excludeUrls: sanitizeExcludeList(body.excludeUrls, 150, 400),
    });

    sendSse('scout_results', {
      campaignId,
      leads: scoutResult.leads,
      citations: scoutResult.citations,
      modelUsed: scoutResult.modelUsed,
      keySource: scoutResult.keySource,
      summary: scoutResult.summary,
      fallbackUsed: Boolean(scoutResult.fallbackUsed),
      fallbackNotice: scoutResult.fallbackNotice,
    });

    if (scoutResult.leads.length === 0) {
      sendSse('done', {
        campaignId,
        leads: [],
        citations: scoutResult.citations,
        summary: scoutResult.summary,
        scoutModelUsed: scoutResult.modelUsed,
        writerModelUsed: writerModel,
        fallbackUsed: Boolean(scoutResult.fallbackUsed),
        fallbackNotice: scoutResult.fallbackNotice,
      });
      return;
    }

    const leadsWithEmail = scoutResult.leads.filter((lead) => isValidRecipientEmail(lead.email));
    const skippedNoEmail = scoutResult.leads.length - leadsWithEmail.length;

    if (leadsWithEmail.length === 0) {
      sendSse('done', {
        campaignId,
        leads: scoutResult.leads,
        citations: scoutResult.citations,
        summary: scoutResult.summary,
        scoutModelUsed: scoutResult.modelUsed,
        writerModelUsed: writerModel,
        fallbackUsed: Boolean(scoutResult.fallbackUsed),
        fallbackNotice: scoutResult.fallbackNotice,
        skippedNoEmail,
      });
      return;
    }

    sendSse('stage', {
      phase: 'writing',
      mode,
      total: leadsWithEmail.length,
      scoutModel: scoutResult.modelUsed,
      writerModel,
      message:
        lang === 'ru'
          ? `Writer AI пишет ${leadsWithEmail.length} писем (пропущено без email: ${skippedNoEmail})...`
          : lang === 'uz'
            ? `Writer AI ${leadsWithEmail.length} ta xat yozmoqda (emailsiz o‘tkazildi: ${skippedNoEmail})...`
            : skippedNoEmail > 0
              ? `Writer AI is drafting ${leadsWithEmail.length} email${leadsWithEmail.length === 1 ? '' : 's'} (skipping ${skippedNoEmail} without an email)...`
              : `Writer AI is drafting all ${leadsWithEmail.length} personalized email${leadsWithEmail.length === 1 ? '' : 's'} in one batch...`,
    });

    const draftedById = new Map<string, OutreachLead>();
    let actualWriterModel = writerModel;
    let fallbackUsed = Boolean(scoutResult.fallbackUsed);
    let writerError: string | undefined;
    const fallbackNotices: string[] = [];
    if (scoutResult.fallbackNotice) fallbackNotices.push(scoutResult.fallbackNotice);

    if (closed) {
      return;
    }

    try {
      const batch = await runWriterDraftBatch({
        leads: leadsWithEmail,
        campaignGoal: prompt,
        profile: body.profile,
        model: writerModel,
        includeSignature,
        lang,
        userKeys,
      });
      actualWriterModel = batch.modelUsed;
      if (batch.fallbackUsed) fallbackUsed = true;
      if (batch.fallbackNotice && !fallbackNotices.includes(batch.fallbackNotice)) {
        fallbackNotices.push(batch.fallbackNotice);
      }

      const draftMap = new Map(batch.results.map((item) => [item.leadId, item]));
      for (let i = 0; i < leadsWithEmail.length; i += 1) {
        const lead = leadsWithEmail[i];
        const draft = draftMap.get(lead.leadId);
        if (!draft) {
          draftedById.set(lead.leadId, lead);
          continue;
        }
        const updatedLead: OutreachLead = {
          ...lead,
          draftSubject: draft.subject,
          draftBody: draft.body,
          status: 'draft_ready',
          slopPassed: draft.slopPassed,
          slopHits: draft.slopHits,
          wordCount: draft.wordCount,
          updatedAt: new Date().toISOString(),
        };
        draftedById.set(lead.leadId, updatedLead);
        sendSse('lead_drafted', {
          index: i,
          total: leadsWithEmail.length,
          lead: updatedLead,
          modelUsed: batch.modelUsed,
        });
      }
      if (batch.results.length === 0) {
        writerError =
          lang === 'ru'
            ? 'Writer AI не смог создать ни одного письма. Проверьте ключи в разделе «Настройка ИИ».'
            : lang === 'uz'
              ? 'Writer AI birorta ham xat yoza olmadi. «AI sozlamalari» bo‘limida kalitlarni tekshiring.'
              : 'Writer AI could not generate any email drafts. Check your keys in AI Setup.';
      }
    } catch (batchErr) {
      // Automatic fallback: if a batch call hits truncation/model limits, draft 1-by-1 so the user still gets emails
      const safeBatchMsg = localizedError(
        batchErr,
        lang,
        'Batch drafting failed; retrying one by one.',
        'Пакетная генерация не удалась; пишем по одному.',
        'Birgalikda yozish ishlamadi; birma-bir yozilmoqda.',
        userKeySecrets(userKeys)
      );
      console.warn('[CommitGuard] Batch writer failed; falling back to sequential drafting.', safeBatchMsg.slice(0, 180));

      const allKeysAlreadyExhausted =
        /all available api keys failed|no active api key found|все доступные ключи не ответили|не найден ни один рабочий api-ключ|barcha mavjud kalitlar ishlamadi|ishlaydigan api kalit topilmadi/i.test(
          safeBatchMsg
        );

      if (allKeysAlreadyExhausted) {
        writerError = safeBatchMsg;
        for (const lead of leadsWithEmail) {
          draftedById.set(lead.leadId, lead);
        }
        sendSse('lead_error', {
          index: 0,
          leadId: leadsWithEmail[0]?.leadId || '',
          error: safeBatchMsg,
        });
      } else {
        for (let i = 0; i < leadsWithEmail.length; i += 1) {
          if (closed) break;
          const lead = leadsWithEmail[i];
          try {
            const single = await runWriterDraft({
              lead,
              campaignGoal: prompt,
              profile: body.profile,
              model: actualWriterModel,
              includeSignature,
              lang,
              userKeys,
            });
            actualWriterModel = single.modelUsed;
            if (single.fallbackUsed) fallbackUsed = true;
            if (single.fallbackNotice && !fallbackNotices.includes(single.fallbackNotice)) {
              fallbackNotices.push(single.fallbackNotice);
            }
            const updatedLead: OutreachLead = {
              ...lead,
              draftSubject: single.subject,
              draftBody: single.body,
              status: 'draft_ready',
              slopPassed: single.slopPassed,
              slopHits: single.slopHits,
              wordCount: single.wordCount,
              updatedAt: new Date().toISOString(),
            };
            draftedById.set(lead.leadId, updatedLead);
            sendSse('lead_drafted', {
              index: i,
              total: leadsWithEmail.length,
              lead: updatedLead,
              modelUsed: single.modelUsed,
            });
          } catch (draftErr) {
            const safeSingleErr = localizedError(
              draftErr,
              lang,
              'Could not draft email for this contact.',
              'Не удалось написать письмо для этого контакта.',
              'Bu kontakt uchun xat yozib bo‘lmadi.',
              userKeySecrets(userKeys)
            );
            writerError = safeSingleErr;
            draftedById.set(lead.leadId, lead);
            sendSse('lead_error', {
              index: i,
              leadId: lead.leadId,
              error: safeSingleErr,
            });
            if (
              /all available api keys failed|no active api key found|все доступные ключи не ответили|не найден ни один рабочий api-ключ|barcha mavjud kalitlar ishlamadi|ishlaydigan api kalit topilmadi/i.test(
                safeSingleErr
              )
            ) {
              for (let j = i + 1; j < leadsWithEmail.length; j += 1) {
                draftedById.set(leadsWithEmail[j].leadId, leadsWithEmail[j]);
              }
              break;
            }
          }
        }
      }
    }

    const finalOrderedLeads = scoutResult.leads.map(
      (lead) => draftedById.get(lead.leadId) ?? lead
    );

    sendSse('done', {
      campaignId,
      leads: finalOrderedLeads,
      citations: scoutResult.citations,
      summary: scoutResult.summary,
      scoutModelUsed: scoutResult.modelUsed,
      writerModelUsed: actualWriterModel,
      fallbackUsed,
      fallbackNotice: fallbackNotices.join(' · ') || undefined,
      writerError,
      skippedNoEmail,
    });
  } catch (err) {
    const safeErrMsg = localizedError(
      err,
      lang,
      'Outreach run failed. Please try again.',
      'Не удалось выполнить поиск и генерацию писем.',
      'Qidiruv va xat yozish jarayoni amalga oshmadi.',
      userKeySecrets(userKeys)
    );
    console.error('[CommitGuard /api/v1/outreach/run]', {
      errorName: err instanceof Error ? err.name : 'Error',
      message: safeErrMsg,
    });
    sendSse('error', {
      error: safeErrMsg,
    });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Scout-only search endpoint
app.post('/api/v1/outreach/scout', requireFirebaseAuth, limitAiHeavy, async (req, res) => {
  const userKeys = extractUserApiKeys(req);
  const body = (req.body ?? {}) as {
    prompt?: string;
    model?: AccessibleModelId;
    count?: number;
    lang?: AppLang;
    profile?: Partial<OutreachProfile>;
    campaignId?: string;
    excludeNames?: string[];
    excludeEmails?: string[];
    excludeUrls?: string[];
  };
  const lang = resolveLang(body.lang);
  const prompt = (typeof body.prompt === 'string' ? body.prompt : '').trim().slice(0, 1500);
  if (!prompt) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'Введите описание поиска.'
          : lang === 'uz'
            ? 'Qidiruv tavsifini kiriting.'
            : 'Enter a search prompt.',
    });
  }

  try {
    const result = await runScoutSearch({
      prompt,
      profile: body.profile,
      model: normalizeModel(body.model, 'gemini-helium'),
      count: Math.max(1, Math.min(8, Number(body.count) || 4)),
      lang,
      campaignId: body.campaignId,
      userKeys,
      excludeNames: sanitizeExcludeList(body.excludeNames, 150, 140),
      excludeEmails: sanitizeExcludeList(body.excludeEmails, 150, 200),
      excludeUrls: sanitizeExcludeList(body.excludeUrls, 150, 400),
    });
    return res.json(result);
  } catch (err) {
    const safeErrMsg = localizedError(
      err,
      lang,
      'Scout search failed.',
      'Ошибка поиска Scout AI.',
      'Scout AI qidiruvida xatolik yuz berdi.',
      userKeySecrets(userKeys)
    );
    console.error('[CommitGuard /api/v1/outreach/scout]', {
      errorName: err instanceof Error ? err.name : 'Error',
      message: safeErrMsg,
    });
    return res.status(500).json({
      error: safeErrMsg,
    });
  }
});

// Writer single draft / regenerate endpoint
app.post('/api/v1/outreach/write', requireFirebaseAuth, limitAiStandard, async (req, res) => {
  const userKeys = extractUserApiKeys(req);
  const body = (req.body ?? {}) as {
    lead?: Partial<OutreachLead>;
    campaignGoal?: string;
    profile?: Partial<OutreachProfile>;
    model?: AccessibleModelId;
    customInstruction?: string;
    includeSignature?: boolean;
    lang?: AppLang;
  };
  const lang = resolveLang(body.lang);

  const leadName = typeof body.lead?.name === 'string' ? body.lead.name.trim().slice(0, 140) : '';
  if (!leadName) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'Укажите имя получателя.'
          : lang === 'uz'
            ? 'Qabul qiluvchi ismini kiriting.'
            : 'Recipient name is required.',
    });
  }
  const leadEmail = typeof body.lead?.email === 'string' ? body.lead.email.trim().slice(0, 200) : '';
  if (!isValidRecipientEmail(leadEmail)) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'Сначала найдите или добавьте email получателя — черновики не создаются без адреса.'
          : lang === 'uz'
            ? 'Avval qabul qiluvchi emailini toping yoki kiriting — emailsiz qoralama yozilmaydi.'
            : 'Find or add a valid email address before drafting.',
    });
  }

  try {
    const draft = await runWriterDraft({
      lead: {
        name: leadName,
        role: typeof body.lead?.role === 'string' ? body.lead.role.trim().slice(0, 160) : '',
        organization:
          typeof body.lead?.organization === 'string'
            ? body.lead.organization.trim().slice(0, 160)
            : '',
        email: typeof body.lead?.email === 'string' ? body.lead.email.trim().slice(0, 200) : '',
        focusArea:
          typeof body.lead?.focusArea === 'string'
            ? body.lead.focusArea.trim().slice(0, 400)
            : '',
        matchReason:
          typeof body.lead?.matchReason === 'string'
            ? body.lead.matchReason.trim().slice(0, 600)
            : '',
        sourceUrl:
          typeof body.lead?.sourceUrl === 'string'
            ? body.lead.sourceUrl.trim().slice(0, 500)
            : '',
      },
      campaignGoal:
        (typeof body.campaignGoal === 'string' ? body.campaignGoal.trim().slice(0, 1500) : '') ||
        'Introduce myself based on my profile and explore a meaningful collaboration or opportunity.',
      profile: body.profile,
      model: normalizeModel(body.model, 'gemini-4-hydrogen'),
      customInstruction:
        typeof body.customInstruction === 'string'
          ? body.customInstruction.trim().slice(0, 500)
          : undefined,
      includeSignature: body.includeSignature !== false,
      lang,
      userKeys,
    });
    return res.json(draft);
  } catch (err) {
    const safeErrMsg = localizedError(
      err,
      lang,
      'Could not generate outreach draft.',
      'Не удалось создать черновик письма.',
      'Xat qoralamasini yaratib bo‘lmadi.',
      userKeySecrets(userKeys)
    );
    console.error('[CommitGuard /api/v1/outreach/write]', {
      errorName: err instanceof Error ? err.name : 'Error',
      message: safeErrMsg,
    });
    return res.status(500).json({
      error: safeErrMsg,
    });
  }
});

// Writer batch drafting endpoint for saved contacts (one AI call with automatic sequential fallback)
app.post('/api/v1/outreach/write-batch', requireFirebaseAuth, limitAiHeavy, async (req, res) => {
  const userKeys = extractUserApiKeys(req);
  const body = (req.body ?? {}) as {
    leads?: OutreachLead[];
    campaignGoal?: string;
    profile?: Partial<OutreachProfile>;
    model?: AccessibleModelId;
    includeSignature?: boolean;
    lang?: AppLang;
  };
  const lang = resolveLang(body.lang);
  const rawLeads = Array.isArray(body.leads) ? body.leads : [];
  const validLeads = rawLeads
    .filter((l): l is OutreachLead => Boolean(l && typeof l.leadId === 'string' && l.leadId.trim() && typeof l.name === 'string' && l.name.trim()))
    .slice(0, 12)
    .map((l) => ({
      ...l,
      leadId: l.leadId.trim().slice(0, 64),
      name: l.name.trim().slice(0, 140),
      role: typeof l.role === 'string' ? l.role.trim().slice(0, 160) : '',
      organization: typeof l.organization === 'string' ? l.organization.trim().slice(0, 160) : '',
      email: typeof l.email === 'string' ? l.email.trim().slice(0, 200) : '',
      focusArea: typeof l.focusArea === 'string' ? l.focusArea.trim().slice(0, 400) : '',
      matchReason: typeof l.matchReason === 'string' ? l.matchReason.trim().slice(0, 600) : '',
      sourceUrl: typeof l.sourceUrl === 'string' ? l.sourceUrl.trim().slice(0, 500) : '',
    }));

  if (validLeads.length === 0) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'Выберите хотя бы один контакт.'
          : lang === 'uz'
            ? 'Kamida bitta kontaktni tanlang.'
            : 'Select at least one contact.',
    });
  }

  const eligibleLeads = validLeads.filter((l) => isValidRecipientEmail(l.email));
  const skippedNoEmail = validLeads.length - eligibleLeads.length;
  if (eligibleLeads.length === 0) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'У выбранных контактов нет email — сначала найдите или добавьте адреса.'
          : lang === 'uz'
            ? 'Tanlangan kontaktlarda email yo‘q — avval emaillarni toping yoki kiriting.'
            : 'None of the selected contacts have a valid email yet. Find or add emails before drafting.',
    });
  }

  const campaignGoal =
    (typeof body.campaignGoal === 'string' ? body.campaignGoal.trim().slice(0, 1500) : '') ||
    'Introduce myself based on my profile and explore a meaningful collaboration or opportunity.';
  const writerModel = normalizeModel(body.model, 'gemini-4-hydrogen');
  const includeSignature = body.includeSignature !== false;

  try {
    const batch = await runWriterDraftBatch({
      leads: eligibleLeads,
      campaignGoal,
      profile: body.profile,
      model: writerModel,
      includeSignature,
      lang,
      userKeys,
    });
    return res.json({ ...batch, skippedNoEmail });
  } catch (batchErr) {
    const safeBatchMsg = localizedError(
      batchErr,
      lang,
      'Could not generate email drafts.',
      'Не удалось создать черновики писем.',
      'Xat qoralamalarini yaratib bo‘lmadi.',
      userKeySecrets(userKeys)
    );
    const allKeysAlreadyExhausted =
      /all available api keys failed|no active api key found|все доступные ключи не ответили|не найден ни один рабочий api-ключ|barcha mavjud kalitlar ishlamadi|ishlaydigan api kalit topilmadi/i.test(
        safeBatchMsg
      );
    if (allKeysAlreadyExhausted) {
      return res.status(502).json({ error: safeBatchMsg });
    }

    // Sequential fallback for partial/truncation issues
    const results: Array<{
      leadId: string;
      subject: string;
      body: string;
      slopPassed: boolean;
      slopHits: number;
      wordCount: number;
    }> = [];
    let modelUsed = writerModel;
    let fallbackUsed = true;
    let fallbackNotice: string | undefined;
    let lastError = safeBatchMsg;

    for (const lead of validLeads) {
      try {
        const single = await runWriterDraft({
          lead,
          campaignGoal: lead.matchReason?.trim() || campaignGoal,
          profile: body.profile,
          model: modelUsed,
          includeSignature,
          lang,
          userKeys,
        });
        modelUsed = single.modelUsed;
        fallbackUsed = fallbackUsed || Boolean(single.fallbackUsed);
        fallbackNotice = fallbackNotice || single.fallbackNotice;
        results.push({
          leadId: lead.leadId,
          subject: single.subject,
          body: single.body,
          slopPassed: single.slopPassed,
          slopHits: single.slopHits,
          wordCount: single.wordCount,
        });
      } catch (err) {
        lastError = localizedError(
          err,
          lang,
          'Could not generate draft.',
          'Не удалось создать черновик.',
          'Qoralama yaratib bo‘lmadi.',
          userKeySecrets(userKeys)
        );
        if (
          /all available api keys failed|no active api key found|все доступные ключи не ответили|не найден ни один рабочий api-ключ|barcha mavjud kalitlar ishlamadi|ishlaydigan api kalit topilmadi/i.test(
            lastError
          )
        ) {
          break;
        }
      }
    }

    if (results.length === 0) {
      return res.status(502).json({ error: lastError });
    }

    return res.json({
      results,
      modelUsed,
      fallbackUsed,
      fallbackNotice,
      partialError: results.length < validLeads.length ? lastError : undefined,
    });
  }
});

// Chat-to-Profile endpoint (returns structured diff proposal)
app.post('/api/v1/profile/chat', requireFirebaseAuth, limitAiStandard, async (req, res) => {
  const userKeys = extractUserApiKeys(req);
  const startedAt = Date.now();
  const body = (req.body ?? {}) as {
    message?: string;
    currentProfile?: Partial<OutreachProfile>;
    model?: AccessibleModelId;
    lang?: AppLang;
  };
  const lang = resolveLang(body.lang);
  const message = (typeof body.message === 'string' ? body.message : '').trim().slice(0, 2000);
  const requestedModel = normalizeModel(body.model, 'gemini-helium');

  if (!message) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'Напишите, что нужно добавить или обновить в профиле.'
          : lang === 'uz'
            ? 'Profilga nima qo‘shish yoki yangilash kerakligini yozing.'
            : 'Write what you want to add or update on your profile.',
    });
  }

  try {
    const proposal = await runProfileChatUpdate({
      message,
      currentProfile: body.currentProfile ?? {},
      model: requestedModel,
      lang,
      userKeys,
    });
    console.info('[CommitGuard /api/v1/profile/chat]', {
      status: 200,
      model: proposal.modelUsed,
      durationMs: Date.now() - startedAt,
    });
    return res.json(proposal);
  } catch (err) {
    const errName = err instanceof Error ? err.name : '';
    const status = errName === 'TimeoutError' ? 504 : errName === 'BadRequestError' ? 400 : 500;
    console.error('[CommitGuard /api/v1/profile/chat]', {
      status,
      model: requestedModel,
      durationMs: Date.now() - startedAt,
      errorName: errName || 'Error',
    });
    return res.status(status).json({
      error: localizedError(
        err,
        lang,
        'Could not prepare profile update.',
        'Не удалось подготовить обновление профиля.',
        'Profil yangilanishini tayyorlab bo‘lmadi.',
        userKeySecrets(userKeys)
      ),
    });
  }
});

// PDF-to-Profile endpoint (stateless base64 PDF extraction via Gemini Interactions API)
app.post('/api/v1/profile/import-pdf', requireFirebaseAuth, limitAiHeavy, async (req, res) => {
  const userKeys = extractUserApiKeys(req);
  const startedAt = Date.now();
  const body = (req.body ?? {}) as {
    pdfBase64?: string;
    fileName?: string;
    currentProfile?: Partial<OutreachProfile>;
    mode?: 'merge' | 'replace';
    model?: AccessibleModelId;
    lang?: AppLang;
  };
  const lang = resolveLang(body.lang);
  const pdfBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
  const requestedModel = normalizeModel(body.model, 'gemini-helium');

  if (!pdfBase64) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'Выберите PDF-файл резюме или биографии.'
          : lang === 'uz'
            ? 'Rezyume yoki tarjimai hol PDF faylini tanlang.'
            : 'Please select a PDF resume, CV, or bio file.',
    });
  }

  try {
    const proposal = await runProfilePdfImport({
      pdfBase64,
      fileName: body.fileName,
      currentProfile: body.currentProfile ?? {},
      mode: body.mode === 'replace' ? 'replace' : 'merge',
      model: requestedModel,
      lang,
      userKeys,
    });
    console.info('[CommitGuard /api/v1/profile/import-pdf]', {
      status: 200,
      model: proposal.modelUsed,
      durationMs: Date.now() - startedAt,
    });
    return res.json(proposal);
  } catch (err) {
    const errName = err instanceof Error ? err.name : '';
    const status = errName === 'TimeoutError' ? 504 : errName === 'BadRequestError' ? 400 : 500;
    console.error('[CommitGuard /api/v1/profile/import-pdf]', {
      status,
      model: requestedModel,
      durationMs: Date.now() - startedAt,
      errorName: errName || 'Error',
    });
    return res.status(status).json({
      error: localizedError(
        err,
        lang,
        'Could not read that PDF file.',
        'Не удалось обработать PDF-файл.',
        'PDF faylni o‘qib bo‘lmadi.',
        userKeySecrets(userKeys)
      ),
    });
  }
});

// Deterministic Slop Gate Preview
app.post('/api/v1/slop-check', limitLight, (req, res) => {
  const { text } = (req.body ?? {}) as { text?: string };
  if (typeof text !== 'string') {
    return res.status(400).json({ error: 'text string is required.' });
  }
  const result = runDeterministicSlopGate(text.slice(0, 10_000));
  return res.json(result);
});

// Legacy routes kept for compatibility — protected with verified Firebase auth & rate limits
app.get('/api/bootstrap', requireFirebaseAuth, limitLight, (req, res) => {
  const lang = resolveLang(req.query.lang);
  res.json({
    policies: getPoliciesStore(lang),
    tasks: getPmTasksStore(lang),
    products: getProductsStore(lang),
    goldVoiceSamples: getGoldVoiceSamples(lang),
    goldenScenarios: getGoldenScenarios(lang),
    auditLogs: auditLedgerStore,
  });
});

function parseDraftBody(reqBody: unknown) {
  const body = (reqBody ?? {}) as {
    channel?: ChannelId;
    mode?: 'balanced' | 'strict';
    tone?: ToneProfile;
    lang?: AppLang;
    batch?: boolean;
    threadContext?: string;
    userIntent?: string;
    userId?: string;
    businessProfile?: BusinessProfile;
    policies?: PolicyDocument[];
    tasks?: PmTask[];
    products?: ProductItem[];
  };
  const lang = resolveLang(body.lang);
  const threadContext = (typeof body.threadContext === 'string' ? body.threadContext : '').trim().slice(0, 4000);
  const rawIntent = (typeof body.userIntent === 'string' ? body.userIntent : '').trim().slice(0, 1200);
  if (!rawIntent && !threadContext) {
    return { ok: false as const, lang, error: 'Prompt or context is required.' };
  }
  return {
    ok: true as const,
    lang,
    params: {
      channel: (body.channel === 'message' ? 'message' : 'email') as ChannelId,
      mode: (body.mode === 'strict' ? 'strict' : 'balanced') as 'balanced' | 'strict',
      tone: (body.tone === 'direct' ? 'direct' : 'warm-firm') as ToneProfile,
      lang,
      batch: Boolean(body.batch),
      threadContext,
      userIntent: rawIntent || 'Answer directly using workspace context.',
      userId: typeof body.userId === 'string' ? body.userId.slice(0, 128) : undefined,
      businessProfile: body.businessProfile,
      policies: Array.isArray(body.policies) ? body.policies.slice(0, 30) : undefined,
      tasks: Array.isArray(body.tasks) ? body.tasks.slice(0, 40) : undefined,
      products: Array.isArray(body.products) ? body.products.slice(0, 40) : undefined,
    },
  };
}

app.post('/api/v1/draft', requireFirebaseAuth, limitAiHeavy, async (req: AuthenticatedRequest, res) => {
  const parsed = parseDraftBody(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  try {
    return res.json(
      await runCommitGuardPipeline({
        ...parsed.params,
        userId: req.caller?.uid || parsed.params.userId,
      })
    );
  } catch (err) {
    return res.status(500).json({
      error: localizedError(err, parsed.lang, 'Failed to generate draft.', 'Не удалось создать черновик.', 'Qoralama yaratib bo‘lmadi.'),
    });
  }
});

app.post('/api/v1/draft/stream', requireFirebaseAuth, limitAiHeavy, async (req: AuthenticatedRequest, res) => {
  const parsed = parseDraftBody(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });
  const sendSse = (event: string, data: unknown) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    (res as unknown as { flush?: () => void }).flush?.();
  };
  try {
    const payload = await runCommitGuardPipelineStream(
      {
        ...parsed.params,
        userId: req.caller?.uid || parsed.params.userId,
      },
      {
        onStage: (stageEvent) => sendSse('stage', stageEvent),
        onPreview: (preview) => sendSse('preview', preview),
      }
    );
    sendSse('done', payload);
  } catch (err) {
    sendSse('error', {
      error: localizedError(err, parsed.lang, 'Failed to generate draft.', 'Не удалось создать черновик.', 'Qoralama yaratib bo‘lmadi.'),
    });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

app.post('/api/v1/approve', requireFirebaseAuth, limitLight, (req: AuthenticatedRequest, res) => {
  const { draft_id, approved_by, manager_signer, edited_reply, override_contradiction } = (req.body ?? {}) as {
    draft_id?: string;
    approved_by?: string;
    manager_signer?: string;
    edited_reply?: string;
    override_contradiction?: boolean;
  };
  if (typeof draft_id !== 'string' || !draft_id.trim()) {
    return res.status(400).json({ error: 'draft_id is required.' });
  }
  const entry = auditLedgerStore.find((item) => item.draft_id === draft_id.trim());
  if (!entry) return res.status(404).json({ error: 'Draft not found.' });
  if (entry.user_id && req.caller?.uid && entry.user_id !== req.caller.uid && entry.user_id !== 'operator@studio.internal') {
    return res.status(403).json({ error: 'You cannot modify another user draft.' });
  }
  if (entry.judge_verdict === 'CONTRADICTION' && !override_contradiction) {
    return res.status(409).json({ error: 'Resolve policy conflict before approving reply.' });
  }
  const pending = pendingDraftStore.get(entry.draft_id);
  const cleanSigner = typeof manager_signer === 'string' ? manager_signer.trim().slice(0, 120) : '';
  if (pending?.requires_manager_signoff && !cleanSigner) {
    return res.status(409).json({ error: 'Approver name is required for this commitment.' });
  }
  if (typeof edited_reply === 'string' && edited_reply.trim()) {
    const recheck = runDeterministicSlopGate(edited_reply.slice(0, 5000));
    entry.final_reply = recheck.cleanedText;
    entry.word_count = recheck.metrics.wordCount;
  }
  entry.approval_status = cleanSigner ? 'MANAGER_SIGNED' : 'APPROVED';
  entry.approved_by =
    req.caller?.email ||
    (typeof approved_by === 'string' && approved_by.trim() ? approved_by.trim().slice(0, 200) : '') ||
    'authenticated-user';
  entry.manager_signer = cleanSigner || null;
  entry.approved_at = new Date().toISOString();
  if (pending) pending.assembled_reply = entry.final_reply;
  return res.json({ ok: true, auditEntry: entry });
});

app.post('/api/v1/policies', requireFirebaseAuth, limitLight, (req, res) => {
  const body = (req.body ?? {}) as Partial<PolicyDocument>;
  const policyId = typeof body.policy_id === 'string' ? body.policy_id.trim().toUpperCase().slice(0, 64) : '';
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
  const content = typeof body.content === 'string' ? body.content.trim().slice(0, 2000) : '';
  if (!policyId || !title || !content) {
    return res.status(400).json({ error: 'policy_id, title, and content are required.' });
  }
  const allowedCats = new Set(['rate_card', 'refund', 'sla', 'scope']);
  const category = allowedCats.has(String(body.category)) ? (body.category as PolicyDocument['category']) : 'scope';
  const existingIdx = policiesStore.findIndex((p) => p.policy_id === policyId);
  const nextDoc: PolicyDocument = {
    policy_id: policyId,
    title,
    section_title:
      typeof body.section_title === 'string' && body.section_title.trim()
        ? body.section_title.trim().slice(0, 120)
        : 'Policy Terms',
    version:
      typeof body.version === 'string' && body.version.trim()
        ? body.version.trim().slice(0, 32)
        : 'v1',
    owner:
      typeof body.owner === 'string' && body.owner.trim()
        ? body.owner.trim().slice(0, 120)
        : 'Owner',
    effective_date:
      typeof body.effective_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.effective_date)
        ? body.effective_date
        : new Date().toISOString().slice(0, 10),
    category,
    content,
  };
  if (existingIdx >= 0) policiesStore[existingIdx] = nextDoc;
  else policiesStore.unshift(nextDoc);
  return res.json({ policy: nextDoc, policies: policiesStore });
});

app.delete('/api/v1/policies/:id', requireFirebaseAuth, limitLight, (req, res) => {
  const id = String(req.params.id || '').trim().toUpperCase().slice(0, 64);
  const idx = policiesStore.findIndex((p) => p.policy_id === id);
  if (idx >= 0) policiesStore.splice(idx, 1);
  return res.json({ policies: policiesStore });
});

function verifyWebhookSecret(req: express.Request): boolean {
  const expected = process.env.PM_WEBHOOK_SECRET?.trim();
  if (!expected) return false;
  const provided = String(req.headers['x-webhook-secret'] || '').trim();
  if (!provided || provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

app.post('/api/v1/webhooks/pm', limitLight, (req, res, next) => {
  if (verifyWebhookSecret(req)) {
    return next();
  }
  return requireFirebaseAuth(req as AuthenticatedRequest, res, next);
}, (req, res) => {
  const { task_id, approved_due_date, status } = (req.body ?? {}) as {
    task_id?: string;
    approved_due_date?: string;
    status?: ProjectStatus | 'In Progress' | 'Scheduled' | 'Blocked' | 'Review';
  };
  if (typeof task_id !== 'string' || !task_id.trim()) {
    return res.status(400).json({ error: 'task_id is required.' });
  }
  const task = pmTasksStore.find((t) => t.task_id === task_id.trim());
  if (!task) return res.status(404).json({ error: 'Project task not found.' });
  if (typeof approved_due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(approved_due_date)) {
    task.approved_due_date = approved_due_date;
  }
  if (status) {
    task.status = status === 'Pending' || status === 'Working' || status === 'Done' ? status : status === 'Scheduled' ? 'Pending' : 'Working';
  }
  task.last_synced_at = new Date().toISOString();
  task.stale = false;
  return res.json({ ok: true, task, tasks: pmTasksStore });
});

// Always return clean JSON for body-parser errors (413 too large, 400 malformed JSON)
app.use(
  (
    err: { type?: string; status?: number } & Error,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (res.headersSent) return next(err);
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({
        error: 'Request payload is too large. Keep PDF files under 8 MB.',
      });
    }
    if (err instanceof SyntaxError && (err?.status === 400 || err?.type === 'entity.parse.failed')) {
      return res.status(400).json({
        error: 'Malformed JSON request body.',
      });
    }
    return next(err);
  }
);
