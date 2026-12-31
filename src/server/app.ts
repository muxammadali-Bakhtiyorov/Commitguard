import express from 'express';
import {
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
const standardJsonParser = express.json({ limit: '1mb' });
const pdfJsonParser = express.json({ limit: '12mb' });
app.use((req, res, next) => {
  if (req.path.endsWith('/profile/import-pdf')) {
    return pdfJsonParser(req, res, next);
  }
  return standardJsonParser(req, res, next);
});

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
app.post('/api/v1/keys/test', requireFirebaseAuth, async (req, res) => {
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
app.post('/api/v1/contacts/find-email', requireFirebaseAuth, async (req, res) => {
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
app.post('/api/v1/outreach/run', requireFirebaseAuth, async (req, res) => {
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
  };

  const lang = resolveLang(body.lang);
  const prompt = (body.prompt ?? '').trim();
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

    sendSse('stage', {
      phase: 'writing',
      mode,
      total: scoutResult.leads.length,
      scoutModel: scoutResult.modelUsed,
      writerModel,
      message:
        lang === 'ru'
          ? `Writer AI пишет ${scoutResult.leads.length} писем одним запросом...`
          : lang === 'uz'
            ? `Writer AI ${scoutResult.leads.length} ta xatni bitta so‘rovda yozmoqda...`
            : `Writer AI is drafting all ${scoutResult.leads.length} personalized emails in one batch...`,
    });

    const draftedLeads: OutreachLead[] = [];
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
        leads: scoutResult.leads,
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
      for (let i = 0; i < scoutResult.leads.length; i += 1) {
        const lead = scoutResult.leads[i];
        const draft = draftMap.get(lead.leadId);
        if (!draft) {
          draftedLeads.push(lead);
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
        draftedLeads.push(updatedLead);
        sendSse('lead_drafted', {
          index: i,
          total: scoutResult.leads.length,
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
        for (let i = 0; i < scoutResult.leads.length; i += 1) {
          draftedLeads.push(scoutResult.leads[i]);
        }
        sendSse('lead_error', {
          index: 0,
          leadId: scoutResult.leads[0]?.leadId || '',
          error: safeBatchMsg,
        });
      } else {
        for (let i = 0; i < scoutResult.leads.length; i += 1) {
          if (closed) break;
          const lead = scoutResult.leads[i];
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
            draftedLeads.push(updatedLead);
            sendSse('lead_drafted', {
              index: i,
              total: scoutResult.leads.length,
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
            draftedLeads.push(lead);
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
              for (let j = i + 1; j < scoutResult.leads.length; j += 1) {
                draftedLeads.push(scoutResult.leads[j]);
              }
              break;
            }
          }
        }
      }
    }

    sendSse('done', {
      campaignId,
      leads: draftedLeads,
      citations: scoutResult.citations,
      summary: scoutResult.summary,
      scoutModelUsed: scoutResult.modelUsed,
      writerModelUsed: actualWriterModel,
      fallbackUsed,
      fallbackNotice: fallbackNotices.join(' · ') || undefined,
      writerError,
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
app.post('/api/v1/outreach/scout', requireFirebaseAuth, async (req, res) => {
  const userKeys = extractUserApiKeys(req);
  const body = (req.body ?? {}) as {
    prompt?: string;
    model?: AccessibleModelId;
    count?: number;
    lang?: AppLang;
    profile?: Partial<OutreachProfile>;
    campaignId?: string;
  };
  const lang = resolveLang(body.lang);
  const prompt = (body.prompt ?? '').trim();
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
app.post('/api/v1/outreach/write', requireFirebaseAuth, async (req, res) => {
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

  if (!body.lead?.name?.trim()) {
    return res.status(400).json({
      error:
        lang === 'ru'
          ? 'Укажите имя получателя.'
          : lang === 'uz'
            ? 'Qabul qiluvchi ismini kiriting.'
            : 'Recipient name is required.',
    });
  }

  try {
    const draft = await runWriterDraft({
      lead: {
        name: body.lead.name.trim(),
        role: body.lead.role?.trim() || '',
        organization: body.lead.organization?.trim() || '',
        email: body.lead.email?.trim() || '',
        focusArea: body.lead.focusArea?.trim() || '',
        matchReason: body.lead.matchReason?.trim() || '',
        sourceUrl: body.lead.sourceUrl?.trim() || '',
      },
      campaignGoal:
        body.campaignGoal?.trim() ||
        'Introduce myself based on my profile and explore a meaningful collaboration or opportunity.',
      profile: body.profile,
      model: normalizeModel(body.model, 'gemini-4-hydrogen'),
      customInstruction: body.customInstruction,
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
app.post('/api/v1/outreach/write-batch', requireFirebaseAuth, async (req, res) => {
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
    .slice(0, 12);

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

  const campaignGoal =
    body.campaignGoal?.trim() ||
    'Introduce myself based on my profile and explore a meaningful collaboration or opportunity.';
  const writerModel = normalizeModel(body.model, 'gemini-4-hydrogen');
  const includeSignature = body.includeSignature !== false;

  try {
    const batch = await runWriterDraftBatch({
      leads: validLeads,
      campaignGoal,
      profile: body.profile,
      model: writerModel,
      includeSignature,
      lang,
      userKeys,
    });
    return res.json(batch);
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
app.post('/api/v1/profile/chat', requireFirebaseAuth, async (req, res) => {
  const userKeys = extractUserApiKeys(req);
  const startedAt = Date.now();
  const body = (req.body ?? {}) as {
    message?: string;
    currentProfile?: Partial<OutreachProfile>;
    model?: AccessibleModelId;
    lang?: AppLang;
  };
  const lang = resolveLang(body.lang);
  const message = (body.message ?? '').trim();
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
app.post('/api/v1/profile/import-pdf', requireFirebaseAuth, async (req, res) => {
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
app.post('/api/v1/slop-check', (req, res) => {
  const { text } = req.body as { text?: string };
  if (typeof text !== 'string') {
    return res.status(400).json({ error: 'text string is required.' });
  }
  const result = runDeterministicSlopGate(text);
  return res.json(result);
});

// Legacy routes kept for compatibility
app.get('/api/bootstrap', (req, res) => {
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
  const threadContext = (body.threadContext ?? '').trim();
  const rawIntent = (body.userIntent ?? '').trim();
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
      userId: body.userId,
      businessProfile: body.businessProfile,
      policies: Array.isArray(body.policies) ? body.policies : undefined,
      tasks: Array.isArray(body.tasks) ? body.tasks : undefined,
      products: Array.isArray(body.products) ? body.products : undefined,
    },
  };
}

app.post('/api/v1/draft', async (req, res) => {
  const parsed = parseDraftBody(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  try {
    return res.json(await runCommitGuardPipeline(parsed.params));
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed.' });
  }
});

app.post('/api/v1/draft/stream', async (req, res) => {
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
    const payload = await runCommitGuardPipelineStream(parsed.params, {
      onStage: (stageEvent) => sendSse('stage', stageEvent),
      onPreview: (preview) => sendSse('preview', preview),
    });
    sendSse('done', payload);
  } catch (err) {
    sendSse('error', { error: err instanceof Error ? err.message : 'Failed.' });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

app.post('/api/v1/approve', (req, res) => {
  const { draft_id, approved_by, manager_signer, edited_reply, override_contradiction } = req.body as {
    draft_id?: string;
    approved_by?: string;
    manager_signer?: string;
    edited_reply?: string;
    override_contradiction?: boolean;
  };
  if (!draft_id) return res.status(400).json({ error: 'draft_id is required.' });
  const entry = auditLedgerStore.find((item) => item.draft_id === draft_id);
  if (!entry) return res.status(404).json({ error: 'Draft not found.' });
  if (entry.judge_verdict === 'CONTRADICTION' && !override_contradiction) {
    return res.status(409).json({ error: 'Resolve policy conflict before approving reply.' });
  }
  const pending = pendingDraftStore.get(draft_id);
  if (pending?.requires_manager_signoff && !manager_signer?.trim()) {
    return res.status(409).json({ error: 'Approver name is required for this commitment.' });
  }
  if (typeof edited_reply === 'string' && edited_reply.trim()) {
    const recheck = runDeterministicSlopGate(edited_reply);
    entry.final_reply = recheck.cleanedText;
    entry.word_count = recheck.metrics.wordCount;
  }
  entry.approval_status = manager_signer?.trim() ? 'MANAGER_SIGNED' : 'APPROVED';
  entry.approved_by = approved_by?.trim() || 'operator@studio.internal';
  entry.manager_signer = manager_signer?.trim() || null;
  entry.approved_at = new Date().toISOString();
  if (pending) pending.assembled_reply = entry.final_reply;
  return res.json({ ok: true, auditEntry: entry });
});

app.post('/api/v1/policies', (req, res) => {
  const body = req.body as Partial<PolicyDocument>;
  if (!body.policy_id || !body.title || !body.content) {
    return res.status(400).json({ error: 'policy_id, title, and content are required.' });
  }
  const existingIdx = policiesStore.findIndex((p) => p.policy_id === body.policy_id);
  const nextDoc: PolicyDocument = {
    policy_id: body.policy_id.trim().toUpperCase(),
    title: body.title.trim(),
    section_title: body.section_title?.trim() || 'Policy Terms',
    version: body.version?.trim() || 'v1',
    owner: body.owner?.trim() || 'Owner',
    effective_date: body.effective_date || new Date().toISOString().slice(0, 10),
    category: body.category ?? 'scope',
    content: body.content.trim(),
  };
  if (existingIdx >= 0) policiesStore[existingIdx] = nextDoc;
  else policiesStore.unshift(nextDoc);
  return res.json({ policy: nextDoc, policies: policiesStore });
});

app.delete('/api/v1/policies/:id', (req, res) => {
  const id = req.params.id.trim().toUpperCase();
  const idx = policiesStore.findIndex((p) => p.policy_id === id);
  if (idx >= 0) policiesStore.splice(idx, 1);
  return res.json({ policies: policiesStore });
});

app.post('/api/v1/webhooks/pm', (req, res) => {
  const { task_id, approved_due_date, status } = req.body as {
    task_id?: string;
    approved_due_date?: string;
    status?: ProjectStatus | 'In Progress' | 'Scheduled' | 'Blocked' | 'Review';
  };
  const task = pmTasksStore.find((t) => t.task_id === task_id);
  if (!task) return res.status(404).json({ error: 'Project task not found.' });
  if (approved_due_date) task.approved_due_date = approved_due_date;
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
