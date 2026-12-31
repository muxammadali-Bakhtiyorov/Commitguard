import dns from 'node:dns/promises';
import net from 'node:net';
import type { AccessibleModelId, AiProviderId, AppLang } from '../shared/types.ts';

function isBlockedIpAddress(address: string): boolean {
  const lower = address.toLowerCase().trim();
  if (!lower) return true;
  if (lower.startsWith('::ffff:')) {
    return isBlockedIpAddress(lower.slice(7));
  }
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const [a, b] = lower.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ipType === 6) {
    return (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('ff')
    );
  }
  return true;
}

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

  if (net.isIP(lower) !== 0) {
    return isBlockedIpAddress(lower);
  }

  return false;
}

async function assertPublicDnsResolution(endpoint: string, lang: AppLang): Promise<void> {
  const parsed = new URL(endpoint);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) !== 0) {
    if (isBlockedIpAddress(host)) {
      throw makeConfigError(
        lang === 'ru'
          ? 'Внутренние и локальные IP-адреса запрещены.'
          : lang === 'uz'
            ? 'Ichki va lokal IP manzillar taqiqlangan.'
            : 'Private or loopback IP addresses are not allowed.'
      );
    }
    return;
  }
  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw makeConfigError(
      lang === 'ru'
        ? 'Не удалось разрешить адрес AI-сервера.'
        : lang === 'uz'
          ? 'AI server manzilini aniqlab bo‘lmadi.'
          : 'Could not resolve custom AI host.'
    );
  }
  if (!records.length || records.some((rec) => isBlockedIpAddress(rec.address))) {
    throw makeConfigError(
      lang === 'ru'
        ? 'Указанный хост ведет на приватный или локальный адрес.'
        : lang === 'uz'
          ? 'Ko‘rsatilgan manzil ichki yoki lokal IP ga ishora qiladi.'
          : 'Custom AI host resolves to a restricted private or loopback address.'
    );
  }
}

export function resolveSafeCustomBaseUrl(
  rawUrl?: string,
  options?: { requireHttps?: boolean }
): string | null {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const allowedProtocols = options?.requireHttps ? ['https:'] : ['https:', 'http:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return null;
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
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
  const providerName =
    provider === 'openrouter'
      ? 'OpenRouter'
      : provider === 'groq'
        ? 'Groq'
        : 'Custom OpenAI-compatible';

  if (lang === 'ru') {
    return `Ключ ${providerName} не добавлен. Укажите свой ключ в разделе «Настройка ИИ».`;
  }
  if (lang === 'uz') {
    return `${providerName} kaliti kiritilmagan. «AI sozlamalari» bo‘limida o‘z kalitingizni qo‘shing.`;
  }
  return `No ${providerName} API key found. Add your own key in AI Setup.`;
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

export interface OpenAiCompatUserCredentials {
  openrouterKey?: string;
  groqKey?: string;
  customApiKey?: string;
  customBaseUrl?: string;
  customModel?: string;
}

function resolveProviderTarget(
  provider: Exclude<AiProviderId, 'gemini'>,
  modelId: AccessibleModelId,
  lang: AppLang,
  userCreds?: OpenAiCompatUserCredentials,
  forceServerEnv?: boolean
): {
  endpoint: string;
  apiKey: string;
  remoteModel: string;
  extraHeaders: Record<string, string>;
  keySource: 'user' | 'server';
} {
  if (provider === 'openrouter') {
    const userKey = forceServerEnv ? '' : userCreds?.openrouterKey?.trim() || '';
    const apiKey = userKey || process.env.OPENROUTER_API_KEY?.trim() || '';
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
      keySource: userKey ? 'user' : 'server',
    };
  }

  if (provider === 'groq') {
    const userKey = forceServerEnv ? '' : userCreds?.groqKey?.trim() || '';
    const apiKey = userKey || process.env.GROQ_API_KEY?.trim() || '';
    if (!apiKey) throw makeConfigError(localizedMissingKey('groq', lang));
    return {
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey,
      remoteModel: modelId,
      extraHeaders: {},
      keySource: userKey ? 'user' : 'server',
    };
  }

  const userKey = forceServerEnv ? '' : userCreds?.customApiKey?.trim() || '';
  const userBaseUrl = forceServerEnv ? '' : userCreds?.customBaseUrl?.trim() || '';
  if (userKey || userBaseUrl) {
    if (!userKey || !userBaseUrl) {
      throw makeConfigError(
        lang === 'ru'
          ? 'Для своего сервера укажите и HTTPS URL, и API-ключ в разделе «Настройка ИИ».'
          : lang === 'uz'
            ? 'Maxsus server uchun «AI sozlamalari» bo‘limida HTTPS URL va API kalitni birga kiriting.'
            : 'For a custom endpoint, enter both the HTTPS Base URL and API key in AI Setup.'
      );
    }
    const userEndpoint = resolveSafeCustomBaseUrl(userBaseUrl, { requireHttps: true });
    if (!userEndpoint) {
      throw makeConfigError(
        lang === 'ru'
          ? 'Разрешены только публичные HTTPS-адреса (без localhost и внутренних IP).'
          : lang === 'uz'
            ? 'Faqat ochiq HTTPS manzillar ruxsat etiladi (localhost va ichki IP manzillarsiz).'
            : 'Only public HTTPS endpoints are allowed for custom keys (no localhost or private IPs).'
      );
    }
    return {
      endpoint: userEndpoint,
      apiKey: userKey,
      remoteModel: userCreds?.customModel?.trim() || 'default',
      extraHeaders: {},
      keySource: 'user',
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
    keySource: 'server',
  };
}

function redactKey(text: string, apiKey: string): string {
  if (!apiKey || apiKey.length < 8) return text;
  return text.split(apiKey).join('[REDACTED]');
}

function stripThinkTags(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/i, '')
    .trim();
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
  if (typeof content === 'string') return stripThinkTags(content);
  if (Array.isArray(content)) {
    return stripThinkTags(
      content
        .map((part) => (part?.type === 'text' && typeof part.text === 'string' ? part.text : ''))
        .join('\n')
    );
  }
  return '';
}

async function readLimitedResponseText(res: Response, maxBytes = 512_000): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return (await res.text()).slice(0, maxBytes);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  const merged = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, merged.byteLength - offset);
    if (take <= 0) break;
    merged.set(c.subarray(0, take), offset);
    offset += take;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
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
  maxTokens?: number;
  reasoningEffort?: 'low';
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
    if (params.maxTokens) {
      body.max_tokens = params.maxTokens;
    }
    if (params.reasoningEffort) {
      body.reasoning_effort = params.reasoningEffort;
    }

    const res = await fetch(params.endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
        'User-Agent': 'aistudio-build',
        ...params.extraHeaders,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const rawText = await readLimitedResponseText(res, 512_000);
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
      return {
        ok: false,
        status: res.status,
        text: '',
        rawError: redactKey(errMsg, params.apiKey),
      };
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
    const msg = err instanceof Error ? err.message : 'Request failed';
    throw new Error(redactKey(msg, params.apiKey));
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
  userCredentials?: OpenAiCompatUserCredentials;
  useJsonFormat?: boolean;
  maxTokens?: number;
  forceServerEnv?: boolean;
}): Promise<{ text: string; modelUsed: AccessibleModelId; keySource: 'user' | 'server' }> {
  const target = resolveProviderTarget(
    params.provider,
    params.modelId,
    params.lang,
    params.userCredentials,
    params.forceServerEnv
  );
  if (params.provider === 'custom') {
    await assertPublicDnsResolution(target.endpoint, params.lang);
  }
  const timeoutMs = params.timeoutMs ?? 25000;
  const providerLabel =
    params.provider === 'openrouter'
      ? 'OpenRouter'
      : params.provider === 'groq'
        ? 'Groq'
        : 'Custom AI';

  const useLowReasoning =
    params.provider === 'groq' &&
    (params.modelId === 'openai/gpt-oss-20b' || params.modelId === 'openai/gpt-oss-120b');

  const first = await postChatCompletion({
    endpoint: target.endpoint,
    apiKey: target.apiKey,
    remoteModel: target.remoteModel,
    systemInstruction: params.systemInstruction,
    userPrompt: params.userPrompt,
    extraHeaders: target.extraHeaders,
    useJsonFormat: params.useJsonFormat !== false,
    timeoutMs,
    lang: params.lang,
    providerLabel,
    maxTokens: params.maxTokens,
    reasoningEffort: useLowReasoning ? 'low' : undefined,
  });

  if (first.ok && first.text.trim()) {
    return { text: first.text, modelUsed: params.modelId, keySource: target.keySource };
  }

  // Some free/reasoning models return empty content when tight max_tokens or json_object conflicts. Retry once.
  if (first.ok && !first.text.trim()) {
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
      maxTokens: params.maxTokens ? Math.max(params.maxTokens * 2, 3072) : undefined,
      reasoningEffort: useLowReasoning ? 'low' : undefined,
    });
    if (retry.ok && retry.text.trim()) {
      return { text: retry.text, modelUsed: params.modelId, keySource: target.keySource };
    }
    const err = new Error(`${providerLabel} returned empty output (502).`) as Error & { status?: number };
    err.status = 502;
    throw err;
  }

  // Some free open-weight models reject strict response_format, reasoning_effort, or large max_tokens. Retry plainly.
  const lowerErr = first.rawError.toLowerCase();
  const isParamError =
    first.status === 400 &&
    (lowerErr.includes('response_format') ||
      lowerErr.includes('json_object') ||
      lowerErr.includes('json mode') ||
      lowerErr.includes('reasoning_effort') ||
      lowerErr.includes('max_tokens') ||
      lowerErr.includes('unsupported'));
  if (isParamError) {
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
      maxTokens: lowerErr.includes('max_tokens') ? undefined : params.maxTokens,
    });
    if (retry.ok && retry.text.trim()) {
      return { text: retry.text, modelUsed: params.modelId, keySource: target.keySource };
    }
    if (retry.ok && !retry.text.trim()) {
      const err = new Error(`${providerLabel} returned empty output (502).`) as Error & { status?: number };
      err.status = 502;
      throw err;
    }
    const err = new Error(`${providerLabel} error (${retry.status}): ${retry.rawError}`) as Error & { status?: number };
    err.status = retry.status;
    throw err;
  }

  const err = new Error(`${providerLabel} error (${first.status}): ${first.rawError}`) as Error & { status?: number };
  err.status = first.status;
  throw err;
}
