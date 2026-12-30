import type { AccessibleModelId, AiProviderId, AppLang } from '../shared/types.ts';

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower === 'metadata.google.internal' ||
    lower === '::1' ||
    lower.endsWith('.internal') ||
    lower.endsWith('.local')
  ) {
    return true;
  }

  // Block private/loopback/link-local IPv6 prefixes
  if (
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower === '::'
  ) {
    return true;
  }

  // Block private/loopback/link-local IPv4 ranges
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

export function resolveSafeCustomBaseUrl(rawUrl?: string): string | null {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  if (isBlockedHostname(parsed.hostname)) {
    return null;
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (cleanPath.endsWith('/chat/completions')) {
    return `${parsed.origin}${cleanPath}`;
  }
  if (cleanPath.endsWith('/v1') || cleanPath.endsWith('/openai/v1')) {
    return `${parsed.origin}${cleanPath}/chat/completions`;
  }
  return `${parsed.origin}${cleanPath}/v1/chat/completions`;
}

export function getOpenAiCompatEnvStatus() {
  const openrouterKeyConfigured = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const groqKeyConfigured = Boolean(process.env.GROQ_API_KEY?.trim());
  const customEndpoint = resolveSafeCustomBaseUrl(process.env.CUSTOM_AI_BASE_URL);
  const customApiKeyConfigured = Boolean(process.env.CUSTOM_AI_API_KEY?.trim());
  const customModelLabel = (process.env.CUSTOM_AI_MODEL?.trim() || '').slice(0, 120);
  const customConfigured = Boolean(customEndpoint && customApiKeyConfigured);

  return {
    openrouterKeyConfigured,
    groqKeyConfigured,
    customConfigured,
    customModelLabel,
  };
}

function makeConfigError(message: string): Error {
  const err = new Error(message);
  err.name = 'ConfigError';
  return err;
}

function localizedMissingKey(provider: Exclude<AiProviderId, 'gemini'>, lang: AppLang): string {
  const secretHint =
    provider === 'openrouter'
      ? 'OPENROUTER_API_KEY'
      : provider === 'groq'
        ? 'GROQ_API_KEY'
        : 'CUSTOM_AI_BASE_URL + CUSTOM_AI_API_KEY';

  if (lang === 'ru') {
    return `Секрет ${secretHint} не настроен. Добавьте его в Settings > Secrets и повторите попытку.`;
  }
  if (lang === 'uz') {
    return `${secretHint} sozlanmagan. Uni Settings > Secrets bo‘limiga qo‘shib, qayta urinib ko‘ring.`;
  }
  return `${secretHint} is not configured. Add it in Settings > Secrets and try again.`;
}

function localizedTimeout(lang: AppLang, seconds: number, label: string): string {
  if (lang === 'ru') {
    return `Модель ${label} не ответила за ${seconds} сек. Попробуйте еще раз или выберите другую модель.`;
  }
  if (lang === 'uz') {
    return `${label} modeli ${seconds} soniya ichida javob bermadi. Qayta urinib ko‘ring yoki boshqa model tanlang.`;
  }
  return `${label} did not respond within ${seconds}s. Please try again or pick another model.`;
}

function resolveProviderTarget(
  provider: Exclude<AiProviderId, 'gemini'>,
  modelId: AccessibleModelId,
  lang: AppLang
): { endpoint: string; apiKey: string; remoteModel: string; extraHeaders: Record<string, string> } {
  if (provider === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim() || '';
    if (!apiKey) throw makeConfigError(localizedMissingKey('openrouter', lang));
    const extraHeaders: Record<string, string> = {
      'X-Title': 'CommitGuard',
    };
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        const parsed = new URL(appUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          extraHeaders['HTTP-Referer'] = parsed.origin;
        }
      } catch {
        // Ignore invalid APP_URL
      }
    }
    return {
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey,
      remoteModel: modelId,
      extraHeaders,
    };
  }

  if (provider === 'groq') {
    const apiKey = process.env.GROQ_API_KEY?.trim() || '';
    if (!apiKey) throw makeConfigError(localizedMissingKey('groq', lang));
    return {
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey,
      remoteModel: modelId,
      extraHeaders: {},
    };
  }

  const endpoint = resolveSafeCustomBaseUrl(process.env.CUSTOM_AI_BASE_URL);
  const apiKey = process.env.CUSTOM_AI_API_KEY?.trim() || '';
  if (!endpoint || !apiKey) {
    throw makeConfigError(localizedMissingKey('custom', lang));
  }
  const remoteModel = process.env.CUSTOM_AI_MODEL?.trim() || 'default';
  return {
    endpoint,
    apiKey,
    remoteModel,
    extraHeaders: {},
  };
}

function extractMessageText(payload: unknown): string {
  const choices = (
    payload as {
      choices?: Array<{
        message?: { content?: string | Array<{ type?: string; text?: string }> };
      }>;
    }
  )?.choices;
  const content = choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (part?.type === 'text' && typeof part.text === 'string' ? part.text : ''))
      .join('\n')
      .trim();
  }
  return '';
}

async function postChatCompletion(params: {
  endpoint: string;
  apiKey: string;
  remoteModel: string;
  systemInstruction: string;
  userPrompt: string;
  extraHeaders: Record<string, string>;
  useJsonFormat: boolean;
  timeoutMs: number;
  lang: AppLang;
  providerLabel: string;
}): Promise<{ ok: boolean; status: number; text: string; rawError: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const body: Record<string, unknown> = {
      model: params.remoteModel,
      messages: [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: params.userPrompt },
      ],
      temperature: 0.4,
    };
    if (params.useJsonFormat) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(params.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
        'User-Agent': 'aistudio-build',
        ...params.extraHeaders,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      let errMsg = `Provider returned HTTP ${res.status}`;
      try {
        const parsed = JSON.parse(rawText) as { error?: { message?: string } | string };
        if (typeof parsed.error === 'string' && parsed.error.trim()) {
          errMsg = parsed.error.trim().slice(0, 260);
        } else if (parsed.error && typeof parsed.error === 'object' && parsed.error.message) {
          errMsg = String(parsed.error.message).trim().slice(0, 260);
        }
      } catch {
        // Keep generic HTTP error text
      }
      return { ok: false, status: res.status, text: '', rawError: errMsg };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        status: 502,
        text: '',
        rawError: `${params.providerLabel} returned invalid JSON.`,
      };
    }

    return {
      ok: true,
      status: res.status,
      text: extractMessageText(parsed),
      rawError: '',
    };
  } catch (err) {
    if (controller.signal.aborted) {
      const timeoutErr = new Error(
        localizedTimeout(params.lang, Math.round(params.timeoutMs / 1000), params.providerLabel)
      );
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function callOpenAiCompatJson(params: {
  provider: Exclude<AiProviderId, 'gemini'>;
  modelId: AccessibleModelId;
  systemInstruction: string;
  userPrompt: string;
  timeoutMs?: number;
  lang: AppLang;
}): Promise<{ text: string; modelUsed: AccessibleModelId }> {
  const target = resolveProviderTarget(params.provider, params.modelId, params.lang);
  const timeoutMs = params.timeoutMs ?? 25000;
  const providerLabel =
    params.provider === 'openrouter'
      ? 'OpenRouter'
      : params.provider === 'groq'
        ? 'Groq'
        : 'Custom AI';

  const first = await postChatCompletion({
    endpoint: target.endpoint,
    apiKey: target.apiKey,
    remoteModel: target.remoteModel,
    systemInstruction: params.systemInstruction,
    userPrompt: params.userPrompt,
    extraHeaders: target.extraHeaders,
    useJsonFormat: true,
    timeoutMs,
    lang: params.lang,
    providerLabel,
  });

  if (first.ok) {
    return { text: first.text, modelUsed: params.modelId };
  }

  // Some free open-weight models reject strict response_format=json_object. Retry once plainly.
  const lowerErr = first.rawError.toLowerCase();
  if (
    first.status === 400 &&
    (lowerErr.includes('response_format') || lowerErr.includes('json_object') || lowerErr.includes('json mode'))
  ) {
    const retry = await postChatCompletion({
      endpoint: target.endpoint,
      apiKey: target.apiKey,
      remoteModel: target.remoteModel,
      systemInstruction: params.systemInstruction,
      userPrompt: params.userPrompt,
      extraHeaders: target.extraHeaders,
      useJsonFormat: false,
      timeoutMs,
      lang: params.lang,
      providerLabel,
    });
    if (retry.ok) {
      return { text: retry.text, modelUsed: params.modelId };
    }
    throw new Error(`${providerLabel} error (${retry.status}): ${retry.rawError}`);
  }

  throw new Error(`${providerLabel} error (${first.status}): ${first.rawError}`);
}
