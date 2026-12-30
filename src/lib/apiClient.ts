import type { UserApiKeys } from '../shared/types.ts';
import { auth } from './firebase.ts';
import { getInMemoryUserKeys } from './keyVault.ts';

function buildByokHeaders(keys: UserApiKeys): Record<string, string> {
  const headers: Record<string, string> = {};
  if (keys.gemini) headers['X-BYOK-Gemini'] = keys.gemini;
  if (keys.geminiScout) headers['X-BYOK-Gemini-Scout'] = keys.geminiScout;
  if (keys.openrouter) headers['X-BYOK-OpenRouter'] = keys.openrouter;
  if (keys.groq) headers['X-BYOK-Groq'] = keys.groq;
  if (keys.customApiKey) headers['X-BYOK-Custom-Key'] = keys.customApiKey;
  if (keys.customBaseUrl) headers['X-BYOK-Custom-Url'] = keys.customBaseUrl;
  if (keys.customModel) headers['X-BYOK-Custom-Model'] = keys.customModel;
  return headers;
}

/**
 * Sends an authenticated API request carrying the signed-in user's Firebase ID token
 * and any unlocked/session BYOK API keys purely in memory.
 */
export async function authedAiFetch(
  input: string,
  init: RequestInit = {},
  overrideKeys?: UserApiKeys
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const user = auth.currentUser;
  if (user) {
    const idToken = await user.getIdToken();
    headers.set('Authorization', `Bearer ${idToken}`);
  }

  const activeKeys = overrideKeys ?? getInMemoryUserKeys();
  const byok = buildByokHeaders(activeKeys);
  for (const [k, v] of Object.entries(byok)) {
    headers.set(k, v);
  }

  return fetch(input, {
    ...init,
    headers,
    cache: 'no-store',
  });
}
