import type { User } from 'firebase/auth';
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
import type { ChannelId, PmTask, PolicyDocument } from '../shared/types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

function daysFromNowIso(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function getStarterRules(ownerName: string): PolicyDocument[] {
  const cleanOwner = ownerName.trim().slice(0, 120) || 'Owner';
  const today = new Date().toISOString().slice(0, 10);
  return [
    {
      policy_id: 'RUSH-FEE',
      title: 'Standard Rates & Rush Delivery',
      section_title: 'Rates & Rush Surcharge',
      version: 'v1',
      owner: cleanOwner,
      effective_date: today,
      category: 'rate_card',
      content:
        'Standard rate is $165/hr. Moving a delivery earlier than scheduled (under 48 hours or weekend work) requires a +35% rush fee and manager approval. Never waive the rush fee without sign-off.',
    },
    {
      policy_id: 'REFUNDS',
      title: 'Refund Rules',
      section_title: 'Completed Work',
      version: 'v1',
      owner: cleanOwner,
      effective_date: today,
      category: 'refund',
      content:
        'Completed and accepted milestones are non-refundable after 7 days. Retroactive refunds past 14 days are not allowed.',
    },
    {
      policy_id: 'UPTIME-SLA',
      title: 'Uptime & Support Limits',
      section_title: 'Maximum Guarantee',
      version: 'v1',
      owner: cleanOwner,
      effective_date: today,
      category: 'sla',
      content:
        'Maximum uptime guarantee is 99.9% monthly (excluding scheduled maintenance). Never promise 100% uptime. P1 support response is within 4 business hours.',
    },
    {
      policy_id: 'SCOPE',
      title: 'Scope & Extra Requests',
      section_title: 'Revisions',
      version: 'v1',
      owner: cleanOwner,
      effective_date: today,
      category: 'scope',
      content:
        'Each milestone includes 2 rounds of feedback within 5 business days. New features outside the agreement require a separate Change Order at $165/hr.',
    },
  ];
}

export function getStarterSchedules(): PmTask[] {
  const now = new Date().toISOString();
  return [
    {
      task_id: 'PROJ-42',
      provider: 'Jira',
      title: 'Client Billing Portal v2',
      assignee: 'Delivery Team',
      status: 'In Progress',
      approved_due_date: daysFromNowIso(4),
      last_synced_at: now,
      stale: false,
    },
    {
      task_id: 'ASANA-819',
      provider: 'Asana',
      title: 'Login & Security Audit',
      assignee: 'Security Team',
      status: 'Scheduled',
      approved_due_date: daysFromNowIso(7),
      last_synced_at: now,
      stale: false,
    },
  ];
}

export function sanitizeDocId(raw: string, fallbackPrefix = 'RULE'): string {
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

function normalizeCategory(value?: string): 'rate_card' | 'refund' | 'sla' | 'scope' {
  if (value === 'rate_card' || value === 'refund' || value === 'sla' || value === 'scope') {
    return value;
  }
  return 'scope';
}

function normalizeStatus(value?: string): 'In Progress' | 'Scheduled' | 'Blocked' | 'Review' {
  if (
    value === 'In Progress' ||
    value === 'Scheduled' ||
    value === 'Blocked' ||
    value === 'Review'
  ) {
    return value;
  }
  return 'Scheduled';
}

function toIsoDateOrFallback(dateStr: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  return daysFromNowIso(7);
}

function formatTimestamp(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function ensureUserWorkspace(user: User): Promise<{
  policies: PolicyDocument[];
  tasks: PmTask[];
}> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || 'Account Owner',
    120,
    'Account Owner'
  );
  const email = clampString(user.email || 'user@example.com', 200, 'user@example.com');

  let userExists = false;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    userExists = snap.exists();
    if (userExists) {
      const data = snap.data();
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

  // Seed starter rules and dates exactly once when user profile is newly created
  if (!userExists) {
    const starterRules = getStarterRules(displayName);
    for (const rule of starterRules) {
      const ruleId = sanitizeDocId(rule.policy_id, 'RULE');
      const rulePath = `users/${uid}/rules/${ruleId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'rules', ruleId), {
          ruleId,
          ownerId: uid,
          title: clampString(rule.title, 140, 'Rule'),
          content: clampString(rule.content, 2000, 'Rule details'),
          category: normalizeCategory(rule.category),
          ownerName: displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, rulePath);
      }
    }

    const starterSchedules = getStarterSchedules();
    for (const task of starterSchedules) {
      const scheduleId = sanitizeDocId(task.task_id, 'PROJ');
      const schedulePath = `users/${uid}/schedules/${scheduleId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'schedules', scheduleId), {
          scheduleId,
          ownerId: uid,
          title: clampString(task.title, 160, 'Project'),
          status: normalizeStatus(task.status),
          approvedDueDate: toIsoDateOrFallback(task.approved_due_date),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, schedulePath);
      }
    }
  }

  const [rulesSnap, schedulesSnap] = await Promise.all([
    (async () => {
      const rulesPath = `users/${uid}/rules`;
      try {
        return await getDocs(
          query(collection(db, 'users', uid, 'rules'), where('ownerId', '==', uid), limit(50))
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, rulesPath);
      }
    })(),
    (async () => {
      const schedulesPath = `users/${uid}/schedules`;
      try {
        return await getDocs(
          query(collection(db, 'users', uid, 'schedules'), where('ownerId', '==', uid), limit(50))
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, schedulesPath);
      }
    })(),
  ]);

  const policies: PolicyDocument[] = rulesSnap.docs.map((d) => {
    const data = d.data();
    return {
      policy_id: String(data.ruleId || d.id),
      title: String(data.title || ''),
      section_title: 'Rule Terms',
      version: 'v1',
      owner: String(data.ownerName || displayName),
      effective_date: formatTimestamp(data.updatedAt).slice(0, 10),
      category: normalizeCategory(data.category),
      content: String(data.content || ''),
    };
  });

  const tasks: PmTask[] = schedulesSnap.docs.map((d) => {
    const data = d.data();
    return {
      task_id: String(data.scheduleId || d.id),
      provider: String(data.scheduleId || '').startsWith('ASANA') ? 'Asana' : 'Jira',
      title: String(data.title || ''),
      assignee: displayName,
      status: normalizeStatus(data.status),
      approved_due_date: String(data.approvedDueDate || daysFromNowIso(7)),
      last_synced_at: formatTimestamp(data.updatedAt),
      stale: false,
    };
  });

  return { policies, tasks };
}

export async function saveUserRule(
  uid: string,
  ownerName: string,
  input: Partial<PolicyDocument>
): Promise<PolicyDocument> {
  const ruleId = sanitizeDocId(input.policy_id || `RULE-${Date.now()}`, 'RULE');
  const ruleRef = doc(db, 'users', uid, 'rules', ruleId);
  const path = `users/${uid}/rules/${ruleId}`;

  const title = clampString(input.title || '', 140, 'Untitled Rule');
  const content = clampString(input.content || '', 2000, 'Rule terms');
  const category = normalizeCategory(input.category);
  const cleanOwner = clampString(input.owner || ownerName || 'Owner', 120, 'Owner');

  try {
    const existing = await getDoc(ruleRef);
    if (existing.exists()) {
      await updateDoc(ruleRef, {
        title,
        content,
        category,
        ownerName: cleanOwner,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ruleRef, {
        ruleId,
        ownerId: uid,
        title,
        content,
        category,
        ownerName: cleanOwner,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return {
    policy_id: ruleId,
    title,
    section_title: 'Rule Terms',
    version: 'v1',
    owner: cleanOwner,
    effective_date: new Date().toISOString().slice(0, 10),
    category,
    content,
  };
}

export async function deleteUserRule(uid: string, ruleId: string): Promise<void> {
  const cleanId = sanitizeDocId(ruleId, 'RULE');
  const path = `users/${uid}/rules/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'rules', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateUserScheduleDate(
  uid: string,
  task: PmTask,
  nextDate: string
): Promise<PmTask> {
  const scheduleId = sanitizeDocId(task.task_id, 'PROJ');
  const approvedDueDate = toIsoDateOrFallback(nextDate);
  const path = `users/${uid}/schedules/${scheduleId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'schedules', scheduleId), {
      title: clampString(task.title, 160, 'Project'),
      status: normalizeStatus(task.status),
      approvedDueDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return {
    ...task,
    approved_due_date: approvedDueDate,
    last_synced_at: new Date().toISOString(),
    stale: false,
  };
}

export async function saveUserApprovalRecord(
  uid: string,
  params: {
    channel: ChannelId;
    subject: string;
    replyText: string;
    managerSigner?: string;
  }
): Promise<void> {
  const approvalId = sanitizeDocId(
    `APR-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    'APR'
  );
  const path = `users/${uid}/approvals/${approvalId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'approvals', approvalId), {
      approvalId,
      ownerId: uid,
      channel: params.channel === 'message' ? 'message' : 'email',
      subject: clampString(params.subject || 'Client Reply', 240, 'Client Reply'),
      replyText: clampString(params.replyText || '', 2500, 'Approved reply'),
      managerSigner: clampString(params.managerSigner || '', 120, ''),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
