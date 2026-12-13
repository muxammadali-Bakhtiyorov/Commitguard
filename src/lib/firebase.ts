import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AppLang } from '../shared/types.ts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');
export const auth = getAuth(app);

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
] as const;

const basicProvider = new GoogleAuthProvider();
basicProvider.setCustomParameters({
  prompt: 'select_account',
});

// Used when user already consented to Gmail previously so Google does not re-ask consent
const gmailReturningProvider = new GoogleAuthProvider();
for (const scope of GMAIL_SCOPES) {
  gmailReturningProvider.addScope(scope);
}
gmailReturningProvider.setCustomParameters({
  prompt: 'select_account',
});

// Used only on first-time Gmail connection
const gmailFirstConsentProvider = new GoogleAuthProvider();
for (const scope of GMAIL_SCOPES) {
  gmailFirstConsentProvider.addScope(scope);
}
gmailFirstConsentProvider.setCustomParameters({
  prompt: 'consent select_account',
});

const SESSION_TOKEN_PREFIX = 'commitguard_gmail_token_';
const SESSION_TOKEN_TTL_MS = 50 * 60 * 1000;

let isSigningIn = false;
let cachedAccessToken: string | null = null;

function saveSessionToken(uid: string, token: string): void {
  cachedAccessToken = token;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      `${SESSION_TOKEN_PREFIX}${uid}`,
      JSON.stringify({ token, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage errors
  }
}

function loadSessionToken(uid: string): string | null {
  if (cachedAccessToken) return cachedAccessToken;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(`${SESSION_TOKEN_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; savedAt?: number };
    if (!parsed.token || !parsed.savedAt) return null;
    if (Date.now() - parsed.savedAt > SESSION_TOKEN_TTL_MS) {
      window.sessionStorage.removeItem(`${SESSION_TOKEN_PREFIX}${uid}`);
      return null;
    }
    cachedAccessToken = parsed.token;
    return parsed.token;
  } catch {
    return null;
  }
}

function clearSessionTokens(uid?: string): void {
  cachedAccessToken = null;
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      window.sessionStorage.removeItem(`${SESSION_TOKEN_PREFIX}${uid}`);
    } else {
      for (let i = window.sessionStorage.length - 1; i >= 0; i -= 1) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith(SESSION_TOKEN_PREFIX)) {
          window.sessionStorage.removeItem(key);
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((providerInfo) => ({
          providerId: providerInfo.providerId,
          email: providerInfo.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function initAuth(
  onAuthChange: (state: { user: User | null; accessToken: string | null }) => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (!isSigningIn) {
        const restoredToken = loadSessionToken(user.uid);
        onAuthChange({ user, accessToken: restoredToken });
      }
    } else {
      clearSessionTokens();
      onAuthChange({ user: null, accessToken: null });
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string | null }> {
  try {
    isSigningIn = true;
    const previouslyLinkedGmail =
      typeof window !== 'undefined' &&
      window.localStorage.getItem('commitguard_gmail_linked_last') === '1';

    const provider = previouslyLinkedGmail ? gmailReturningProvider : basicProvider;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);

    if (previouslyLinkedGmail && credential?.accessToken) {
      saveSessionToken(result.user.uid, credential.accessToken);
      return { user: result.user, accessToken: credential.accessToken };
    }

    const restored = loadSessionToken(result.user.uid);
    return { user: result.user, accessToken: restored };
  } finally {
    isSigningIn = false;
  }
}

export async function connectGmail(
  lang: AppLang = 'en',
  options?: { previouslyLinked?: boolean }
): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const previouslyLinked =
      options?.previouslyLinked ??
      (auth.currentUser?.uid
        ? typeof window !== 'undefined' &&
          window.localStorage.getItem(`commitguard_gmail_linked_${auth.currentUser.uid}`) === '1'
        : false);

    const provider = previouslyLinked ? gmailReturningProvider : gmailFirstConsentProvider;
    if (previouslyLinked && auth.currentUser?.email) {
      provider.setCustomParameters({
        login_hint: auth.currentUser.email,
      });
    }

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        lang === 'ru'
          ? 'Вход выполнен, но токен доступа к Gmail не был получен.'
          : lang === 'uz'
            ? 'Kirish bajarildi, lekin Gmail ruxsat tokeni olinmadi.'
            : 'Signed in, but no Gmail access token was returned.'
      );
    }
    saveSessionToken(result.user.uid, credential.accessToken);
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  if (cachedAccessToken) return cachedAccessToken;
  if (auth.currentUser?.uid) {
    return loadSessionToken(auth.currentUser.uid);
  }
  return null;
}

export function clearAccessToken(): void {
  clearSessionTokens(auth.currentUser?.uid);
}

export async function logout(): Promise<void> {
  clearSessionTokens(auth.currentUser?.uid);
  await auth.signOut();
}
