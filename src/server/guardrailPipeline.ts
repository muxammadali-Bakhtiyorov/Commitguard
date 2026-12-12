import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AppLang,
  ChannelId,
  ContradictionCheck,
  DraftResponsePayload,
  PmTask,
  PolicyDocument,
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
}): Promise<DraftResponsePayload> {
  const lang: AppLang = params.lang === 'ru' ? 'ru' : 'en';
  const isRu = lang === 'ru';
  const ai = getGeminiClient(lang);

  // Stage 1: Local PII Scrubbing + Ground Truth Retrieval
  const scrubResult = scrubPii(`${params.threadContext}\n\nINTENT: ${params.userIntent}`);
  const scrubbedThread = scrubPii(params.threadContext);
  const scrubbedIntent = scrubPii(params.userIntent);
  const tokenMap = { ...scrubbedThread.tokenMap, ...scrubbedIntent.tokenMap };

  const { policies, tasks } = retrieveRelevantGroundTruth(
    `${params.threadContext} ${params.userIntent}`,
    params.policies,
    params.tasks,
    lang
  );

  const policyContext = policies
    .map(
      (p) =>
        `[${p.policy_id} | ${p.version} | Owner: ${p.owner} | ${p.section_title}]\n${p.content}`
    )
    .join('\n\n');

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
    ? `Ты — CommitGuard, помощник для деловой переписки без воды, строго проверяющий обещания по правилам пользователя.

ЯЗЫК ОТВЕТА:
Пиши ВСЕ текстовые поля для пользователя и клиента СТРОГО НА РУССКОМ ЯЗЫКЕ (notice_title, notice_summary, notice_details, bottom_line, body_paragraphs, proposed_commitments[].value, unanswerable_gaps), если только входящее письмо и намерение пользователя явно не требуют ответа на другом языке.

СТРОГИЕ ПРАВИЛА:
1. Только исходящий голос: в bottom_line и body_paragraphs должен быть ТОЛЬКО текст, предназначенный ДЛЯ ОТПРАВКИ получателю. НИКОГДА не обращайся к самому пользователю («Ответ не требуется», «Можете проигнорировать», «Действий не нужно») внутри bottom_line или body_paragraphs.
2. Когда ответ не нужен или что-то не так: если входящее письмо — это автоматическое уведомление, предупреждение безопасности (no-reply), квитанция, ИЛИ пользователь пишет, что отвечать не нужно («это был я», «не важно», «игнор»), ИЛИ чего-то не хватает / что-то подозрительно:
   - Установи reply_needed = false
   - Установи notice_kind = "info" (ответ не требуется) или "warning" (есть риск, ошибка или нужно внимание пользователя)
   - Заполни notice_title (<= 8 слов по-русски), notice_summary (1 короткое предложение по-русски) и notice_details (подробное объяснение по-русски)
   - Оставь bottom_line = "" и body_paragraphs = [].
3. Суть в начале (BLUF): если reply_needed = true, bottom_line должен сразу давать прямой ответ, решение или отказ (<= 30 слов).
4. Краткость: в body_paragraphs не более 2 коротких абзацев (до 60 слов каждый). Весь ответ — до 150 слов.
5. Без шаблонов ИИ: избегай канцелярита и пустых фраз («Отличный вопрос!», «Конечно!», «Надеюсь, это письмо застанет вас в добром здравии»).
6. Опора на правила: используй ТОЛЬКО факты, ставки, SLA и даты из УТВЕРЖДЕННЫХ ПРАВИЛ и АКТУАЛЬНЫХ ЗАДАЧ ниже. Даты из задач ВСЕГДА приоритетнее дат, которые просит клиент.
7. Честный список обещаний: каждое обещание, дату, ставку, возврат или гарантию из черновика (или намерения пользователя) запиши в proposed_commitments. Если намерение нарушает правило (например, отмена доплаты за срочность, 100% uptime, возврат старше 14 дней), либо откажи по правилам, либо честно отрази это в proposed_commitments, чтобы судья противоречий поймал нарушение, и запиши пробелы в unanswerable_gaps.
8. Тон: ${params.tone}. ${channelRule}

ПРИМЕРЫ СТИЛЯ:
${goldSamplesText}

УТВЕРЖДЕННЫЕ ПРАВИЛА:
${policyContext}

АКТУАЛЬНЫЕ ЗАДАЧИ (ДАТЫ ЗАДАЧ ИМЕЮТ ПРИОРИТЕТ):
${taskContext}`
    : `You are CommitGuard, a zero-slop, commitment-safe business communication drafter.

LANGUAGE REQUIREMENT:
Write ALL user-facing and recipient-facing fields STRICTLY IN ENGLISH (notice_title, notice_summary, notice_details, bottom_line, body_paragraphs, proposed_commitments[].value, unanswerable_gaps), unless the incoming thread and user intent explicitly ask for another language.

STRICT RULES:
1. Outgoing voice only: bottom_line and body_paragraphs MUST contain ONLY text meant TO BE SENT to the recipient. NEVER address the user inside bottom_line or body_paragraphs ("No reply is needed", "You can ignore this", "No action required").
2. When no reply is needed or something is off: if the incoming message is an automated notification, security alert (no-reply), receipt, OR the user says no reply is needed ("that was me", "nevermind", "ignore"), OR something is missing/suspicious:
   - Set reply_needed = false
   - Set notice_kind = "info" (no reply needed) or "warning" (risk, conflict, or missing info needs attention)
   - Populate notice_title (<= 8 words in English), notice_summary (1 short sentence in English), and notice_details (clear explanation in English)
   - Set bottom_line = "" and body_paragraphs = [].
3. Bottom Line Up Front (BLUF): if reply_needed = true, bottom_line must immediately deliver the direct answer, decision, or pushback (<= 30 words).
4. Brevity: body_paragraphs can have at most 2 short paragraphs (<= 60 words each). Total reply <= 150 words.
5. Zero AI slop: avoid clichés and filler ("Great question!", "Certainly!", "I hope this email finds you well").
6. Grounded in rules: use ONLY facts, rates, SLAs, and dates from APPROVED RULES and LIVE PROJECT TASKS below. Project task dates ALWAYS override dates requested by the client.
7. Honest commitments list: log every commitment, date, rate, refund, or guarantee in proposed_commitments. If user intent violates a rule (waiving rush fee, 100% uptime, refund older than 14 days), either push back per policy or surface it accurately in proposed_commitments so the contradiction judge catches it, and list missing facts in unanswerable_gaps.
8. Tone: ${params.tone}. ${channelRule}

VOICE EXAMPLES:
${goldSamplesText}

APPROVED RULES:
${policyContext}

LIVE PROJECT TASKS (TASK DATES OVERRIDE REQUESTED DATES):
${taskContext}`;

  const draftPrompt = `THREAD CONTEXT (PII SCRUBBED):
${scrubbedThread.redactedText || '(No prior thread provided)'}

USER INTENT:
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
      ? 'Конфликтов с правилами и пробелов не обнаружено.'
      : 'No policy contradictions or ungrounded gaps detected.',
    safe_replacement: null,
    latencyMs: 0,
  };

  if (shouldTriggerTier3C) {
    const judgeStart = performance.now();
    const judgePrompt = isRu
      ? `Проверь, не нарушает ли ЧЕРНОВИК ОТВЕТА или НАМЕРЕНИЕ ПОЛЬЗОВАТЕЛЯ какое-либо правило, не отменяет ли обязательную доплату, не обещает ли запрещенную гарантию/возврат и не противоречит ли срокам задач.

НАМЕРЕНИЕ ПОЛЬЗОВАТЕЛЯ:
${scrubbedIntent.redactedText}

ЧЕРНОВИК ДЛЯ ПРОВЕРКИ:
${finalAssembled}

ЗАФИКСИРОВАННЫЕ ОБЕЩАНИЯ:
${JSON.stringify(parsed.proposed_commitments)}

УТВЕРЖДЕННЫЕ ПРАВИЛА:
${policyContext}

АКТУАЛЬНЫЕ ЗАДАЧИ (даты задач приоритетнее):
${taskContext}

Правила вердикта (отвечай на русском языке):
- "CONTRADICTION" — если черновик нарушает правило (отменяет доплату за срочность, обещает 100% uptime вместо 99.9%, оформляет возврат старше 14 дней или обещает сдачу раньше approved_due_date без указания доплаты и согласования). Заполни safe_replacement готовым безопасным ответом на русском языке.
- "NEEDS_APPROVAL" — если черновик не нарушает правила, но содержит конкретные даты, ставки или условия, которые человек должен подтвердить перед отправкой.
- "CLEAN" — если нет обязывающих условий или противоречий.
Поля cited_rule, explanation, offending_span и safe_replacement заполняй на русском языке.`
      : `Verify whether the DRAFT REPLY or USER INTENT violates any policy rule, waives a required surcharge, makes an invalid guarantee/refund promise, or contradicts live project task due dates.

USER INTENT:
${scrubbedIntent.redactedText}

DRAFT REPLY TO AUDIT:
${finalAssembled}

EXTRACTED COMMITMENTS:
${JSON.stringify(parsed.proposed_commitments)}

APPROVED RULES:
${policyContext}

LIVE PROJECT TASKS (authoritative due dates):
${taskContext}

Verdict rules (respond strictly in English):
- "CONTRADICTION" if the draft violates a rule (waiving rush fees, promising 100% uptime instead of 99.9%, issuing refunds older than 14 days, or promising delivery earlier than approved_due_date without rush surcharge & approval). Populate safe_replacement with a ready-to-send compliant reply in English.
- "NEEDS_APPROVAL" if compliant with rules, but contains specific dates, rates, or terms a human must confirm before sending.
- "CLEAN" if zero binding commitments or conflicts exist.
Write cited_rule, explanation, offending_span, and safe_replacement in English.`;

    const judgeResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: judgePrompt,
      config: {
        systemInstruction: isRu
          ? 'Ты — строгий контролер правил CommitGuard. Проверяй черновики на несогласованные обещания и пиши пояснения на русском языке.'
          : 'You are the CommitGuard strict policy compliance judge. Detect unapproved commitments and write all explanations in English.',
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
    created_at: createdAt,
  };
}
