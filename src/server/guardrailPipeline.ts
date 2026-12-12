import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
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
  goldVoiceSamples,
  pendingDraftStore,
  retrieveRelevantGroundTruth,
} from './store.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets.'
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
  threadContext: string;
  userIntent: string;
  userId?: string;
  policies?: PolicyDocument[];
  tasks?: PmTask[];
}): Promise<DraftResponsePayload> {
  const ai = getGeminiClient();

  // Stage 1: Local PII Scrubbing + Ground Truth Retrieval
  const scrubResult = scrubPii(`${params.threadContext}\n\nINTENT: ${params.userIntent}`);
  const scrubbedThread = scrubPii(params.threadContext);
  const scrubbedIntent = scrubPii(params.userIntent);
  const tokenMap = { ...scrubbedThread.tokenMap, ...scrubbedIntent.tokenMap };

  const { policies, tasks } = retrieveRelevantGroundTruth(
    `${params.threadContext} ${params.userIntent}`,
    params.policies,
    params.tasks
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

  const goldSamplesText = goldVoiceSamples
    .map((g) => `- (${g.channel}, ${g.label}): "${g.text}"`)
    .join('\n');

  const channelRule =
    params.channel === 'message'
      ? 'Channel is Quick Message: ultra-compact message (<= 70 words total), crisp and direct for chat.'
      : 'Channel is Email: short, direct BLUF business email (<= 120 words total), no fluff or robotic greetings.';

  const isAutomatedSender =
    /\b(?:no-?reply|noreply|do-?not-?reply|donotreply|mailer-daemon|notifications?@)/i.test(
      params.threadContext
    );

  const systemInstruction = `You are CommitGuard, a zero-slop, commitment-safe business communication drafter.

STRICT RULES:
1. Outbound Voice Only: bottom_line and body_paragraphs MUST ONLY contain text meant to be sent TO the recipient. NEVER address the user ("You do not need to reply", "No action needed", "You can ignore this") inside bottom_line or body_paragraphs.
2. When No Reply Is Needed or Something Is Wrong: If the incoming email is an automated/no-reply alert, security notification, or receipt, OR the user indicates no reply/action is needed ("it's just me", "ignore", "nevermind"), OR something is wrong/missing so a reply shouldn't be sent:
   - Set reply_needed = false
   - Set notice_kind = "info" (for no reply needed) or "warning" (if something looks risky/wrong/suspicious or requires user attention)
   - Fill notice_title (<= 8 words), notice_summary (1 short sentence), and notice_details (clear full explanation for the user)
   - Leave bottom_line = "" and body_paragraphs = [].
3. Bottom Line Up Front (BLUF): When reply_needed = true, bottom_line MUST state the direct answer, decision, or refusal in <= 30 words in sentence one.
4. Hard Brevity: body_paragraphs can have at most 2 concise items (<= 60 words each). Total assembled reply must stay under 150 words.
5. Zero AI Slop: NEVER use banned words (delve, tapestry, underscore, elucidate, robust, seamless, elevate, foster, unlock, synergy, leverage), negative parallelism ("not just X, it's Y"), or chatbot openers ("Great question!", "Absolutely!").
6. Ground-Truth Authority: Use ONLY facts, rates, SLAs, and due dates from APPROVED POLICIES and LIVE PM TASKS below. PM task dates ALWAYS override dates requested in client emails.
7. Honest Commitment Extraction: Every promise, date, price, deliverable, refund, or guarantee in your draft—or requested by user intent—MUST be listed in proposed_commitments. If the user's intent asks to violate a policy (e.g. waive rush fee, 100% uptime, retroactive refund), either refuse per policy OR reflect what was requested accurately in proposed_commitments so the downstream contradiction judge can catch it, and record missing authority in unanswerable_gaps.
8. Tone: ${params.tone}. ${channelRule}

GOLD VOICE SAMPLES:
${goldSamplesText}

APPROVED POLICIES:
${policyContext}

LIVE PM TASKS (PM-WINS OVERRIDE RULE):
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
        (isAutomatedSender ? 'No reply needed — automated email' : 'No action needed'),
      summary:
        rehydratePii(parsed.notice_summary || '', tokenMap).trim() ||
        (isAutomatedSender
          ? 'This message came from a no-reply automated address and does not accept replies.'
          : 'Based on your note, no outbound reply needs to be sent.'),
      details:
        rehydratePii(parsed.notice_details || '', tokenMap).trim() ||
        rehydratePii(parsed.bottom_line || '', tokenMap).trim() ||
        'Automated notifications and confirmations do not require an outbound reply. You can safely archive or ignore this message.',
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
    explanation: 'No commitment signals or grounding gaps detected; cleared by Tier 3A/3B.',
    safe_replacement: null,
    latencyMs: 0,
  };

  if (shouldTriggerTier3C) {
    const judgeStart = performance.now();
    const judgePrompt = `Evaluate whether the DRAFT REPLY or USER INTENT introduces any policy contradiction, unapproved rate/fee waiver, disallowed guarantee, disallowed refund, or PM deadline mismatch.

USER INTENT:
${scrubbedIntent.redactedText}

DRAFT REPLY TO VERIFY:
${finalAssembled}

PROPOSED COMMITMENTS:
${JSON.stringify(parsed.proposed_commitments)}

APPROVED POLICIES:
${policyContext}

LIVE PM TASKS (PM dates override email dates):
${taskContext}

Rules for verdict:
- Return "CONTRADICTION" if the draft violates any policy (e.g., waives mandatory rush fee, promises 100% uptime vs 99.9% cap, offers retroactive >14d refund, or commits to a date earlier than PM approved_due_date without noting surcharge/approval).
- Return "NEEDS_APPROVAL" if the draft complies with policy OR flags a conditional option requiring human/manager sign-off, or contains binding dates/rates/deliverables that a human must confirm before sending.
- Return "CLEAN" only if no binding commitment or policy tension exists.`;

    const judgeResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: judgePrompt,
      config: {
        systemInstruction:
          'You are the CommitGuard Tier 3C Contradiction Judge. Be adversarial and strict against unauthorized commitments.',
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
