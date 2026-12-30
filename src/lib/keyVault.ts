import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type {
  ApiKeySlotId,
  EncryptedApiKeyPayload,
  SavedApiKeyVaultRecord,
  UserApiKeys,
} from '../shared/types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

export const VAULT_PBKDF2_ITERATIONS = 310000;
const VAULT_VERSION = 1 as const;

export const API_KEY_SLOTS: ApiKeySlotId[] = [
  'gemini',
  'gemini_scout',
  'openrouter',
  'groq',
  'custom',
];

// Strictly in-memory store for the active tab session (never localStorage or sessionStorage).
let inMemoryKeys: UserApiKeys = {};

export function getInMemoryUserKeys(): UserApiKeys {
  return { ...inMemoryKeys };
}

export function setInMemoryUserKeys(next: UserApiKeys): void {
  inMemoryKeys = { ...next };
}

export function patchInMemorySlot(
  slot: ApiKeySlotId,
  payload: EncryptedApiKeyPayload | null
): UserApiKeys {
  const next: UserApiKeys = { ...inMemoryKeys };
  if (slot === 'gemini') {
    if (payload?.apiKey) next.gemini = payload.apiKey;
    else delete next.gemini;
  } else if (slot === 'gemini_scout') {
    if (payload?.apiKey) next.geminiScout = payload.apiKey;
    else delete next.geminiScout;
  } else if (slot === 'openrouter') {
    if (payload?.apiKey) next.openrouter = payload.apiKey;
    else delete next.openrouter;
  } else if (slot === 'groq') {
    if (payload?.apiKey) next.groq = payload.apiKey;
    else delete next.groq;
  } else if (slot === 'custom') {
    if (payload?.apiKey && payload?.baseUrl) {
      next.customApiKey = payload.apiKey;
      next.customBaseUrl = payload.baseUrl;
      if (payload.model) next.customModel = payload.model;
      else delete next.customModel;
    } else {
      delete next.customApiKey;
      delete next.customBaseUrl;
      delete next.customModel;
    }
  }
  inMemoryKeys = next;
  return { ...inMemoryKeys };
}

export function clearInMemoryUserKeys(): void {
  inMemoryKeys = {};
}

export function getSlotPayloadFromMemory(
  keys: UserApiKeys,
  slot: ApiKeySlotId
): EncryptedApiKeyPayload | null {
  if (slot === 'gemini' && keys.gemini) return { apiKey: keys.gemini };
  if (slot === 'gemini_scout' && keys.geminiScout) return { apiKey: keys.geminiScout };
  if (slot === 'openrouter' && keys.openrouter) return { apiKey: keys.openrouter };
  if (slot === 'groq' && keys.groq) return { apiKey: keys.groq };
  if (slot === 'custom' && keys.customApiKey && keys.customBaseUrl) {
    return {
      apiKey: keys.customApiKey,
      baseUrl: keys.customBaseUrl,
      model: keys.customModel,
    };
  }
  return null;
}

/**
 * Produces a strictly redacted display hint matching `^.{0,6}\*\*\*\*.{0,6}$`.
 * Guarantees a full secret can never leak into maskedKey.
 */
export function maskApiKey(rawKey: string): string {
  const clean = rawKey.trim();
  if (clean.length <= 8) return '****';
  const prefix = clean.slice(0, Math.min(4, Math.max(2, Math.floor(clean.length / 6))));
  const suffix = clean.slice(-4);
  return `${prefix}****${suffix}`.slice(0, 20);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptApiKeyPayload(params: {
  uid: string;
  slotId: ApiKeySlotId;
  passphrase: string;
  payload: EncryptedApiKeyPayload;
}): Promise<{
  ciphertext: string;
  iv: string;
  salt: string;
  iterations: number;
  maskedKey: string;
  metaLabel: string;
}> {
  const enc = new TextEncoder();
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(params.passphrase, salt, VAULT_PBKDF2_ITERATIONS);

  const aad = enc.encode(`${params.uid}:${params.slotId}`);
  const plaintext = enc.encode(JSON.stringify(params.payload));
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: aad as BufferSource,
    },
    aesKey,
    plaintext as BufferSource
  );

  const metaLabel =
    params.slotId === 'custom' && params.payload.model
      ? params.payload.model.trim().slice(0, 120)
      : '';

  return {
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    iv: bytesToBase64(iv),
    salt: bytesToBase64(salt),
    iterations: VAULT_PBKDF2_ITERATIONS,
    maskedKey: maskApiKey(params.payload.apiKey),
    metaLabel,
  };
}

export async function decryptApiKeyPayload(params: {
  uid: string;
  record: SavedApiKeyVaultRecord;
  passphrase: string;
}): Promise<EncryptedApiKeyPayload> {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const salt = base64ToBytes(params.record.salt);
  const iv = base64ToBytes(params.record.iv);
  const ciphertext = base64ToBytes(params.record.ciphertext);

  const aesKey = await deriveAesKey(params.passphrase, salt, params.record.iterations);
  const aad = enc.encode(`${params.uid}:${params.record.slotId}`);
  const decryptedBuffer = await window.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: aad as BufferSource,
    },
    aesKey,
    ciphertext as BufferSource
  );

  const parsed = JSON.parse(dec.decode(decryptedBuffer)) as Partial<EncryptedApiKeyPayload>;
  if (!parsed.apiKey || typeof parsed.apiKey !== 'string') {
    throw new Error('Decrypted record was invalid.');
  }
  return {
    apiKey: parsed.apiKey.trim(),
    baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim() : undefined,
    model: typeof parsed.model === 'string' ? parsed.model.trim() : undefined,
  };
}

function formatTs(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string' && ts.trim()) return ts;
  return new Date().toISOString();
}

export async function loadVaultRecords(uid: string): Promise<SavedApiKeyVaultRecord[]> {
  const path = `users/${uid}/apiKeys`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'apiKeys'), where('ownerId', '==', uid), limit(10))
    );
    const out: SavedApiKeyVaultRecord[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      const slotId = data.slotId as ApiKeySlotId;
      if (!API_KEY_SLOTS.includes(slotId)) continue;
      out.push({
        slotId,
        version: VAULT_VERSION,
        ciphertext: String(data.ciphertext || ''),
        iv: String(data.iv || ''),
        salt: String(data.salt || ''),
        iterations: Number(data.iterations || VAULT_PBKDF2_ITERATIONS),
        maskedKey: String(data.maskedKey || '****'),
        metaLabel: typeof data.metaLabel === 'string' ? data.metaLabel : '',
        createdAt: formatTs(data.createdAt),
        updatedAt: formatTs(data.updatedAt),
      });
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveEncryptedVaultKey(params: {
  uid: string;
  slotId: ApiKeySlotId;
  passphrase: string;
  payload: EncryptedApiKeyPayload;
}): Promise<SavedApiKeyVaultRecord> {
  const encrypted = await encryptApiKeyPayload(params);
  const ref = doc(db, 'users', params.uid, 'apiKeys', params.slotId);
  const path = `users/${params.uid}/apiKeys/${params.slotId}`;
  const nowIso = new Date().toISOString();

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        version: VAULT_VERSION,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        salt: encrypted.salt,
        iterations: encrypted.iterations,
        maskedKey: encrypted.maskedKey,
        metaLabel: encrypted.metaLabel,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        slotId: params.slotId,
        ownerId: params.uid,
        version: VAULT_VERSION,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        salt: encrypted.salt,
        iterations: encrypted.iterations,
        maskedKey: encrypted.maskedKey,
        metaLabel: encrypted.metaLabel,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return {
    slotId: params.slotId,
    version: VAULT_VERSION,
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    salt: encrypted.salt,
    iterations: encrypted.iterations,
    maskedKey: encrypted.maskedKey,
    metaLabel: encrypted.metaLabel,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function deleteVaultKey(uid: string, slotId: ApiKeySlotId): Promise<void> {
  const ref = doc(db, 'users', uid, 'apiKeys', slotId);
  const path = `users/${uid}/apiKeys/${slotId}`;
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
