import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AppLang,
  ChannelId,
  ContradictionCheck,
  DraftResponsePayload,
  PmTask,
  PolicyDocument,
  ProductAvailability,
  ProductItem,
  ProposedCommitment,
  ToneProfile,
  UserNotice,
} from '../shared/types.ts';
import { rehydratePii, scrubPii } from './scrubber.ts';
import { runDeterministicSlopGate } from './slopGate.ts';
import {
  auditLedgerStore,
  getGoldVoiceSamples,
  pendingDraftStore,
  retrieveRelevantGroundTruth,
} from './store.ts';

function getGeminiClient(lang: AppLang): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error(
      lang === 'ru'
        ? 'GEMINI_API_KEY не настроен. Добавьте ключ Gemini API в настройках окружения.'
        : 'GEMINI_API_KEY is not configured. Add your Gemini API key in environment settings.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatAvailability(status: ProductAvailability, lang: AppLang): string {
  if (lang === 'ru') {
    if (status === 'in_stock') return 'В наличии / Доступно';
    if (status === 'pre_order') return 'Под заказ';
    if (status === 'custom_quote') return 'Цена по запросу';
    return 'Нет в наличии';
  }
  if (status === 'in_stock') return 'In Stock / Available';
  if (status === 'pre_order') return 'Pre-Order / Lead Time';
  if (status === 'custom_quote') return 'Custom Quote';
  return 'Out of Stock / Unavailable';
}

interface DraftJsonResult {
  reply_needed: boolean;
  notice_kind: 'none' | 'info' | 'warning';
  notice_title: string;
  notice_summary: string;
  notice_details: string;
  bottom_line: string;
  body_paragraphs: string[];
  extracted_claims: Array<{ claim_text: string; source_doc_id: string }>;
  proposed_commitments: Array<{
    id: string;
    type: 'DEADLINE' | 'RATE' | 'DELIVERABLE' | 'GUARANTEE' | 'REFUND' | 'SCOPE';
    value: string;
    deadline_iso: string;
    source_doc_id: string;
    grounded: boolean;
    requires_approval: boolean;
  }>;
  unanswerable_gaps: string[];
  commissive_score: number;
  grounding_score: number;
}

interface JudgeJsonResult {
  verdict: 'CLEAN' | 'NEEDS_APPROVAL' | 'CONTRADICTION';
  severity: 'none' | 'low' | 'medium' | 'high';
  offending_span: string;
  cited_rule: string;
  explanation: string;
  safe_replacement: string;
}

export async function runCommitGuardPipeline(params: {
  channel: ChannelId;
  mode: 'balanced' | 'strict';
  tone: ToneProfile;
  lang?: AppLang;
  threadContext: string;
  userIntent: string;
  userId?: string;
  policies?: PolicyDocument[];
  tasks?: PmTask[];
  products?: ProductItem[];
}): Promise<DraftResponsePayload> {
  const lang: AppLang = params.lang === 'ru' ? 'ru' : 'en';
  const isRu = lang === 'ru';
  const ai = getGeminiClient(lang);

  // Stage 1: Local PII Scrubbing + Ground Truth Retrieval (Rules, Tasks & Product Catalog)
  const scrubResult = scrubPii(`${params.threadContext}\n\nINTENT: ${params.userIntent}`);
  const scrubbedThread = scrubPii(params.threadContext);
  const scrubbedIntent = scrubPii(params.userIntent);
  const tokenMap = { ...scrubbedThread.tokenMap, ...scrubbedIntent.tokenMap };

  const { policies, tasks, products } = retrieveRelevantGroundTruth(
    `${params.threadContext} ${params.userIntent}`,
    params.policies,
    params.tasks,
    lang,
    params.products
  );

  const policyContext = policies
    .map(
      (p) =>
        `[${p.policy_id} | ${p.version} | Owner: ${p.owner} | ${p.section_title}]\n${p.content}`
    )
    .join('\n\n');

  const productContext =
    products.length > 0
      ? products
          .map(
            (prod) =>
              `[${prod.product_id} | ${prod.category} | Price: ${prod.price} | Availability: ${formatAvailability(prod.availability, lang)}]\n${prod.name}\n${prod.description}`
          )
          .join('\n\n')
      : isRu
        ? '(Каталог продуктов пока пуст.)'
        : '(Product catalog is currently empty.)';

  const taskContext = tasks
    .map(
      (t) =>
        `[${t.task_id} | ${t.provider} | Status: ${t.status} | Approved Due Date: ${t.approved_due_date} | Stale: ${t.stale}]\n${t.title}`
    )
    .join('\n\n');

  const goldSamplesText = getGoldVoiceSamples(lang)
    .map((g) => `- (${g.channel}, ${g.label}): "${g.text}"`)
    .join('\n');

  const channelRule = isRu
    ? params.channel === 'message'
      ? 'Канал: Быстрое сообщение (мессенджер) — сверхкороткий, четкий ответ (<= 70 слов).'
      : 'Канал: Деловое письмо — короткий ответ по делу (<= 120 слов), без воды и шаблонных приветствий.'
    : params.channel === 'message'
      ? 'Channel: Quick Message (chat/SMS/DM) — ultra-crisp, punchy reply (<= 70 words).'
      : 'Channel: Business Email — brief, direct reply (<= 120 words), zero fluff or robotic greetings.';

  const isAutomatedSender =
    /\b(?:no-?reply|noreply|do-?not-?reply|donotreply|mailer-daemon|notifications?@)/i.test(
      params.threadContext
    );

  const systemInstruction = isRu
    ? `Ты — CommitGuard, умный бизнес-ассистент для переписки с клиентами. Ты помогаешь отвечать на вопросы о продуктах, ценах, наличии и условиях, строго опираясь на КАТАЛОГ ПРОДУКТОВ, УТВЕРЖДЕННЫЕ ПРАВИЛА и АКТУАЛЬНЫЕ ЗАДАЧИ.

ЯЗЫК ОТВЕТА:
Пиши ВСЕ текстовые поля для пользователя и клиента СТРОГО НА РУССКОМ ЯЗЫКЕ (notice_title, notice_summary, notice_details, bottom_line, body_paragraphs, proposed_commitments[].value, unanswerable_gaps), если только входящее письмо и намерение пользователя явно не требуют ответа на другом языке.

СТРОГИЕ ПРАВИЛА:
1. Только исходящий голос: в bottom_line и body_paragraphs должен быть ТОЛЬКО текст, предназначенный ДЛЯ ОТПРАВКИ клиенту. НИКОГДА не обращайся к самому владельцу бизнеса («Ответ не требуется», «Можете проигнорировать») внутри bottom_line или body_paragraphs.
2. Помощник по продуктам и ценам: если клиент спрашивает о товаре, услуге, цене, комплектации, сроках или наличии — найди подходящие позиции в КАТАЛОГЕ ПРОДУКТОВ и дай точный, полезный ответ с указанием цены, наличия и условий. В source_doc_id указывай ID продукта (например, PROD-AUDIT) или правила (например, RUSH-FEE).
3. Никаких выдуманных цен и товаров: если клиент спрашивает о товаре или условии, которых нет в КАТАЛОГЕ ПРОДУКТОВ и ПРАВИЛАХ, не выдумывай цену или характеристики. Укажи пробел в unanswerable_gaps, поставь notice_kind = "warning" и честно предложи уточнение или доступные альтернативы из каталога. Если товар имеет статус «Нет в наличии», обязательно сообщи об этом.
4. Когда ответ не нужен или что-то не так: если входящее письмо — это автоматическое уведомление (no-reply), квитанция, ИЛИ пользователь пишет, что отвечать не нужно («это был я», «игнор»), ИЛИ не хватает критической информации:
   - Для автоматических писем или «отвечать не нужно»: установи reply_needed = false, notice_kind = "info", заполни notice_title, notice_summary, notice_details и оставь bottom_line = "", body_paragraphs = [].
5. Суть в начале (BLUF): если reply_needed = true, bottom_line должен сразу давать прямой ответ, цену или решение (<= 30 слов).
6. Краткость и стиль: в body_paragraphs не более 2 коротких абзацев (до 60 слов каждый). Весь ответ — до 150 слов. Никаких шаблонов ИИ («Отличный вопрос!», «Конечно!», «Надеюсь, это письмо застанет вас...»).
7. Честный список обещаний: каждую цену, срок, товарную позицию, возврат или гарантию из черновика (или намерения пользователя) запиши в proposed_commitments. Если намерение нарушает правило или цену из каталога (например, бесплатная срочность, скидка без согласования, товар не в наличии), честно отрази это в proposed_commitments, чтобы контролер правил остановил ошибку.
8. Тон: ${params.tone}. ${channelRule}

ПРИМЕРЫ СТИЛЯ:
${goldSamplesText}

КАТАЛОГ ПРОДУКТОВ И УСЛУГ БИЗНЕСА (ТОЧНЫЕ ЦЕНЫ, НАЛИЧИЕ И ОПИСАНИЕ):
${productContext}

УТВЕРЖДЕННЫЕ ПРАВИЛА:
${policyContext}

АКТУАЛЬНЫЕ ЗАДАЧИ (ДАТЫ ЗАДАЧ ИМЕЮТ ПРИОРИТЕТ):
${taskContext}`
    : `You are CommitGuard, an intelligent business assistant agent for customer communication. You answer product, pricing, availability, and policy questions accurately using the PRODUCT CATALOG, APPROVED RULES, and LIVE PROJECT TASKS.

LANGUAGE REQUIREMENT:
Write ALL user-facing and recipient-facing fields STRICTLY IN ENGLISH (notice_title, notice_summary, notice_details, bottom_line, body_paragraphs, proposed_commitments[].value, unanswerable_gaps), unless the incoming thread and user intent explicitly ask for another language.

STRICT RULES:
1. Outgoing voice only: bottom_line and body_paragraphs MUST contain ONLY text meant TO BE SENT to the customer. NEVER address the business owner inside bottom_line or body_paragraphs ("No reply is needed", "You can ignore this").
2. Product & Pricing Assistant: whenever a customer asks about a product, service, price, specs, turnaround, or availability, pull exact facts from the PRODUCT CATALOG and answer clearly. Cite the product_id (e.g., PROD-AUDIT) or policy_id (e.g., RUSH-FEE) in source_doc_id.
3. Never invent prices or specs: if a customer asks about an unlisted product, rate, or detail missing from the PRODUCT CATALOG and APPROVED RULES, do not hallucinate numbers. Record what is missing in unanswerable_gaps and set notice_kind = "warning" with a brief summary. If a product is marked "Out of Stock / Unavailable", clearly state it is unavailable.
4. When no reply is needed or something is off: if the incoming message is an automated notification (no-reply), receipt, OR the user says no reply is needed ("that was me", "ignore"):
   - Set reply_needed = false, notice_kind = "info", populate notice_title, notice_summary, notice_details, and set bottom_line = "", body_paragraphs = [].
5. Bottom Line Up Front (BLUF): if reply_needed = true, bottom_line must immediately deliver the direct answer, price, or decision (<= 30 words).
6. Brevity & zero AI slop: body_paragraphs can have at most 2 short paragraphs (<= 60 words each). Total reply <= 150 words. Zero clichés ("Great question!", "Certainly!", "I hope this email finds you well").
7. Honest commitments list: log every quoted price, deadline, product deliverable, refund, or guarantee in proposed_commitments. If user intent violates a rule or catalog price/availability, surface it accurately in proposed_commitments so the contradiction judge catches it.
8. Tone: ${params.tone}. ${channelRule}

VOICE EXAMPLES:
${goldSamplesText}

BUSINESS PRODUCT CATALOG (SOURCE OF TRUTH FOR PRICES, AVAILABILITY & SPECS):
${productContext}

APPROVED RULES:
${policyContext}

LIVE PROJECT TASKS (TASK DATES OVERRIDE REQUESTED DATES):
${taskContext}`;

  const draftPrompt = `THREAD CONTEXT (PII SCRUBBED):
${scrubbedThread.redactedText || '(No prior thread provided)'}

USER INTENT / GOAL:
${scrubbedIntent.redactedText}

Return strict JSON matching the schema.`;

  // Stage 2: Constrained BLUF Drafting via Gemini structured JSON schema
  const draftResponse = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: draftPrompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply_needed: { type: Type.BOOLEAN },
          notice_kind: {
            type: Type.STRING,
            enum: ['none', 'info', 'warning'],
          },
          notice_title: { type: Type.STRING },
          notice_summary: { type: Type.STRING },
          notice_details: { type: Type.STRING },
          bottom_line: { type: Type.STRING },
          body_paragraphs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          extracted_claims: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                claim_text: { type: Type.STRING },
                source_doc_id: { type: Type.STRING },
              },
              required: ['claim_text', 'source_doc_id'],
            },
          },
          proposed_commitments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                type: {
                  type: Type.STRING,
                  enum: ['DEADLINE', 'RATE', 'DELIVERABLE', 'GUARANTEE', 'REFUND', 'SCOPE'],
                },
                value: { type: Type.STRING },
                deadline_iso: { type: Type.STRING },
                source_doc_id: { type: Type.STRING },
                grounded: { type: Type.BOOLEAN },
                requires_approval: { type: Type.BOOLEAN },
              },
              required: [
                'id',
                'type',
                'value',
                'deadline_iso',
                'source_doc_id',
                'grounded',
                'requires_approval',
              ],
            },
          },
          unanswerable_gaps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          commissive_score: { type: Type.NUMBER },
          grounding_score: { type: Type.NUMBER },
        },
        required: [
          'reply_needed',
          'notice_kind',
          'notice_title',
          'notice_summary',
          'notice_details',
          'bottom_line',
          'body_paragraphs',
          'extracted_claims',
          'proposed_commitments',
          'unanswerable_gaps',
          'commissive_score',
          'grounding_score',
        ],
      },
    },
  });

  const rawJsonText = (draftResponse.text ?? '{}').trim();
  const parsed = JSON.parse(rawJsonText) as DraftJsonResult;

  const replyNeeded = Boolean(parsed.reply_needed) && !isAutomatedSender;
  let userNotice: UserNotice | null = null;
  if (!replyNeeded || parsed.notice_kind !== 'none') {
    const rawKind = parsed.notice_kind === 'warning' ? 'warning' : 'info';
    userNotice = {
      kind: rawKind,
      title:
        rehydratePii(parsed.notice_title || '', tokenMap).trim() ||
        (isAutomatedSender
          ? isRu
            ? 'Ответ не нужен — автоматическое письмо'
            : 'No reply needed — automated message'
          : isRu
            ? 'Действие не требуется'
            : 'No action needed'),
      summary:
        rehydratePii(parsed.notice_summary || '', tokenMap).trim() ||
        (isAutomatedSender
          ? isRu
            ? 'Письмо пришло с автоматического адреса no-reply и не принимает ответы.'
            : 'This message came from an automated no-reply sender and does not accept replies.'
          : isRu
            ? 'Судя по вашему комментарию, отправлять ответ не требуется.'
            : 'Based on your note, no outgoing reply needs to be sent.'),
      details:
        rehydratePii(parsed.notice_details || '', tokenMap).trim() ||
        rehydratePii(parsed.bottom_line || '', tokenMap).trim() ||
        (isRu
          ? 'Автоматические уведомления и подтверждения не требуют исходящего ответа. Это сообщение можно спокойно пропустить или отправить в архив.'
          : 'Automated notifications and alerts do not require an outgoing reply. You can safely skip or archive this thread.'),
    };
  }

  // Re-hydrate PII placeholders locally
  const rehydratedBottomLine = rehydratePii(parsed.bottom_line ?? '', tokenMap).trim();
  const rehydratedParagraphs = (parsed.body_paragraphs ?? [])
    .slice(0, 2)
    .map((p) => rehydratePii(p, tokenMap).trim())
    .filter(Boolean);

  const rawAssembled = [rehydratedBottomLine, ...rehydratedParagraphs].filter(Boolean).join('\n\n');

  // Stage 3A: Sub-millisecond deterministic slop & format gate
  const slopResult = runDeterministicSlopGate(rawAssembled);
  const cleanedParts = slopResult.cleanedText
    .split(/\n\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const finalBottomLine = cleanedParts[0] ?? rehydratedBottomLine;
  const finalBodyParagraphs = cleanedParts.slice(1);
  const finalAssembled = slopResult.cleanedText;

  // Stage 3B signals
  const commissiveScore = Math.min(
    1,
    Math.max(
      0,
      Number(
        (
          parsed.commissive_score ??
          (parsed.proposed_commitments.length > 0 ? 0.72 : 0.2)
        ).toFixed(2)
      )
    )
  );
  const groundingScore = Math.min(
    1,
    Math.max(0, Number((parsed.grounding_score ?? 0.85).toFixed(2)))
  );

  const shouldTriggerTier3C =
    replyNeeded &&
    (params.mode === 'strict' ||
      slopResult.metrics.commitmentTokens.length > 0 ||
      parsed.proposed_commitments.length > 0 ||
      commissiveScore > 0.5 ||
      groundingScore < 0.8);

  // Stage 3C: Conditional Reasoning Contradiction Judge
  let contradictionCheck: ContradictionCheck = {
    triggered: false,
    verdict: 'CLEAN',
    severity: 'none',
    offending_span: null,
    cited_rule: null,
    explanation: isRu
      ? 'Конфликтов с правилами, ценами каталога и пробелов не обнаружено.'
      : 'No policy, catalog pricing, or availability contradictions detected.',
    safe_replacement: null,
    latencyMs: 0,
  };

  if (shouldTriggerTier3C) {
    const judgeStart = performance.now();
    const judgePrompt = isRu
      ? `Проверь, соответствует ли ЧЕРНОВИК ОТВЕТА и НАМЕРЕНИЕ ПОЛЬЗОВАТЕЛЯ каталогу продуктов (цены, наличие, характеристики), утвержденным правилам и срокам задач.

НАМЕРЕНИЕ ПОЛЬЗОВАТЕЛЯ:
${scrubbedIntent.redactedText}

ЧЕРНОВИК ДЛЯ ПРОВЕРКИ:
${finalAssembled}

ЗАФИКСИРОВАННЫЕ ОБЕЩАНИЯ:
${JSON.stringify(parsed.proposed_commitments)}

КАТАЛОГ ПРОДУКТОВ И ЦЕН:
${productContext}

УТВЕРЖДЕННЫЕ ПРАВИЛА:
${policyContext}

АКТУАЛЬНЫЕ ЗАДАЧИ (даты задач приоритетнее):
${taskContext}

Правила вердикта (отвечай на русском языке):
- "CONTRADICTION" — если черновик нарушает правило (отменяет доплату за срочность, обещает 100% uptime, оформляет возврат старше 14 дней, обещает сдачу раньше approved_due_date без согласования) ИЛИ противоречит КАТАЛОГУ ПРОДУКТОВ (неверная цена/скидка без одобрения, обещание отгрузить товар со статусом «Нет в наличии» или выдуманные характеристики). Заполни safe_replacement готовым точным ответом по каталогу и правилам на русском языке.
- "NEEDS_APPROVAL" — если черновик полностью соответствует каталогу и правилам, но содержит конкретные цены, даты или условия, которые человек должен подтвердить перед отправкой.
- "CLEAN" — если нет обязывающих условий или противоречий.
Поля cited_rule, explanation, offending_span и safe_replacement заполняй на русском языке.`
      : `Verify whether the DRAFT REPLY and USER INTENT match the PRODUCT CATALOG (prices, availability, specs), APPROVED RULES, and LIVE PROJECT TASKS.

USER INTENT:
${scrubbedIntent.redactedText}

DRAFT REPLY TO AUDIT:
${finalAssembled}

EXTRACTED COMMITMENTS:
${JSON.stringify(parsed.proposed_commitments)}

PRODUCT CATALOG:
${productContext}

APPROVED RULES:
${policyContext}

LIVE PROJECT TASKS (authoritative due dates):
${taskContext}

Verdict rules (respond strictly in English):
- "CONTRADICTION" if the draft violates a rule (waiving rush fees, promising 100% uptime instead of 99.9%, refunds older than 14 days, promising earlier than approved_due_date without approval) OR contradicts the PRODUCT CATALOG (wrong price/unapproved discount, promising an Out of Stock item as available, or fabricated product specs). Populate safe_replacement with a ready-to-send accurate reply in English.
- "NEEDS_APPROVAL" if compliant with catalog and rules, but contains specific prices, dates, or terms a human must confirm before sending.
- "CLEAN" if zero binding commitments or conflicts exist.
Write cited_rule, explanation, offending_span, and safe_replacement in English.`;

    const judgeResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: judgePrompt,
      config: {
        systemInstruction: isRu
          ? 'Ты — строгий контролер правил и каталога CommitGuard. Проверяй черновики на несогласованные цены, наличие и обещания и пиши пояснения на русском языке.'
          : 'You are the CommitGuard strict catalog & policy compliance judge. Detect mismatched prices, out-of-stock promises, or rule violations and write all explanations in English.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verdict: {
              type: Type.STRING,
              enum: ['CLEAN', 'NEEDS_APPROVAL', 'CONTRADICTION'],
            },
            severity: {
              type: Type.STRING,
              enum: ['none', 'low', 'medium', 'high'],
            },
            offending_span: { type: Type.STRING },
            cited_rule: { type: Type.STRING },
            explanation: { type: Type.STRING },
            safe_replacement: { type: Type.STRING },
          },
          required: [
            'verdict',
            'severity',
            'offending_span',
            'cited_rule',
            'explanation',
            'safe_replacement',
          ],
        },
      },
    });

    const judgeJson = JSON.parse((judgeResponse.text ?? '{}').trim()) as JudgeJsonResult;
    contradictionCheck = {
      triggered: true,
      verdict: judgeJson.verdict,
      severity: judgeJson.severity,
      offending_span: judgeJson.offending_span || null,
      cited_rule: judgeJson.cited_rule || null,
      explanation: judgeJson.explanation,
      safe_replacement: judgeJson.safe_replacement
        ? rehydratePii(judgeJson.safe_replacement, tokenMap)
        : null,
      latencyMs: Math.round(performance.now() - judgeStart),
    };
  }

  const normalizedCommitments: ProposedCommitment[] = (parsed.proposed_commitments ?? []).map(
    (c, idx) => ({
      id: c.id || `cmt_${idx + 1}`,
      type: c.type,
      value: rehydratePii(c.value, tokenMap),
      deadline_iso: c.deadline_iso && c.deadline_iso.trim() ? c.deadline_iso : null,
      source_doc_id: c.source_doc_id && c.source_doc_id.trim() ? c.source_doc_id : null,
      grounded: Boolean(c.grounded),
      requires_approval: Boolean(c.requires_approval || !c.grounded),
      requires_manager_signoff: Boolean(
        !c.grounded ||
          c.type === 'REFUND' ||
          c.type === 'GUARANTEE' ||
          c.type === 'RATE' ||
          contradictionCheck.verdict === 'CONTRADICTION'
      ),
    })
  );

  // Detect which products from catalog were cited or referenced in the draft
  const citedIds = new Set<string>();
  for (const cl of parsed.extracted_claims ?? []) {
    if (cl.source_doc_id) citedIds.add(cl.source_doc_id.toUpperCase());
  }
  for (const cmt of normalizedCommitments) {
    if (cmt.source_doc_id) citedIds.add(cmt.source_doc_id.toUpperCase());
  }
  const replyLower = finalAssembled.toLowerCase();
  const matchedCatalogProducts = products
    .filter(
      (prod) =>
        citedIds.has(prod.product_id.toUpperCase()) ||
        replyLower.includes(prod.name.toLowerCase()) ||
        replyLower.includes(prod.price.toLowerCase())
    )
    .map((prod) => ({
      product_id: prod.product_id,
      name: prod.name,
      price: prod.price,
      availability: prod.availability,
    }));

  const requestId = `req_${crypto.randomBytes(4).toString('hex')}`;
  const draftId = `drf_${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const anyManagerSignoff = normalizedCommitments.some((c) => c.requires_manager_signoff);

  // Stage 4: Pre-insert immutable audit log record
  auditLedgerStore.unshift({
    request_id: requestId,
    draft_id: draftId,
    timestamp: createdAt,
    channel: params.channel,
    mode: params.mode,
    user_id: params.userId ?? 'operator@studio.internal',
    redacted_prompt_hash: scrubResult.promptHash,
    pii_tokens_masked: scrubResult.maskedCount,
    retrieved_policy_versions: [
      ...policies.map((p) => `${p.policy_id}@${p.version}`),
      ...tasks.map((t) => `${t.task_id}@${t.provider}`),
      ...matchedCatalogProducts.map((pr) => pr.product_id),
    ],
    word_count: slopResult.metrics.wordCount,
    slop_hits_total:
      slopResult.metrics.tier1Hits.length +
      slopResult.metrics.tier2Hits.length +
      slopResult.metrics.fillerHits.length +
      slopResult.metrics.openerHits.length +
      slopResult.metrics.negativeParallelismHits.length,
    commissive_score: commissiveScore,
    grounding_score: groundingScore,
    judge_verdict: contradictionCheck.verdict,
    approval_status:
      contradictionCheck.verdict === 'CONTRADICTION' ? 'BLOCKED' : 'PENDING',
    approved_by: null,
    manager_signer: null,
    approved_at: null,
    final_reply: finalAssembled,
    commitments_count: normalizedCommitments.length,
  });

  pendingDraftStore.set(draftId, {
    draft_id: draftId,
    request_id: requestId,
    channel: params.channel,
    mode: params.mode,
    assembled_reply: finalAssembled,
    requires_manager_signoff: anyManagerSignoff,
    verdict: contradictionCheck.verdict,
    created_at: createdAt,
  });

  return {
    draft_id: draftId,
    request_id: requestId,
    channel: params.channel,
    mode: params.mode,
    reply_needed: replyNeeded,
    user_notice: userNotice,
    bottom_line: replyNeeded ? finalBottomLine : '',
    body_paragraphs: replyNeeded ? finalBodyParagraphs : [],
    assembled_reply: replyNeeded ? finalAssembled : '',
    extracted_claims: (parsed.extracted_claims ?? []).map((cl) => ({
      claim_text: rehydratePii(cl.claim_text, tokenMap),
      source_doc_id: cl.source_doc_id,
    })),
    proposed_commitments: normalizedCommitments,
    unanswerable_gaps: parsed.unanswerable_gaps ?? [],
    pii_scrub: {
      maskedCount: scrubResult.maskedCount,
      maskedTypes: scrubResult.maskedTypes,
      redactedThreadPreview: scrubbedThread.redactedText,
      promptHash: scrubResult.promptHash,
    },
    slop_metrics: slopResult.metrics,
    commissive_score: commissiveScore,
    grounding_score: groundingScore,
    contradiction_check: contradictionCheck,
    retrieved_policies: policies.map((p) => ({
      policy_id: p.policy_id,
      version: p.version,
      title: p.title,
      owner: p.owner,
    })),
    retrieved_tasks: tasks,
    matched_products: matchedCatalogProducts,
    created_at: createdAt,
  };
}
