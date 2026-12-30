import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type {
  AccessibleModelId,
  AgentConfig,
  AgentMode,
  AppLang,
  LeadStatus,
  OutreachCampaign,
  OutreachLead,
  OutreachLogEntry,
  OutreachProfile,
  SourceCitation,
} from '../shared/types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { tr } from './i18n.tsx';
import { safeHttpUrl } from './outreachUtils.ts';

const VALID_MODELS = new Set<AccessibleModelId>([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

const VALID_STATUSES = new Set<LeadStatus>([
  'discovered',
  'draft_ready',
  'gmail_draft',
  'sent',
  'replied',
  'skipped',
]);

export function emptyOutreachProfile(displayName = ''): OutreachProfile {
  return {
    fullName: clampString(displayName, 120, ''),
    headline: '',
    bio: '',
    education: '',
    skills: '',
    achievements: '',
    goals: '',
    links: '',
    tonePreference: '',
    signature: '',
    updatedAt: '',
  };
}

export function defaultAgentConfig(): AgentConfig {
  return {
    mode: 'dual',
    primaryModel: 'gemini-helium',
    scoutModel: 'gemini-helium',
    writerModel: 'gemini-4-hydrogen',
    defaultLeadCount: 4,
    dailySendLimit: 20,
    autoIncludeSignature: true,
    updatedAt: '',
  };
}

export function sanitizeDocId(raw: string, fallbackPrefix = 'DOC'): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (cleaned.length > 0) return cleaned;
  return `${fallbackPrefix}-${Date.now().toString(36).toUpperCase()}`.slice(0, 64);
}

function clampString(value: string, maxLength: number, fallback = ''): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

function normalizeModel(raw: unknown, fallback: AccessibleModelId): AccessibleModelId {
  if (typeof raw === 'string' && VALID_MODELS.has(raw as AccessibleModelId)) {
    return raw as AccessibleModelId;
  }
  return fallback;
}

function normalizeMode(raw: unknown): AgentMode {
  return raw === 'single' ? 'single' : 'dual';
}

function normalizeLeadStatus(raw: unknown): LeadStatus {
  if (typeof raw === 'string' && VALID_STATUSES.has(raw as LeadStatus)) {
    return raw as LeadStatus;
  }
  return 'discovered';
}

function sanitizeSources(raw: unknown): SourceCitation[] {
  if (!Array.isArray(raw)) return [];
  const out: SourceCitation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const url = safeHttpUrl((item as { url?: string }).url);
    if (!url) continue;
    const title = clampString(String((item as { title?: string }).title || url), 200, url);
    out.push({ title, url: url.slice(0, 500) });
    if (out.length >= 8) break;
  }
  return out;
}

function formatTimestamp(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string' && ts.trim()) return ts;
  return new Date().toISOString();
}

function isPermissionDenied(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

export function getGmailLinkedPreference(uid: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`commitguard_gmail_linked_${uid}`) === '1';
  } catch {
    return false;
  }
}

export function setGmailLinkedPreference(uid: string, linked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (linked) {
      window.localStorage.setItem(`commitguard_gmail_linked_${uid}`, '1');
      window.localStorage.setItem('commitguard_gmail_linked_last', '1');
    } else {
      window.localStorage.removeItem(`commitguard_gmail_linked_${uid}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function markUserGmailConnected(uid: string): Promise<void> {
  setGmailLinkedPreference(uid, true);
  try {
    await updateDoc(doc(db, 'users', uid), {
      gmailConnected: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (!isPermissionDenied(error)) {
      console.warn('Could not persist gmailConnected flag to Firestore:', error);
    }
  }
}

export async function ensureOutreachWorkspace(
  user: User,
  lang: AppLang = 'en'
): Promise<{
  profile: OutreachProfile;
  agentConfig: AgentConfig;
  campaigns: OutreachCampaign[];
  leads: OutreachLead[];
  logs: OutreachLogEntry[];
  gmailLinked: boolean;
}> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const fallbackOwner = tr(lang, {
    en: 'Account Owner',
    ru: 'Владелец аккаунта',
    uz: 'Hisob egasi',
  });
  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || fallbackOwner,
    120,
    fallbackOwner
  );
  const email = clampString(user.email || 'user@example.com', 200, 'user@example.com');

  let gmailLinkedFromDb = false;

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data();
      gmailLinkedFromDb = Boolean(data?.gmailConnected);
      if (!data || data.displayName !== displayName || data.email !== email) {
        await updateDoc(doc(db, 'users', uid), {
          displayName,
          email,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(doc(db, 'users', uid), {
        uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const gmailLinked = gmailLinkedFromDb || getGmailLinkedPreference(uid);
  if (gmailLinked) {
    setGmailLinkedPreference(uid, true);
  }

  const [profileSnap, configSnap, campaignsSnap, leadsSnap, logsSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid, 'profile', 'main')).catch((err) => {
      handleFirestoreError(err, OperationType.GET, `users/${uid}/profile/main`);
    }),
    getDoc(doc(db, 'users', uid, 'agentConfig', 'main')).catch((err) => {
      handleFirestoreError(err, OperationType.GET, `users/${uid}/agentConfig/main`);
    }),
    getDocs(
      query(
        collection(db, 'users', uid, 'campaigns'),
        where('ownerId', '==', uid),
        orderBy('updatedAt', 'desc'),
        limit(30)
      )
    ).catch(async () =>
      getDocs(query(collection(db, 'users', uid, 'campaigns'), where('ownerId', '==', uid), limit(30))).catch((err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/campaigns`);
      })
    ),
    getDocs(
      query(
        collection(db, 'users', uid, 'leads'),
        where('ownerId', '==', uid),
        orderBy('updatedAt', 'desc'),
        limit(120)
      )
    ).catch(async () =>
      getDocs(query(collection(db, 'users', uid, 'leads'), where('ownerId', '==', uid), limit(120))).catch((err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/leads`);
      })
    ),
    getDocs(
      query(
        collection(db, 'users', uid, 'outreachLogs'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(60)
      )
    ).catch(async () =>
      getDocs(query(collection(db, 'users', uid, 'outreachLogs'), where('ownerId', '==', uid), limit(60))).catch((err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/outreachLogs`);
      })
    ),
  ]);

  let profile = emptyOutreachProfile(displayName);
  if (profileSnap.exists()) {
    const d = profileSnap.data();
    profile = {
      fullName: String(d.fullName || ''),
      headline: String(d.headline || ''),
      bio: String(d.bio || ''),
      education: String(d.education || ''),
      skills: String(d.skills || ''),
      achievements: String(d.achievements || ''),
      goals: String(d.goals || ''),
      links: String(d.links || ''),
      tonePreference: String(d.tonePreference || ''),
      signature: String(d.signature || ''),
      updatedAt: formatTimestamp(d.updatedAt),
    };
  }

  let agentConfig = defaultAgentConfig();
  if (configSnap.exists()) {
    const d = configSnap.data();
    agentConfig = {
      mode: normalizeMode(d.mode),
      primaryModel: normalizeModel(d.primaryModel, 'gemini-helium'),
      scoutModel: normalizeModel(d.scoutModel, 'gemini-helium'),
      writerModel: normalizeModel(d.writerModel, 'gemini-4-hydrogen'),
      defaultLeadCount: Math.max(1, Math.min(10, Number(d.defaultLeadCount) || 4)),
      dailySendLimit: Math.max(1, Math.min(100, Number(d.dailySendLimit) || 20)),
      autoIncludeSignature: d.autoIncludeSignature !== false,
      updatedAt: formatTimestamp(d.updatedAt),
    };
  }

  const campaigns: OutreachCampaign[] = campaignsSnap.docs
    .map((snapDoc) => {
      const d = snapDoc.data();
      return {
        campaignId: String(d.campaignId || snapDoc.id),
        prompt: String(d.prompt || ''),
        targetAudience: String(d.targetAudience || ''),
        mode: normalizeMode(d.mode),
        scoutModel: normalizeModel(d.scoutModel, 'gemini-helium'),
        writerModel: normalizeModel(d.writerModel, 'gemini-4-hydrogen'),
        leadCount: Number(d.leadCount || 0),
        createdAt: formatTimestamp(d.createdAt),
        updatedAt: formatTimestamp(d.updatedAt),
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const leads: OutreachLead[] = leadsSnap.docs
    .map((snapDoc) => {
      const d = snapDoc.data();
      return {
        leadId: String(d.leadId || snapDoc.id),
        campaignId: String(d.campaignId || ''),
        name: String(d.name || ''),
        role: String(d.role || ''),
        organization: String(d.organization || ''),
        email: String(d.email || ''),
        emailVerifiedFromSource: Boolean(d.emailVerifiedFromSource),
        focusArea: String(d.focusArea || ''),
        matchReason: String(d.matchReason || ''),
        sourceUrl: safeHttpUrl(String(d.sourceUrl || '')),
        sourceTitle: String(d.sourceTitle || ''),
        sources: sanitizeSources(d.sources),
        draftSubject: String(d.draftSubject || ''),
        draftBody: String(d.draftBody || ''),
        status: normalizeLeadStatus(d.status),
        slopPassed: d.slopPassed !== false,
        slopHits: Math.max(0, Math.min(200, Number(d.slopHits || 0))),
        wordCount: Math.max(0, Math.min(5000, Number(d.wordCount || 0))),
        notes: String(d.notes || ''),
        sentAt: String(d.sentAt || ''),
        gmailMessageId: String(d.gmailMessageId || ''),
        gmailDraftId: String(d.gmailDraftId || ''),
        createdAt: formatTimestamp(d.createdAt),
        updatedAt: formatTimestamp(d.updatedAt),
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const logs: OutreachLogEntry[] = logsSnap.docs
    .map((snapDoc) => {
      const d = snapDoc.data();
      const action =
        d.action === 'gmail_draft' || d.action === 'copied' ? d.action : 'sent';
      return {
        logId: String(d.logId || snapDoc.id),
        leadId: String(d.leadId || ''),
        recipientEmail: String(d.recipientEmail || ''),
        recipientName: String(d.recipientName || ''),
        subject: String(d.subject || ''),
        action,
        modelUsed: String(d.modelUsed || ''),
        createdAt: formatTimestamp(d.createdAt),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { profile, agentConfig, campaigns, leads, logs, gmailLinked };
}

export async function saveOutreachProfile(
  uid: string,
  input: Partial<OutreachProfile>
): Promise<OutreachProfile> {
  const profileId = 'main';
  const ref = doc(db, 'users', uid, 'profile', profileId);
  const path = `users/${uid}/profile/${profileId}`;

  const clean: OutreachProfile = {
    fullName: clampString(input.fullName || '', 120, ''),
    headline: clampString(input.headline || '', 200, ''),
    bio: clampString(input.bio || '', 4000, ''),
    education: clampString(input.education || '', 500, ''),
    skills: clampString(input.skills || '', 1000, ''),
    achievements: clampString(input.achievements || '', 2000, ''),
    goals: clampString(input.goals || '', 1000, ''),
    links: clampString(input.links || '', 600, ''),
    tonePreference: clampString(input.tonePreference || '', 600, ''),
    signature: clampString(input.signature || '', 400, ''),
    updatedAt: new Date().toISOString(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        fullName: clean.fullName,
        headline: clean.headline,
        bio: clean.bio,
        education: clean.education,
        skills: clean.skills,
        achievements: clean.achievements,
        goals: clean.goals,
        links: clean.links,
        tonePreference: clean.tonePreference,
        signature: clean.signature,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        profileId,
        ownerId: uid,
        fullName: clean.fullName,
        headline: clean.headline,
        bio: clean.bio,
        education: clean.education,
        skills: clean.skills,
        achievements: clean.achievements,
        goals: clean.goals,
        links: clean.links,
        tonePreference: clean.tonePreference,
        signature: clean.signature,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return clean;
}

export async function saveAgentConfig(
  uid: string,
  input: Partial<AgentConfig>
): Promise<AgentConfig> {
  const configId = 'main';
  const ref = doc(db, 'users', uid, 'agentConfig', configId);
  const path = `users/${uid}/agentConfig/${configId}`;

  const clean: AgentConfig = {
    mode: normalizeMode(input.mode),
    primaryModel: normalizeModel(input.primaryModel, 'gemini-helium'),
    scoutModel: normalizeModel(input.scoutModel, 'gemini-helium'),
    writerModel: normalizeModel(input.writerModel, 'gemini-4-hydrogen'),
    defaultLeadCount: Math.max(1, Math.min(10, Math.round(Number(input.defaultLeadCount) || 4))),
    dailySendLimit: Math.max(1, Math.min(100, Math.round(Number(input.dailySendLimit) || 20))),
    autoIncludeSignature: input.autoIncludeSignature !== false,
    updatedAt: new Date().toISOString(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        mode: clean.mode,
        primaryModel: clean.primaryModel,
        scoutModel: clean.scoutModel,
        writerModel: clean.writerModel,
        defaultLeadCount: clean.defaultLeadCount,
        dailySendLimit: clean.dailySendLimit,
        autoIncludeSignature: clean.autoIncludeSignature,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        configId,
        ownerId: uid,
        mode: clean.mode,
        primaryModel: clean.primaryModel,
        scoutModel: clean.scoutModel,
        writerModel: clean.writerModel,
        defaultLeadCount: clean.defaultLeadCount,
        dailySendLimit: clean.dailySendLimit,
        autoIncludeSignature: clean.autoIncludeSignature,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return clean;
}

export async function saveOutreachCampaign(
  uid: string,
  input: Partial<OutreachCampaign>
): Promise<OutreachCampaign> {
  const campaignId = sanitizeDocId(input.campaignId || `CAMP-${Date.now().toString(36)}`, 'CAMP');
  const ref = doc(db, 'users', uid, 'campaigns', campaignId);
  const path = `users/${uid}/campaigns/${campaignId}`;

  const now = new Date().toISOString();
  const clean: OutreachCampaign = {
    campaignId,
    prompt: clampString(input.prompt || 'Outreach campaign', 2000, 'Outreach campaign'),
    targetAudience: clampString(input.targetAudience || '', 200, ''),
    mode: normalizeMode(input.mode),
    scoutModel: normalizeModel(input.scoutModel, 'gemini-helium'),
    writerModel: normalizeModel(input.writerModel, 'gemini-4-hydrogen'),
    leadCount: Math.max(0, Math.min(50, Math.round(Number(input.leadCount) || 0))),
    createdAt: input.createdAt || now,
    updatedAt: now,
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        prompt: clean.prompt,
        targetAudience: clean.targetAudience,
        leadCount: clean.leadCount,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        campaignId: clean.campaignId,
        ownerId: uid,
        prompt: clean.prompt,
        targetAudience: clean.targetAudience,
        mode: clean.mode,
        scoutModel: clean.scoutModel,
        writerModel: clean.writerModel,
        leadCount: clean.leadCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return clean;
}

export async function saveOutreachLead(
  uid: string,
  input: Partial<OutreachLead>
): Promise<OutreachLead> {
  const leadId = sanitizeDocId(
    input.leadId || `LEAD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    'LEAD'
  );
  const ref = doc(db, 'users', uid, 'leads', leadId);
  const path = `users/${uid}/leads/${leadId}`;
  const now = new Date().toISOString();

  const cleanDraftBody = clampString(input.draftBody || '', 5000, '');
  const clean: OutreachLead = {
    leadId,
    campaignId: clampString(input.campaignId || '', 64, ''),
    name: clampString(input.name || 'Unnamed Contact', 140, 'Unnamed Contact'),
    role: clampString(input.role || '', 160, ''),
    organization: clampString(input.organization || '', 160, ''),
    email: clampString(input.email || '', 200, ''),
    emailVerifiedFromSource: Boolean(input.emailVerifiedFromSource),
    focusArea: clampString(input.focusArea || '', 400, ''),
    matchReason: clampString(input.matchReason || '', 600, ''),
    sourceUrl: safeHttpUrl(input.sourceUrl).slice(0, 500),
    sourceTitle: clampString(input.sourceTitle || '', 200, ''),
    sources: sanitizeSources(input.sources),
    draftSubject: clampString(input.draftSubject || '', 240, ''),
    draftBody: cleanDraftBody,
    status: normalizeLeadStatus(input.status),
    slopPassed: input.slopPassed !== false,
    slopHits: Math.max(0, Math.min(200, Math.round(Number(input.slopHits) || 0))),
    wordCount: Math.max(
      0,
      Math.min(
        5000,
        Math.round(Number(input.wordCount) || cleanDraftBody.split(/\s+/).filter(Boolean).length)
      )
    ),
    notes: clampString(input.notes || '', 1000, ''),
    sentAt: clampString(input.sentAt || '', 64, ''),
    gmailMessageId: clampString(input.gmailMessageId || '', 120, ''),
    gmailDraftId: clampString(input.gmailDraftId || '', 120, ''),
    createdAt: input.createdAt || now,
    updatedAt: now,
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        name: clean.name,
        role: clean.role,
        organization: clean.organization,
        email: clean.email,
        emailVerifiedFromSource: clean.emailVerifiedFromSource,
        focusArea: clean.focusArea,
        matchReason: clean.matchReason,
        sourceUrl: clean.sourceUrl,
        sourceTitle: clean.sourceTitle,
        sources: clean.sources,
        draftSubject: clean.draftSubject,
        draftBody: clean.draftBody,
        status: clean.status,
        slopPassed: clean.slopPassed,
        slopHits: clean.slopHits,
        wordCount: clean.wordCount,
        notes: clean.notes,
        sentAt: clean.sentAt,
        gmailMessageId: clean.gmailMessageId,
        gmailDraftId: clean.gmailDraftId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        leadId: clean.leadId,
        ownerId: uid,
        campaignId: clean.campaignId,
        name: clean.name,
        role: clean.role,
        organization: clean.organization,
        email: clean.email,
        emailVerifiedFromSource: clean.emailVerifiedFromSource,
        focusArea: clean.focusArea,
        matchReason: clean.matchReason,
        sourceUrl: clean.sourceUrl,
        sourceTitle: clean.sourceTitle,
        sources: clean.sources,
        draftSubject: clean.draftSubject,
        draftBody: clean.draftBody,
        status: clean.status,
        slopPassed: clean.slopPassed,
        slopHits: clean.slopHits,
        wordCount: clean.wordCount,
        notes: clean.notes,
        sentAt: clean.sentAt,
        gmailMessageId: clean.gmailMessageId,
        gmailDraftId: clean.gmailDraftId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return clean;
}

export async function deleteOutreachLead(uid: string, leadId: string): Promise<void> {
  const cleanId = sanitizeDocId(leadId, 'LEAD');
  const path = `users/${uid}/leads/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'leads', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveOutreachLog(
  uid: string,
  input: {
    leadId?: string;
    recipientEmail?: string;
    recipientName: string;
    subject: string;
    action: 'sent' | 'gmail_draft' | 'copied';
    modelUsed?: string;
  }
): Promise<OutreachLogEntry> {
  const logId = sanitizeDocId(
    `LOG-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    'LOG'
  );
  const path = `users/${uid}/outreachLogs/${logId}`;
  const clean: OutreachLogEntry = {
    logId,
    leadId: clampString(input.leadId || '', 64, ''),
    recipientEmail: clampString(input.recipientEmail || '', 200, ''),
    recipientName: clampString(input.recipientName || 'Recipient', 140, 'Recipient'),
    subject: clampString(input.subject || 'Outreach email', 240, 'Outreach email'),
    action:
      input.action === 'gmail_draft' || input.action === 'copied'
        ? input.action
        : 'sent',
    modelUsed: clampString(input.modelUsed || '', 80, ''),
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'outreachLogs', logId), {
      logId: clean.logId,
      ownerId: uid,
      leadId: clean.leadId,
      recipientEmail: clean.recipientEmail,
      recipientName: clean.recipientName,
      subject: clean.subject,
      action: clean.action,
      modelUsed: clean.modelUsed,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return clean;
}
