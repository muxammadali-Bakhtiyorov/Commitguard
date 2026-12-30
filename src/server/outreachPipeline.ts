import { GoogleGenAI } from '@google/genai';
import {
  ACCESSIBLE_MODELS,
  getProviderForModel,
  normalizeModelId,
} from '../shared/models.ts';
import type {
  AccessibleModelId,
  ApiKeySlotId,
  AppLang,
  OutreachLead,
  OutreachProfile,
  ProfileEditableField,
  ProfileUpdateProposal,
  ServerAiStatus,
  SourceCitation,
  UserApiKeys,
} from '../shared/types.ts';
import { redactApiKeysFromText } from './auth.ts';
import {
  callOpenAiCompatJson,
  getOpenAiCompatEnvStatus,
  type OpenAiCompatUserCredentials,
} from './openaiCompat.ts';
import { runDeterministicSlopGate } from './slopGate.ts';

export { ACCESSIBLE_MODELS };

const PROFILE_MAX_LENGTHS: Record<ProfileEditableField, number> = {
  fullName: 120,
  headline: 200,
  bio: 4000,
  education: 500,
  skills: 1000,
  achievements: 2000,
  goals: 1000,
  links: 600,
  tonePreference: 600,
  signature: 400,
};

const ALLOWED_PROFILE_FIELDS = Object.keys(PROFILE_MAX_LENGTHS) as ProfileEditableField[];

const EMAIL_REGEX = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

const clientCache = new Map<string, GoogleGenAI>();

export function normalizeModel(raw?: unknown, fallback: AccessibleModelId = 'gemini-helium'): AccessibleModelId {
  return normalizeModelId(raw, fallback);
}

export function getServerAiStatus(): ServerAiStatus {
  const primaryKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const scoutKeyConfigured = Boolean(process.env.GEMINI_SCOUT_API_KEY?.trim());
  const compat = getOpenAiCompatEnvStatus();
  return {
    primaryKeyConfigured,
    scoutKeyConfigured,
    openrouterKeyConfigured: compat.openrouterKeyConfigured,
    groqKeyConfigured: compat.groqKeyConfigured,
    customConfigured: compat.customConfigured,
    customModelLabel: compat.customModelLabel,
    models: ACCESSIBLE_MODELS,
  };
}

type KeySource = 'user_scout' | 'user_primary' | 'scout' | 'primary';

function toCompatUserCreds(userKeys?: UserApiKeys): OpenAiCompatUserCredentials | undefined {
  if (!userKeys) return undefined;
  return {
    openrouterKey: userKeys.openrouter,
    groqKey: userKeys.groq,
    customApiKey: userKeys.customApiKey,
    customBaseUrl: userKeys.customBaseUrl,
    customModel: userKeys.customModel,
  };
}

function getClientForRole(
  role: 'scout' | 'writer',
  lang: AppLang,
  userKeys?: UserApiKeys
): { ai: GoogleGenAI; keySource: KeySource; activeKey: string } {
  // User-supplied keys ALWAYS take priority over server environment keys
  const userPrimary = userKeys?.gemini?.trim() || '';
  const userScout = userKeys?.geminiScout?.trim() || '';

  if (role === 'scout' && userScout) {
    return {
      ai: new GoogleGenAI({
        apiKey: userScout,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
          retryOptions: { attempts: 1 },
        },
      }),
      keySource: 'user_scout',
      activeKey: userScout,
    };
  }
  if (userPrimary) {
    return {
      ai: new GoogleGenAI({
        apiKey: userPrimary,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
          retryOptions: { attempts: 1 },
        },
      }),
      keySource: 'user_primary',
      activeKey: userPrimary,
    };
  }

  const primaryKey = process.env.GEMINI_API_KEY?.trim() || '';
  const scoutKey = process.env.GEMINI_SCOUT_API_KEY?.trim() || '';
  const chosenKey = role === 'scout' && scoutKey ? scoutKey : primaryKey;
  const keySource: KeySource = role === 'scout' && scoutKey ? 'scout' : 'primary';

  if (!chosenKey) {
    const err = new Error(
      lang === 'ru'
        ? 'Добавьте свой Gemini API-ключ в разделе «Настройка ИИ», чтобы запускать поиск и генерацию писем.'
        : lang === 'uz'
          ? 'Qidiruv va xat yozish uchun «AI sozlamalari» bo‘limida o‘z Gemini API kalitingizni qo‘shing.'
          : 'Add your own Gemini API key in AI Setup to run live web search and drafting.'
    );
    err.name = 'ConfigError';
    throw err;
  }

  let client = clientCache.get(chosenKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey: chosenKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
        retryOptions: {
          attempts: 1,
        },
      },
    });
    clientCache.set(chosenKey, client);
  }

  return { ai: client, keySource, activeKey: chosenKey };
}

function shouldFallbackToFastModel(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('500') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('deadline')
  );
}

function localizedTimeoutMessage(lang: AppLang, seconds: number): string {
  if (lang === 'ru') {
    return `ИИ не ответил за ${seconds} сек. Попробуйте еще раз или выберите более быструю модель (Gemini Helium / Flash Lite) в разделе «Настройка ИИ».`;
  }
  if (lang === 'uz') {
    return `AI ${seconds} soniya ichida javob bermadi. Qayta urinib ko‘ring yoki «AI sozlama» bo‘limida tezroq modelni (Gemini Helium / Flash Lite) tanlang.`;
  }
  return `AI did not respond within ${seconds}s. Please try again or switch to a faster model (Gemini Helium / Flash Lite) in AI Setup.`;
}

function safeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

function extractCitationsFromInteraction(interaction: unknown): SourceCitation[] {
  const seen = new Set<string>();
  const citations: SourceCitation[] = [];
  const steps = (interaction as { steps?: Array<{ type?: string; content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }> }> })?.steps ?? [];

  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    for (const block of step.content ?? []) {
      if (block?.type !== 'text') continue;
      for (const ann of block.annotations ?? []) {
        if (ann?.type !== 'url_citation' || !ann.url) continue;
        const cleanUrl = safeHttpUrl(ann.url);
        if (!cleanUrl || seen.has(cleanUrl)) continue;
        seen.add(cleanUrl);
        citations.push({
          url: cleanUrl,
          title: (ann.title || cleanUrl).trim().slice(0, 140),
        });
      }
    }
  }
  return citations.slice(0, 16);
}

function extractOutputText(interaction: unknown): string {
  const direct = (interaction as { output_text?: string })?.output_text;
  if (typeof direct === 'string' && direct.trim()) {
    return direct.trim();
  }
  const steps = (interaction as { steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> })?.steps ?? [];
  const chunks: string[] = [];
  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    for (const block of step.content ?? []) {
      if (block?.type === 'text' && typeof block.text === 'string') {
        chunks.push(block.text);
      }
    }
  }
  return chunks.join('\n').trim();
}

function formatLanguageDirective(lang: AppLang): string {
  if (lang === 'ru') {
    return 'Write all user-facing text, subjects, bodies, and explanations in natural Russian unless the user prompt explicitly asks for English or another language.';
  }
  if (lang === 'uz') {
    return 'Write all user-facing text, subjects, bodies, and explanations in natural Uzbek (Latin script) unless the user prompt explicitly asks for English or another language.';
  }
  return 'Write in crisp, natural English unless the user prompt explicitly asks for another language.';
}

function formatProfileMemory(profile?: Partial<OutreachProfile>): string {
  if (!profile) return '(No profile details saved yet.)';
  const lines: string[] = [];
  if (profile.fullName?.trim()) lines.push(`Name: ${profile.fullName.trim()}`);
  if (profile.headline?.trim()) lines.push(`Role / Headline: ${profile.headline.trim()}`);
  if (profile.education?.trim()) lines.push(`Education: ${profile.education.trim()}`);
  if (profile.bio?.trim()) lines.push(`About / Background: ${profile.bio.trim()}`);
  if (profile.skills?.trim()) lines.push(`Skills & Tools: ${profile.skills.trim()}`);
  if (profile.achievements?.trim()) lines.push(`Key Projects & Achievements: ${profile.achievements.trim()}`);
  if (profile.goals?.trim()) lines.push(`Current Goals: ${profile.goals.trim()}`);
  if (profile.links?.trim()) lines.push(`Links / Portfolio: ${profile.links.trim()}`);
  if (profile.tonePreference?.trim()) lines.push(`Preferred Writing Tone: ${profile.tonePreference.trim()}`);
  return lines.length > 0 ? lines.join('\n') : '(No profile details saved yet.)';
}

function parseJsonSafely<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as T;
    }
    throw new Error('Model returned invalid structured JSON.');
  }
}

function makeLeadId(index: number): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `LEAD-${ts}-${index + 1}-${rand}`.slice(0, 64);
}

function thinkingLevelFor(
  model: AccessibleModelId,
  depth: 'minimal' | 'fast' | 'balanced'
): 'minimal' | 'low' | 'medium' {
  if (depth === 'minimal') {
    // gemini-4-hydrogen does NOT support "minimal" (returns 400); use "low" there.
    return model === 'gemini-4-hydrogen' ? 'low' : 'minimal';
  }
  if (depth === 'balanced' && model === 'gemini-4-hydrogen') return 'medium';
  return 'low';
}

async function runSingleInteractionWithTimeout(
  ai: GoogleGenAI,
  payload: Record<string, unknown>,
  timeoutMs: number,
  lang: AppLang
): Promise<unknown> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      const err = new Error(localizedTimeoutMessage(lang, Math.round(timeoutMs / 1000)));
      err.name = 'TimeoutError';
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      ai.interactions.create(payload as never, {
        timeout_ms: timeoutMs,
        maxRetries: 0,
        signal: controller.signal,
      } as never),
      timeoutPromise,
    ]);
  } catch (err) {
    if (controller.signal.aborted) {
      const timeoutErr = new Error(localizedTimeoutMessage(lang, Math.round(timeoutMs / 1000)));
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callInteractionWithFallback(
  role: 'scout' | 'writer',
  model: AccessibleModelId,
  lang: AppLang,
  buildPayload: (targetModel: AccessibleModelId) => Record<string, unknown>,
  options?: { timeoutMs?: number; fallbackTimeoutMs?: number; userKeys?: UserApiKeys }
): Promise<{ interaction: unknown; modelUsed: AccessibleModelId; keySource: KeySource }> {
  const { ai, keySource, activeKey } = getClientForRole(role, lang, options?.userKeys);
  const timeoutMs = options?.timeoutMs ?? 30000;
  const fallbackTimeoutMs = options?.fallbackTimeoutMs ?? 22000;
  try {
    const interaction = await runSingleInteractionWithTimeout(
      ai,
      buildPayload(model),
      timeoutMs,
      lang
    );
    return { interaction, modelUsed: model, keySource };
  } catch (err) {
    if (shouldFallbackToFastModel(err) && model !== 'gemini-3.5-flash-lite') {
      const safeErr = redactApiKeysFromText(err instanceof Error ? err.message : String(err), [activeKey]);
      console.warn(
        `[CommitGuard] ${role} model "${model}" failed or timed out; falling back to gemini-3.5-flash-lite.`,
        safeErr
      );
      try {
        const interaction = await runSingleInteractionWithTimeout(
          ai,
          buildPayload('gemini-3.5-flash-lite'),
          fallbackTimeoutMs,
          lang
        );
        return { interaction, modelUsed: 'gemini-3.5-flash-lite', keySource };
      } catch (fallbackErr) {
        const msg = redactApiKeysFromText(
          fallbackErr instanceof Error ? fallbackErr.message : 'Request failed',
          [activeKey]
        );
        const cleaned = new Error(msg);
        cleaned.name = fallbackErr instanceof Error ? fallbackErr.name : 'Error';
        throw cleaned;
      }
    }
    const msg = redactApiKeysFromText(
      err instanceof Error ? err.message : 'Request failed',
      [activeKey]
    );
    const cleaned = new Error(msg);
    cleaned.name = err instanceof Error ? err.name : 'Error';
    throw cleaned;
  }
}

export async function testUserApiKey(params: {
  slot: ApiKeySlotId;
  userKeys: UserApiKeys;
  lang: AppLang;
}): Promise<{ ok: boolean; slot: ApiKeySlotId; message: string }> {
  if (params.slot === 'gemini' || params.slot === 'gemini_scout') {
    const candidateKey =
      params.slot === 'gemini_scout'
        ? params.userKeys.geminiScout?.trim() || ''
        : params.userKeys.gemini?.trim() || '';
    if (!candidateKey) {
      throw new Error('Enter a Gemini API key first.');
    }
    const ai = new GoogleGenAI({
      apiKey: candidateKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        retryOptions: { attempts: 1 },
      },
    });
    try {
      await runSingleInteractionWithTimeout(
        ai,
        {
          model: 'gemini-3.5-flash-lite',
          input: 'Reply with OK.',
          generation_config: { thinking_level: 'minimal' },
          store: false,
        },
        15000,
        params.lang
      );
      return {
        ok: true,
        slot: params.slot,
        message:
          params.lang === 'ru'
            ? 'Ключ Gemini работает.'
            : params.lang === 'uz'
              ? 'Gemini kaliti ishlayapti.'
              : 'Gemini key verified.',
      };
    } catch (err) {
      const safeMsg = redactApiKeysFromText(
        err instanceof Error ? err.message : 'Verification failed',
        [candidateKey]
      );
      throw new Error(safeMsg);
    }
  }

  const provider = params.slot === 'openrouter' ? 'openrouter' : params.slot === 'groq' ? 'groq' : 'custom';
  const testModel: AccessibleModelId =
    provider === 'openrouter'
      ? 'openrouter/free'
      : provider === 'groq'
        ? 'openai/gpt-oss-20b'
        : 'custom-openai';

  await callOpenAiCompatJson({
    provider,
    modelId: testModel,
    systemInstruction: 'Reply with OK.',
    userPrompt: 'Ping',
    timeoutMs: 15000,
    lang: params.lang,
    userCredentials: toCompatUserCreds(params.userKeys),
    useJsonFormat: false,
    maxTokens: 16,
  });

  return {
    ok: true,
    slot: params.slot,
    message:
      params.lang === 'ru'
        ? 'Ключ проверен и готов к работе.'
        : params.lang === 'uz'
          ? 'Kalit tasdiqlandi va ishlashga tayyor.'
          : 'API key verified and ready.',
  };
}

export interface ScoutCandidate {
  name: string;
  role: string;
  organization: string;
  email: string;
  emailVerifiedFromSource: boolean;
  focusArea: string;
  matchReason: string;
  sourceUrl: string;
  sourceTitle: string;
  sources: SourceCitation[];
}

export async function runScoutSearch(params: {
  prompt: string;
  profile?: Partial<OutreachProfile>;
  model: AccessibleModelId;
  count: number;
  lang: AppLang;
  campaignId?: string;
  userKeys?: UserApiKeys;
}): Promise<{
  leads: OutreachLead[];
  citations: SourceCitation[];
  modelUsed: AccessibleModelId;
  keySource: KeySource;
  summary: string;
}> {
  const targetCount = Math.max(1, Math.min(8, Math.round(params.count || 4)));
  const requestedModel = normalizeModel(params.model, 'gemini-helium');
  const requestedProvider = getProviderForModel(requestedModel);
  const model: AccessibleModelId =
    requestedProvider === 'gemini' ? requestedModel : 'gemini-helium';
  const hasGeminiScoutKey = Boolean(
    params.userKeys?.geminiScout?.trim() ||
      params.userKeys?.gemini?.trim() ||
      process.env.GEMINI_SCOUT_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim()
  );
  if (requestedProvider !== 'gemini' && !hasGeminiScoutKey) {
    const err = new Error(
      params.lang === 'ru'
        ? 'Для живого веб-поиска Scout AI добавьте свой Gemini API-ключ в разделе «Настройка ИИ». Модели OpenRouter, Groq и Custom работают для Writer AI и чата профиля.'
        : params.lang === 'uz'
          ? 'Scout AI jonli veb-qidiruvi uchun «AI sozlamalari» bo‘limida Gemini API kalitingizni qo‘shing. OpenRouter, Groq va Custom modellari Writer AI va profil chatida ishlaydi.'
          : 'Scout AI live web search requires your Gemini API key in AI Setup. OpenRouter, Groq, and Custom models work natively for Writer AI and Profile Chat.'
    );
    err.name = 'ConfigError';
    throw err;
  }
  const campaignId = (params.campaignId || '').slice(0, 64);

  const searchPrompt = [
    `USER OUTREACH REQUEST: ${params.prompt}`,
    `TARGET COUNT: Find up to ${targetCount} real, currently active people who are the strongest match.`,
    `SENDER PROFILE MEMORY:\n${formatProfileMemory(params.profile)}`,
    '',
    'Search the live web using Google Search to find real people (professors, researchers, lab leads, founders, engineers, or relevant decision-makers) matching this request.',
    'For EACH person, report:',
    '1. Full name',
    '2. Exact title/role and organization/university/lab',
    '3. Their real research focus, work, or recent projects',
    '4. Their publicly listed email address ONLY if it literally appears in search results. If no public email appears in the results, write "EMAIL: NONE FOUND". NEVER guess or fabricate an email pattern!',
    '5. The best source URL (faculty page, lab website, official bio, or contact page).',
    '6. Why they fit the sender profile.',
  ].join('\n');

  const step1 = await callInteractionWithFallback('scout', model, params.lang, (targetModel) => ({
    model: targetModel,
    system_instruction: [
      'You are Scout AI inside CommitGuard, a precision outreach research agent.',
      'You ONLY report real people verified by live Google Search results.',
      'CRITICAL INTEGRITY RULE: Never invent, guess, or synthesize email addresses (do NOT extrapolate first.last@university.edu unless that exact string appears on a public webpage in search results).',
      'Return clear, factual notes with exact URLs and exact public emails where found.',
    ].join('\n'),
    input: searchPrompt,
    tools: [{ type: 'google_search' }],
    generation_config: {
      thinking_level: thinkingLevelFor(targetModel, 'balanced'),
    },
    store: false,
  }), { userKeys: params.userKeys });

  const groundedText = extractOutputText(step1.interaction);
  const allCitations = extractCitationsFromInteraction(step1.interaction);

  if (!groundedText) {
    throw new Error(
      params.lang === 'ru'
        ? 'Scout AI не получил данных из поиска. Уточните запрос и попробуйте снова.'
        : params.lang === 'uz'
          ? 'Scout AI qidiruvdan natija olmadi. So‘rovni aniqlashtirib qayta urinib ko‘ring.'
          : 'Scout AI did not return search findings. Try narrowing your prompt.'
    );
  }

  const schema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      contacts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            role: { type: 'string' },
            organization: { type: 'string' },
            email: { type: 'string' },
            focusArea: { type: 'string' },
            matchReason: { type: 'string' },
            sourceUrl: { type: 'string' },
            sourceTitle: { type: 'string' },
          },
          required: ['name', 'role', 'organization', 'email', 'focusArea', 'matchReason', 'sourceUrl', 'sourceTitle'],
        },
      },
    },
    required: ['summary', 'contacts'],
  };

  const citationListText =
    allCitations.length > 0
      ? allCitations.map((c, idx) => `[${idx + 1}] ${c.title} — ${c.url}`).join('\n')
      : '(No inline citations extracted)';

  const step2 = await callInteractionWithFallback('scout', step1.modelUsed, params.lang, (targetModel) => ({
    model: targetModel,
    system_instruction: [
      'Convert the grounded search notes into strict JSON matching the schema.',
      'Only include people explicitly mentioned in the search notes.',
      'If an email was marked NONE FOUND or is missing, set "email" to "". NEVER invent or extrapolate an email address.',
      'Only use http:// or https:// URLs from the notes or citations list; otherwise set "sourceUrl" to "".',
      formatLanguageDirective(params.lang),
    ].join('\n'),
    input: [
      `TARGET COUNT: max ${targetCount} contacts`,
      '',
      'GROUNDED SEARCH NOTES:',
      groundedText,
      '',
      'AVAILABLE SOURCE CITATIONS:',
      citationListText,
    ].join('\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  }), { userKeys: params.userKeys });

  const structured = parseJsonSafely<{ summary?: string; contacts?: Array<Record<string, unknown>> }>(
    extractOutputText(step2.interaction)
  );
  const groundedLower = groundedText.toLowerCase();
  const nowIso = new Date().toISOString();

  const rawContacts = Array.isArray(structured.contacts) ? structured.contacts.slice(0, targetCount) : [];
  const leads: OutreachLead[] = [];

  rawContacts.forEach((item, idx) => {
    const name = String(item.name || '').trim().slice(0, 140);
    if (!name) return;

    const candidateEmail = String(item.email || '').trim().slice(0, 200);
    const hasValidSyntax = EMAIL_REGEX.test(candidateEmail);
    const literallyInSearch =
      hasValidSyntax && groundedLower.includes(candidateEmail.toLowerCase());
    const safeEmail = literallyInSearch ? candidateEmail : '';

    const primarySourceUrl = safeHttpUrl(item.sourceUrl) || allCitations[idx]?.url || allCitations[0]?.url || '';
    const primarySourceTitle = (String(item.sourceTitle || '').trim() || allCitations[idx]?.title || primarySourceUrl).slice(0, 200);

    const leadSources: SourceCitation[] = [];
    if (primarySourceUrl) {
      leadSources.push({ title: primarySourceTitle || primarySourceUrl, url: primarySourceUrl });
    }
    for (const c of allCitations) {
      if (leadSources.length >= 6) break;
      if (c.url === primarySourceUrl) continue;
      const org = String(item.organization || '').toLowerCase();
      const lastName = name.split(/\s+/).slice(-1)[0]?.toLowerCase() || '';
      if (
        (lastName.length >= 3 && (c.title.toLowerCase().includes(lastName) || c.url.toLowerCase().includes(lastName))) ||
        (org.length >= 4 && c.title.toLowerCase().includes(org.split(/\s+/)[0] || ''))
      ) {
        leadSources.push({ title: c.title.slice(0, 140), url: c.url });
      }
    }

    leads.push({
      leadId: makeLeadId(idx),
      campaignId,
      name,
      role: String(item.role || '').trim().slice(0, 160),
      organization: String(item.organization || '').trim().slice(0, 160),
      email: safeEmail,
      emailVerifiedFromSource: literallyInSearch,
      focusArea: String(item.focusArea || '').trim().slice(0, 400),
      matchReason: String(item.matchReason || '').trim().slice(0, 600),
      sourceUrl: primarySourceUrl,
      sourceTitle: primarySourceTitle,
      sources: leadSources,
      draftSubject: '',
      draftBody: '',
      status: 'discovered',
      slopPassed: true,
      slopHits: 0,
      wordCount: 0,
      notes: '',
      sentAt: '',
      gmailMessageId: '',
      gmailDraftId: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  });

  return {
    leads,
    citations: allCitations,
    modelUsed: step1.modelUsed,
    keySource: step1.keySource,
    summary: String(structured.summary || '').trim().slice(0, 500),
  };
}

export async function runWriterDraft(params: {
  lead: Pick<OutreachLead, 'name' | 'role' | 'organization' | 'email' | 'focusArea' | 'matchReason' | 'sourceUrl'>;
  campaignGoal: string;
  profile?: Partial<OutreachProfile>;
  model: AccessibleModelId;
  customInstruction?: string;
  includeSignature?: boolean;
  lang: AppLang;
  userKeys?: UserApiKeys;
}): Promise<{
  subject: string;
  body: string;
  slopPassed: boolean;
  slopHits: number;
  wordCount: number;
  modelUsed: AccessibleModelId;
}> {
  const model = normalizeModel(params.model, 'gemini-helium');

  const schema = {
    type: 'object',
    properties: {
      subject: { type: 'string' },
      body: { type: 'string' },
    },
    required: ['subject', 'body'],
  };

  const prompt = [
    `OUTREACH GOAL: ${params.campaignGoal}`,
    params.customInstruction?.trim() ? `EXTRA USER INSTRUCTION: ${params.customInstruction.trim()}` : '',
    '',
    'RECIPIENT:',
    `- Name: ${params.lead.name}`,
    params.lead.role ? `- Role: ${params.lead.role}` : '',
    params.lead.organization ? `- Organization: ${params.lead.organization}` : '',
    params.lead.focusArea ? `- Focus / Work: ${params.lead.focusArea}` : '',
    params.lead.matchReason ? `- Why Reaching Out: ${params.lead.matchReason}` : '',
    params.lead.sourceUrl ? `- Reference Page: ${params.lead.sourceUrl}` : '',
    '',
    `SENDER PROFILE MEMORY (use only real facts listed here — NEVER invent credentials or publications):\n${formatProfileMemory(params.profile)}`,
    '',
    'Write a genuinely human, respectful, specific cold email:',
    '- Subject: 3 to 7 concrete words, NO "Re:", NO clickbait, NO brackets, NO semicolons, NO colons, NO em-dashes.',
    '- Body: 65 to 130 words total. Plain text paragraphs separated by one blank line.',
    '- Open directly with a concrete reference to their real work or focus area (never "I hope this email finds you well", "My name is X and I am reaching out", or "I am thrilled to").',
    '- Mention 1 to 2 real details from Sender Profile Memory that actually connect to their work.',
    '- End with one low-friction ask (a quick 15 minute chat, feedback, or pointing to the right person).',
    '- Natural punctuation limit: avoid semicolons (;) completely, keep colons (:) to 0 or at most 1, and avoid em-dashes (—), en-dashes (–), or spaced hyphens ( - ). Prefer short plain sentences using periods and commas.',
    '- Natural preposition limit: cut stacked prepositions sharply. Replace wordy chains like "a student in the department of computer science at the university with a focus on" with tight active phrasing like "a CS junior focused on". Aim for direct verbs and lean clauses.',
    '- Do NOT include a closing signature block if the app will append it automatically.',
    '- Zero AI slop, zero buzzwords (delve, tapestry, leverage, cutting-edge, game-changer, synergy, seamless, robust, foster).',
  ]
    .filter(Boolean)
    .join('\n');

  const systemInstruction = [
    'You are Writer AI inside CommitGuard, a senior human-sounding cold outreach editor.',
    'Never fabricate facts, grades, publications, or links that are not in the sender profile memory.',
    'Never add "Re:" to the subject line.',
    'Write the way a sharp, real person types an email from their laptop. Keep sentences short, plain, and direct.',
    'Strict style guardrails: avoid semicolons (;), drastically limit colons (:) and dashes (— / – / spaced -), and cut stacked prepositions (of/in/for/with/about/through/on/at, or Russian/Uzbek equivalents) so clauses stay tight and active.',
    'Keep writing concise, warm, direct, and under 135 words.',
    formatLanguageDirective(params.lang),
  ].join('\n');

  const provider = getProviderForModel(model);
  let rawTextOutput = '';
  let modelUsed: AccessibleModelId = model;

  if (provider === 'gemini') {
    const res = await callInteractionWithFallback('writer', model, params.lang, (targetModel) => ({
      model: targetModel,
      system_instruction: systemInstruction,
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: {
        thinking_level: thinkingLevelFor(targetModel, 'balanced'),
      },
      store: false,
    }), { userKeys: params.userKeys });
    rawTextOutput = extractOutputText(res.interaction);
    modelUsed = res.modelUsed;
  } else {
    const res = await callOpenAiCompatJson({
      provider,
      modelId: model,
      systemInstruction: `${systemInstruction}\nReturn ONLY valid JSON with exact keys {"subject": string, "body": string}. No markdown fences.`,
      userPrompt: prompt,
      timeoutMs: 28000,
      lang: params.lang,
      userCredentials: toCompatUserCreds(params.userKeys),
    });
    rawTextOutput = res.text;
    modelUsed = res.modelUsed;
  }

  const parsed = parseJsonSafely<{ subject?: string; body?: string }>(rawTextOutput);
  const rawSubject = String(parsed.subject || '')
    .replace(/^re:\s*/i, '')
    .replace(/[;—–]/g, ' ')
    .replace(/\s+-\s+/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 240);

  const rawBody = String(parsed.body || '').trim();
  const slopResult = runDeterministicSlopGate(rawBody);
  let finalBody = slopResult.cleanedText.trim();

  const signature = params.profile?.signature?.trim() || '';
  if (params.includeSignature && signature && !finalBody.includes(signature)) {
    finalBody = `${finalBody}\n\n${signature}`;
  }

  finalBody = finalBody.slice(0, 5000);
  const hitsCount =
    slopResult.metrics.tier1Hits.length +
    slopResult.metrics.tier2Hits.length +
    slopResult.metrics.fillerHits.length +
    slopResult.metrics.openerHits.length +
    slopResult.metrics.negativeParallelismHits.length;

  return {
    subject: rawSubject || `Regarding ${params.lead.focusArea || params.lead.organization || 'collaboration'}`.slice(0, 240),
    body: finalBody,
    slopPassed: slopResult.metrics.passed,
    slopHits: hitsCount,
    wordCount: finalBody.split(/\s+/).filter(Boolean).length,
    modelUsed,
  };
}

export async function runProfileChatUpdate(params: {
  message: string;
  currentProfile: Partial<OutreachProfile>;
  model: AccessibleModelId;
  lang: AppLang;
  userKeys?: UserApiKeys;
}): Promise<ProfileUpdateProposal & { modelUsed: AccessibleModelId }> {
  const model = normalizeModel(params.model, 'gemini-helium');

  const schema = {
    type: 'object',
    properties: {
      assistantMessage: { type: 'string' },
      changesSummary: {
        type: 'array',
        items: { type: 'string' },
      },
      updatedFields: {
        type: 'object',
        properties: {
          fullName: { type: 'string' },
          headline: { type: 'string' },
          bio: { type: 'string' },
          education: { type: 'string' },
          skills: { type: 'string' },
          achievements: { type: 'string' },
          goals: { type: 'string' },
          links: { type: 'string' },
          tonePreference: { type: 'string' },
          signature: { type: 'string' },
        },
      },
    },
    required: ['assistantMessage', 'changesSummary', 'updatedFields'],
  };

  const existingProfileJson = JSON.stringify(
    ALLOWED_PROFILE_FIELDS.reduce<Record<string, string>>((acc, key) => {
      acc[key] = typeof params.currentProfile[key] === 'string' ? (params.currentProfile[key] as string) : '';
      return acc;
    }, {}),
    null,
    2
  );

  const systemInstruction = [
    'You are the Profile Memory assistant inside CommitGuard.',
    'Your job is to update ONLY the profile fields relevant to what the user just asked to add, update, or remove.',
    'Merge new facts cleanly with existing field values unless the user explicitly asks to replace or clear them.',
    'Do NOT include unchanged fields in updatedFields.',
    'NEVER invent facts, GPAs, awards, projects, URLs, or credentials the user did not state.',
    'Keep changesSummary concise (1 short bullet per changed field).',
    formatLanguageDirective(params.lang),
  ].join('\n');

  const userPrompt = [
    'CURRENT PROFILE JSON:',
    existingProfileJson,
    '',
    `USER INSTRUCTION: ${params.message.trim()}`,
  ].join('\n');

  const provider = getProviderForModel(model);
  let rawTextOutput = '';
  let modelUsed: AccessibleModelId = model;

  if (provider === 'gemini') {
    const res = await callInteractionWithFallback(
      'writer',
      model,
      params.lang,
      (targetModel) => ({
        model: targetModel,
        system_instruction: systemInstruction,
        input: userPrompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        generation_config: {
          thinking_level: thinkingLevelFor(targetModel, 'minimal'),
        },
        store: false,
      }),
      { timeoutMs: 20000, fallbackTimeoutMs: 18000, userKeys: params.userKeys }
    );
    rawTextOutput = extractOutputText(res.interaction);
    modelUsed = res.modelUsed;
  } else {
    const res = await callOpenAiCompatJson({
      provider,
      modelId: model,
      systemInstruction: `${systemInstruction}\nReturn ONLY valid JSON with exact keys {"assistantMessage": string, "changesSummary": string[], "updatedFields": { optional keys: fullName, headline, bio, education, skills, achievements, goals, links, tonePreference, signature }}. No markdown fences.`,
      userPrompt,
      timeoutMs: 25000,
      lang: params.lang,
      userCredentials: toCompatUserCreds(params.userKeys),
    });
    rawTextOutput = res.text;
    modelUsed = res.modelUsed;
  }

  const raw = parseJsonSafely<{
    assistantMessage?: string;
    changesSummary?: unknown[];
    updatedFields?: Record<string, unknown>;
  }>(rawTextOutput);

  const cleanedUpdates: Partial<Record<ProfileEditableField, string>> = {};
  if (raw.updatedFields && typeof raw.updatedFields === 'object') {
    for (const key of ALLOWED_PROFILE_FIELDS) {
      const value = raw.updatedFields[key];
      if (typeof value !== 'string') continue;
      const trimmed = value.trim().slice(0, PROFILE_MAX_LENGTHS[key]);
      const currentVal = (params.currentProfile[key] || '').trim();
      if (trimmed !== currentVal && (trimmed.length > 0 || params.message.toLowerCase().includes('clear') || params.message.toLowerCase().includes('remove') || params.message.toLowerCase().includes('delete'))) {
        cleanedUpdates[key] = trimmed;
      }
    }
  }

  const changesSummary = Array.isArray(raw.changesSummary)
    ? raw.changesSummary
        .map((item) => String(item || '').trim())
        .filter(Boolean)
        .slice(0, 10)
    : [];

  return {
    assistantMessage:
      String(raw.assistantMessage || '').trim() ||
      (params.lang === 'ru'
        ? 'Я подготовил обновления для вашего профиля.'
        : params.lang === 'uz'
          ? 'Profilingiz uchun yangilanishlar tayyorlandi.'
          : 'I prepared the proposed updates for your profile.'),
    changesSummary,
    updatedFields: cleanedUpdates,
    modelUsed,
  };
}

const MAX_PDF_BYTES = 8 * 1024 * 1024;

export async function runProfilePdfImport(params: {
  pdfBase64: string;
  fileName?: string;
  currentProfile: Partial<OutreachProfile>;
  mode?: 'merge' | 'replace';
  model: AccessibleModelId;
  lang: AppLang;
  userKeys?: UserApiKeys;
}): Promise<ProfileUpdateProposal & { modelUsed: AccessibleModelId }> {
  const cleanBase64 = params.pdfBase64
    .replace(/^data:application\/pdf;base64,/i, '')
    .replace(/\s+/g, '');

  if (!cleanBase64) {
    const err = new Error(
      params.lang === 'ru'
        ? 'PDF-файл пуст.'
        : params.lang === 'uz'
          ? 'PDF fayl bo‘sh.'
          : 'PDF file is empty.'
    );
    err.name = 'BadRequestError';
    throw err;
  }

  const pdfBuffer = Buffer.from(cleanBase64, 'base64');
  if (pdfBuffer.length === 0) {
    const err = new Error(
      params.lang === 'ru'
        ? 'Не удалось прочитать PDF-файл.'
        : params.lang === 'uz'
          ? 'PDF faylni o‘qib bo‘lmadi.'
          : 'Could not decode PDF file.'
    );
    err.name = 'BadRequestError';
    throw err;
  }

  if (pdfBuffer.length > MAX_PDF_BYTES) {
    const err = new Error(
      params.lang === 'ru'
        ? 'PDF-файл слишком большой. Максимальный размер — 8 МБ.'
        : params.lang === 'uz'
          ? 'PDF fayl juda katta. Maksimal hajm — 8 MB.'
          : 'PDF file is too large. Maximum size is 8 MB.'
    );
    err.name = 'BadRequestError';
    throw err;
  }

  // Verify actual PDF magic header bytes (%PDF-)
  const header = pdfBuffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    const err = new Error(
      params.lang === 'ru'
        ? 'Загруженный файл не является корректным PDF-документом.'
        : params.lang === 'uz'
          ? 'Yuklangan fayl haqiqiy PDF hujjat emas.'
          : 'Uploaded file is not a valid PDF document.'
    );
    err.name = 'BadRequestError';
    throw err;
  }

  const requestedModel = normalizeModel(params.model, 'gemini-helium');
  const requestedProvider = getProviderForModel(requestedModel);
  const model: AccessibleModelId =
    requestedProvider === 'gemini' ? requestedModel : 'gemini-helium';
  if (
    requestedProvider !== 'gemini' &&
    !params.userKeys?.gemini?.trim() &&
    !process.env.GEMINI_API_KEY?.trim()
  ) {
    const err = new Error(
      params.lang === 'ru'
        ? 'Чтение PDF-резюме требует Gemini API-ключ в разделе «Настройка ИИ». Обычный чат профиля работает с OpenRouter, Groq и Custom.'
        : params.lang === 'uz'
          ? 'PDF rezyume o‘qish uchun «AI sozlamalari» bo‘limida Gemini API kaliti kerak. Oddiy profil chati OpenRouter, Groq va Custom bilan ishlaydi.'
          : 'PDF resume scanning requires your Gemini API key in AI Setup. Profile chat works with OpenRouter, Groq, and Custom models.'
    );
    err.name = 'ConfigError';
    throw err;
  }
  const importMode = params.mode === 'replace' ? 'replace' : 'merge';
  const safeFileName = (params.fileName || 'document.pdf').replace(/[\r\n<>]/g, '').slice(0, 120);

  const schema = {
    type: 'object',
    properties: {
      assistantMessage: { type: 'string' },
      changesSummary: {
        type: 'array',
        items: { type: 'string' },
      },
      updatedFields: {
        type: 'object',
        properties: {
          fullName: { type: 'string' },
          headline: { type: 'string' },
          bio: { type: 'string' },
          education: { type: 'string' },
          skills: { type: 'string' },
          achievements: { type: 'string' },
          goals: { type: 'string' },
          links: { type: 'string' },
          tonePreference: { type: 'string' },
          signature: { type: 'string' },
        },
      },
    },
    required: ['assistantMessage', 'changesSummary', 'updatedFields'],
  };

  const existingProfileJson = JSON.stringify(
    ALLOWED_PROFILE_FIELDS.reduce<Record<string, string>>((acc, key) => {
      acc[key] = typeof params.currentProfile[key] === 'string' ? (params.currentProfile[key] as string) : '';
      return acc;
    }, {}),
    null,
    2
  );

  const promptText = [
    `Uploaded PDF file: ${safeFileName}`,
    `Mode: ${importMode === 'replace' ? 'Build a fresh profile from this PDF.' : 'Merge facts from this PDF into the existing profile without losing relevant existing details.'}`,
    '',
    'CURRENT PROFILE JSON:',
    existingProfileJson,
    '',
    'Read the attached PDF (resume, CV, academic record, bio, or portfolio) and extract an accurate, concise Outreach Profile.',
    'Rules:',
    '- Extract ONLY real facts clearly visible in the PDF (never invent GPA, degrees, awards, companies, URLs, or emails).',
    '- Write in a natural human voice suitable for cold outreach context.',
    '- Respect concise lengths (headline < 180 chars, education < 480 chars, skills comma-separated < 900 chars, achievements < 1800 chars, bio < 3000 chars).',
    '- Suggest a clean, short plain-text email signature (name, role or school, and key contact/link from the PDF) if missing or in replace mode.',
    '- Only include fields inside updatedFields that were extracted or meaningfully updated.',
    '- Summarize what you found in changesSummary (1 short bullet per field).',
  ].join('\n');

  const { interaction, modelUsed } = await callInteractionWithFallback(
    'writer',
    model,
    params.lang,
    (targetModel) => ({
      model: targetModel,
      system_instruction: [
        'You are the Profile Memory builder inside CommitGuard.',
        'You turn uploaded PDF resumes/CVs/portfolios into accurate, structured outreach profiles.',
        'Never fabricate any credential, date, metric, URL, or email absent from the PDF.',
        formatLanguageDirective(params.lang),
      ].join('\n'),
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: cleanBase64,
        },
        {
          type: 'text',
          text: promptText,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: {
        thinking_level: thinkingLevelFor(targetModel, 'fast'),
      },
      store: false,
    }),
    { timeoutMs: 35000, fallbackTimeoutMs: 28000, userKeys: params.userKeys }
  );

  const raw = parseJsonSafely<{
    assistantMessage?: string;
    changesSummary?: unknown[];
    updatedFields?: Record<string, unknown>;
  }>(extractOutputText(interaction));

  const cleanedUpdates: Partial<Record<ProfileEditableField, string>> = {};
  if (raw.updatedFields && typeof raw.updatedFields === 'object') {
    for (const key of ALLOWED_PROFILE_FIELDS) {
      const value = raw.updatedFields[key];
      if (typeof value !== 'string') continue;
      const trimmed = value.trim().slice(0, PROFILE_MAX_LENGTHS[key]);
      const currentVal = (params.currentProfile[key] || '').trim();
      if (trimmed.length > 0 && trimmed !== currentVal) {
        cleanedUpdates[key] = trimmed;
      }
    }
  }

  const changesSummary = Array.isArray(raw.changesSummary)
    ? raw.changesSummary
        .map((item) => String(item || '').trim())
        .filter(Boolean)
        .slice(0, 10)
    : [];

  return {
    assistantMessage:
      String(raw.assistantMessage || '').trim() ||
      (params.lang === 'ru'
        ? `Я проанализировал ${safeFileName} и подготовил профиль.`
        : params.lang === 'uz'
          ? `${safeFileName} o‘qib chiqildi va profil tayyorlandi.`
          : `I read ${safeFileName} and drafted your profile updates.`),
    changesSummary,
    updatedFields: cleanedUpdates,
    modelUsed,
  };
}

