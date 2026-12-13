import express from 'express';
import {
  runCommitGuardPipeline,
  runCommitGuardPipelineStream,
} from './guardrailPipeline.ts';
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
  AppLang,
  BusinessProfile,
  ChannelId,
  PmTask,
  PolicyDocument,
  ProductItem,
  ProjectStatus,
  ToneProfile,
} from '../shared/types.ts';

export const app = express();
app.use(express.json({ limit: '1mb' }));

function resolveLang(raw: unknown): AppLang {
  if (raw === 'ru') return 'ru';
  if (raw === 'uz') return 'uz';
  return 'en';
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'commitguard' });
});

// Bootstrap workspace data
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
  const isRu = lang === 'ru';
  const isUz = lang === 'uz';
  const threadContext = (body.threadContext ?? '').trim();
  const rawIntent = (body.userIntent ?? '').trim();

  if (!rawIntent && !threadContext) {
    return {
      ok: false as const,
      lang,
      error: isRu
        ? 'Вставьте вопрос клиента или напишите, что нужно ответить.'
        : isUz
          ? 'Mijoz savolini joylashtiring yoki nima javob berish kerakligini yozing.'
          : 'Paste a customer question or describe what you want to reply.',
    };
  }

  const userIntent =
    rawIntent ||
    (isRu
      ? 'Ответь клиенту как бизнес-ассистент, используя профиль бизнеса, наш каталог продуктов, точные цены, наличие, описание и правила.'
      : isUz
        ? 'Mijozga biznes profili, mahsulotlar katalogi, aniq narxlar, mavjudlik, tavsif va qoidalar asosida foydali biznes yordamchisi sifatida to‘g‘ridan-to‘g‘ri javob bering.'
        : 'Answer the customer directly as a helpful business assistant using our business profile, product catalog, exact prices, availability, specs, and saved rules.');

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
      userIntent,
      userId: body.userId,
      businessProfile: body.businessProfile,
      policies: Array.isArray(body.policies) ? body.policies : undefined,
      tasks: Array.isArray(body.tasks) ? body.tasks : undefined,
      products: Array.isArray(body.products) ? body.products : undefined,
    },
  };
}

// Stage 1-4 Guardrail Draft Endpoint (Standard JSON)
app.post('/api/v1/draft', async (req, res) => {
  const parsed = parseDraftBody(req.body);
  if (!parsed.ok) {
    return res.status(400).json({ error: parsed.error });
  }

  const isRu = parsed.lang === 'ru';
  const isUz = parsed.lang === 'uz';

  try {
    const payload = await runCommitGuardPipeline(parsed.params);
    return res.json(payload);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : isRu
          ? 'Не удалось составить безопасный ответ.'
          : isUz
            ? 'Xavfsiz javob tayyorlab bo‘lmadi.'
            : 'Failed to draft a safe reply.';
    console.error('[CommitGuard /api/v1/draft]', err);
    return res.status(500).json({ error: message });
  }
});

// Stage 1-4 Guardrail Draft Endpoint (Live SSE Streaming)
app.post('/api/v1/draft/stream', async (req, res) => {
  const parsed = parseDraftBody(req.body);
  if (!parsed.ok) {
    return res.status(400).json({ error: parsed.error });
  }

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

  const isRu = parsed.lang === 'ru';
  const isUz = parsed.lang === 'uz';

  try {
    const payload = await runCommitGuardPipelineStream(parsed.params, {
      onStage: (stageEvent) => sendSse('stage', stageEvent),
      onPreview: (preview) => sendSse('preview', preview),
    });
    sendSse('done', payload);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : isRu
          ? 'Не удалось составить безопасный ответ.'
          : isUz
            ? 'Xavfsiz javob tayyorlab bo‘lmadi.'
            : 'Failed to draft a safe reply.';
    console.error('[CommitGuard /api/v1/draft/stream]', err);
    sendSse('error', { error: message });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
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

// Human / Manager Sign-Off Endpoint
app.post('/api/v1/approve', (req, res) => {
  const {
    draft_id,
    approved_by,
    manager_signer,
    edited_reply,
    override_contradiction,
  } = req.body as {
    draft_id?: string;
    approved_by?: string;
    manager_signer?: string;
    edited_reply?: string;
    override_contradiction?: boolean;
  };

  if (!draft_id) {
    return res.status(400).json({ error: 'draft_id is required.' });
  }

  const entry = auditLedgerStore.find((item) => item.draft_id === draft_id);
  if (!entry) {
    return res.status(404).json({ error: 'Draft not found.' });
  }

  if (entry.judge_verdict === 'CONTRADICTION' && !override_contradiction) {
    return res.status(409).json({
      error: 'Resolve policy conflict before approving reply.',
    });
  }

  const pending = pendingDraftStore.get(draft_id);
  const needsManager = Boolean(pending?.requires_manager_signoff);
  if (needsManager && (!manager_signer || !manager_signer.trim())) {
    return res.status(409).json({
      error: 'Approver name is required for this commitment.',
    });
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

  if (pending) {
    pending.assembled_reply = entry.final_reply;
  }

  return res.json({
    ok: true,
    auditEntry: entry,
  });
});

// Rules CRUD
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
    owner: body.owner?.trim() || 'Elena Volkova',
    effective_date: body.effective_date || new Date().toISOString().slice(0, 10),
    category: body.category ?? 'scope',
    content: body.content.trim(),
  };

  if (existingIdx >= 0) {
    policiesStore[existingIdx] = nextDoc;
  } else {
    policiesStore.unshift(nextDoc);
  }
  return res.json({ policy: nextDoc, policies: policiesStore });
});

app.delete('/api/v1/policies/:id', (req, res) => {
  const id = req.params.id.trim().toUpperCase();
  const idx = policiesStore.findIndex((p) => p.policy_id === id);
  if (idx >= 0) {
    policiesStore.splice(idx, 1);
  }
  return res.json({ policies: policiesStore });
});

// Project due date update
app.post('/api/v1/webhooks/pm', (req, res) => {
  const { task_id, approved_due_date, status } = req.body as {
    task_id?: string;
    approved_due_date?: string;
    status?: ProjectStatus | 'In Progress' | 'Scheduled' | 'Blocked' | 'Review';
  };

  const task = pmTasksStore.find((t) => t.task_id === task_id);
  if (!task) {
    return res.status(404).json({ error: 'Project task not found.' });
  }

  if (approved_due_date) {
    task.approved_due_date = approved_due_date;
  }
  if (status) {
    if (status === 'Pending' || status === 'Working' || status === 'Done') {
      task.status = status;
    } else if (status === 'Scheduled') {
      task.status = 'Pending';
    } else {
      task.status = 'Working';
    }
  }
  task.last_synced_at = new Date().toISOString();
  task.stale = false;

  return res.json({
    ok: true,
    task,
    tasks: pmTasksStore,
  });
});
