import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import type { UserApiKeys } from '../shared/types.ts';

interface FirebaseProjectConfig {
  projectId: string;
}

let cachedProjectId: string | null = null;
function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  const fromEnv = process.env.FIREBASE_PROJECT_ID?.trim() || process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) {
    cachedProjectId = fromEnv;
    return fromEnv;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseProjectConfig;
    if (parsed.projectId?.trim()) {
      cachedProjectId = parsed.projectId.trim();
      return cachedProjectId;
    }
  } catch {
    // Fallback below
  }
  return '';
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache.expiresAt > now && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  let res: globalThis.Response;
  try {
    res = await fetch(GOOGLE_CERTS_URL, {
      method: 'GET',
      headers: { 'User-Agent': 'aistudio-build' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    if (Object.keys(certCache.certs).length > 0) {
      return certCache.certs;
    }
    throw new Error('Could not fetch auth verification certificates.');
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSeconds = maxAgeMatch ? Math.max(60, Math.min(21600, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAt: now + maxAgeSeconds * 1000,
  };
  return certs;
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

export interface VerifiedFirebaseCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseCaller | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  if (!token || token.length > 8192) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    return null;
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) return null;

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = base64UrlDecode(signatureB64);
    const ok = verifier.verify(certPem, signature);
    if (!ok) return null;
  } catch {
    return null;
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: Boolean(payload.email_verified),
  };
}

export interface AuthenticatedRequest extends Request {
  caller?: VerifiedFirebaseCaller;
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Please sign in with Google to use AI features.',
    });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      error: 'Missing authentication token.',
    });
    return;
  }

  try {
    const caller = await verifyFirebaseIdToken(token);
    if (!caller) {
      res.status(401).json({
        error: 'Your sign-in session expired or is invalid. Please sign in again.',
      });
      return;
    }
    req.caller = caller;
    next();
  } catch {
    res.status(401).json({
      error: 'Could not verify your sign-in session.',
    });
  }
}

function cleanHeaderKey(value: unknown, maxLen = 400): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return undefined;
  // Block CR/LF/control chars
  if (/[\r\n\0]/.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Extracts per-request user-supplied API keys from private request headers.
 * Never logs or persists these values.
 */
export function extractUserApiKeys(req: Request): UserApiKeys {
  return {
    gemini: cleanHeaderKey(req.headers['x-byok-gemini']),
    geminiScout: cleanHeaderKey(req.headers['x-byok-gemini-scout']),
    openrouter: cleanHeaderKey(req.headers['x-byok-openrouter']),
    groq: cleanHeaderKey(req.headers['x-byok-groq']),
    customApiKey: cleanHeaderKey(req.headers['x-byok-custom-key']),
    customBaseUrl: cleanHeaderKey(req.headers['x-byok-custom-url'], 300),
    customModel: cleanHeaderKey(req.headers['x-byok-custom-model'], 120),
  };
}

/**
 * Scrubs any known secret strings from error messages before returning to client or logging.
 */
export function redactApiKeysFromText(text: string, keys: Array<string | undefined>): string {
  let cleaned = text;
  for (const key of keys) {
    if (key && key.length >= 8) {
      cleaned = cleaned.split(key).join('[REDACTED]');
    }
  }
  return cleaned;
}
