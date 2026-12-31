export type AiProviderId = 'gemini' | 'openrouter' | 'groq' | 'custom';

export type AccessibleModelId =
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite'
  | 'openrouter/free'
  | 'google/gemma-4-31b-it:free'
  | 'nvidia/nemotron-3-ultra-550b-a55b:free'
  | 'z-ai/glm-5.3:free'
  | 'openai/gpt-oss-120b'
  | 'openai/gpt-oss-20b'
  | 'llama-3.3-70b-versatile'
  | 'llama-3.1-8b-instant'
  | 'qwen/qwen3.8-27b'
  | 'custom-openai';

export interface AccessibleModelSpec {
  id: AccessibleModelId;
  provider: AiProviderId;
  label: string;
  tier: 'free' | 'custom';
  strength: string;
  supportsSearch: boolean;
  supportsPdf: boolean;
}

export const ACCESSIBLE_MODELS: AccessibleModelSpec[] = [
  {
    id: 'gemini-helium',
    provider: 'gemini',
    label: 'Gemini Helium',
    tier: 'free',
    strength: 'Fast, balanced web search, PDF reading, and natural cold outreach writing',
    supportsSearch: true,
    supportsPdf: true,
  },
  {
    id: 'gemini-4-hydrogen',
    provider: 'gemini',
    label: 'Gemini 4 Hydrogen',
    tier: 'free',
    strength: 'Stronger reasoning for nuanced profile matching and tailored emails',
    supportsSearch: true,
    supportsPdf: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    provider: 'gemini',
    label: 'Gemini 3.5 Flash Lite',
    tier: 'free',
    strength: 'Lightweight, high-headroom fallback for rapid drafts and edits',
    supportsSearch: true,
    supportsPdf: true,
  },
  {
    id: 'openrouter/free',
    provider: 'openrouter',
    label: 'OpenRouter Free (Auto)',
    tier: 'free',
    strength: 'Auto-picks an available free open-weight model on OpenRouter',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'google/gemma-4-31b-it:free',
    provider: 'openrouter',
    label: 'Gemma 4 31B (Free)',
    tier: 'free',
    strength: 'Open-weight Google Gemma 4 instruction model via OpenRouter',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    provider: 'openrouter',
    label: 'Nemotron 3 Ultra 550B (Free)',
    tier: 'free',
    strength: 'Large open-weight NVIDIA reasoning model via OpenRouter',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'z-ai/glm-5.3:free',
    provider: 'openrouter',
    label: 'GLM 5.3 (Free)',
    tier: 'free',
    strength: 'Open-weight multilingual model via OpenRouter',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'llama-3.3-70b-versatile',
    provider: 'groq',
    label: 'Llama 3.3 70B (Groq)',
    tier: 'free',
    strength: 'Fast, reliable non-reasoning writer on Groq free tier',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'llama-3.1-8b-instant',
    provider: 'groq',
    label: 'Llama 3.1 8B Instant (Groq)',
    tier: 'free',
    strength: 'Ultra-fast lightweight fallback model on Groq free tier',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'openai/gpt-oss-120b',
    provider: 'groq',
    label: 'GPT-OSS 120B (Groq)',
    tier: 'free',
    strength: 'Large open-weight model running fast on Groq free tier',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'openai/gpt-oss-20b',
    provider: 'groq',
    label: 'GPT-OSS 20B (Groq)',
    tier: 'free',
    strength: 'Ultra-fast lightweight open-weight model on Groq free tier',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'qwen/qwen3.8-27b',
    provider: 'groq',
    label: 'Qwen 3.8 27B (Groq)',
    tier: 'free',
    strength: 'Strong multilingual open-weight model (great for EN/RU/UZ) on Groq',
    supportsSearch: false,
    supportsPdf: false,
  },
  {
    id: 'custom-openai',
    provider: 'custom',
    label: 'Custom OpenAI-Compatible',
    tier: 'custom',
    strength: 'Uses CUSTOM_AI_BASE_URL, CUSTOM_AI_API_KEY, and CUSTOM_AI_MODEL from Secrets',
    supportsSearch: false,
    supportsPdf: false,
  },
];

export const VALID_MODEL_IDS = new Set<AccessibleModelId>(
  ACCESSIBLE_MODELS.map((m) => m.id)
);

export const MODEL_BY_ID = new Map<AccessibleModelId, AccessibleModelSpec>(
  ACCESSIBLE_MODELS.map((m) => [m.id, m])
);

export function getModelSpec(modelId: AccessibleModelId): AccessibleModelSpec {
  return MODEL_BY_ID.get(modelId) ?? ACCESSIBLE_MODELS[0];
}

export function getProviderForModel(modelId: AccessibleModelId): AiProviderId {
  return getModelSpec(modelId).provider;
}

export function normalizeModelId(
  raw: unknown,
  fallback: AccessibleModelId = 'gemini-helium'
): AccessibleModelId {
  if (typeof raw === 'string' && VALID_MODEL_IDS.has(raw as AccessibleModelId)) {
    return raw as AccessibleModelId;
  }
  return fallback;
}
