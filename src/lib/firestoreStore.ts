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
import type {
  AppLang,
  BusinessProfile,
  ChannelId,
  PmTask,
  PolicyDocument,
  ProductAvailability,
  ProductItem,
  ProjectStatus,
} from '../shared/types.ts';
import { getCanaSeedData, isCanaDemoEmail } from './canaDemoData.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { tr } from './i18n.tsx';

function daysFromNowIso(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function emptyBusinessProfile(): BusinessProfile {
  return {
    companyName: '',
    tagline: '',
    aboutText: '',
    servicesOverview: '',
    workingHours: '',
    contactInfo: '',
    toneNotes: '',
    updatedAt: '',
  };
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

export function normalizeProjectStatus(value?: string): ProjectStatus {
  if (value === 'Pending' || value === 'Working' || value === 'Done') {
    return value;
  }
  if (value === 'Scheduled') return 'Pending';
  if (value === 'In Progress' || value === 'Blocked' || value === 'Review') return 'Working';
  return 'Pending';
}

function normalizeAvailability(value?: string): ProductAvailability {
  if (
    value === 'in_stock' ||
    value === 'pre_order' ||
    value === 'custom_quote' ||
    value === 'unavailable'
  ) {
    return value;
  }
  return 'in_stock';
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

function isPermissionDenied(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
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

function hasCanaSeedFlag(uid: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`commitguard_cana_demo_seeded_${uid}`) === '1';
  } catch {
    return false;
  }
}

function setCanaSeedFlag(uid: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`commitguard_cana_demo_seeded_${uid}`, '1');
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

export async function ensureUserWorkspace(
  user: User,
  lang: AppLang = 'en'
): Promise<{
  policies: PolicyDocument[];
  tasks: PmTask[];
  products: ProductItem[];
  businessProfile: BusinessProfile;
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

  // Standard clean-slate workspace: NEVER auto-seed dummy rules, products, or projects on login.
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
          query(collection(db, 'users', uid, 'schedules'), where('ownerId', '==', uid), limit(100))
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, schedulesPath);
      }
    })(),
  ]);

  let products: ProductItem[] = [];
  try {
    const productsSnap = await getDocs(
      query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid), limit(100))
    );
    products = productsSnap.docs.map((d) => {
      const data = d.data();
      return {
        product_id: String(data.productId || d.id),
        name: String(data.name || ''),
        price: String(data.price || ''),
        availability: normalizeAvailability(data.availability),
        category: String(
          data.category || tr(lang, { en: 'General', ru: 'Общее', uz: 'Umumiy' })
        ),
        description: String(data.description || ''),
        updated_at: formatTimestamp(data.updatedAt),
      };
    });
  } catch (error) {
    if (isPermissionDenied(error)) {
      products = readLocalJson<ProductItem[]>(`commitguard_products_${uid}`, []);
    } else {
      handleFirestoreError(error, OperationType.LIST, `users/${uid}/products`);
    }
  }

  let businessProfile = emptyBusinessProfile();
  try {
    const bizSnap = await getDoc(doc(db, 'users', uid, 'business', 'main'));
    if (bizSnap.exists()) {
      const data = bizSnap.data();
      businessProfile = {
        companyName: String(data.companyName || ''),
        tagline: String(data.tagline || ''),
        aboutText: String(data.aboutText || ''),
        servicesOverview: String(data.servicesOverview || ''),
        workingHours: String(data.workingHours || ''),
        contactInfo: String(data.contactInfo || ''),
        toneNotes: String(data.toneNotes || ''),
        updatedAt: formatTimestamp(data.updatedAt),
      };
    } else {
      businessProfile = readLocalJson<BusinessProfile>(
        `commitguard_business_${uid}`,
        emptyBusinessProfile()
      );
    }
  } catch (error) {
    if (isPermissionDenied(error)) {
      businessProfile = readLocalJson<BusinessProfile>(
        `commitguard_business_${uid}`,
        emptyBusinessProfile()
      );
    } else {
      handleFirestoreError(error, OperationType.GET, `users/${uid}/business/main`);
    }
  }

  const policies: PolicyDocument[] = rulesSnap.docs.map((d) => {
    const data = d.data();
    return {
      policy_id: String(data.ruleId || d.id),
      title: String(data.title || ''),
      section_title: tr(lang, {
        en: 'Policy Terms',
        ru: 'Условия правила',
        uz: 'Qoida shartlari',
      }),
      version: 'v1',
      owner: String(data.ownerName || displayName),
      effective_date: formatTimestamp(data.updatedAt).slice(0, 10),
      category: normalizeCategory(data.category),
      content: String(data.content || ''),
    };
  });

  const dbTasks: PmTask[] = schedulesSnap.docs.map((d) => {
    const data = d.data();
    return {
      task_id: String(data.scheduleId || d.id),
      provider: 'Workspace',
      title: String(data.title || ''),
      clientName: data.clientName ? String(data.clientName) : '',
      notes: data.notes ? String(data.notes) : '',
      assignee: displayName,
      status: normalizeProjectStatus(data.status),
      approved_due_date: String(data.approvedDueDate || daysFromNowIso(7)),
      last_synced_at: formatTimestamp(data.updatedAt),
      stale: false,
    };
  });

  // Merge any locally stored projects if live Firestore rules blocked newer fields/statuses
  const localTasks = readLocalJson<PmTask[]>(`commitguard_projects_${uid}`, []);
  const taskMap = new Map<string, PmTask>();
  for (const t of dbTasks) taskMap.set(t.task_id, t);
  for (const lt of localTasks) taskMap.set(lt.task_id, lt);
  let tasks = Array.from(taskMap.values());

  // Hydrate real CANA School demo data strictly for the designated demo account once.
  // All other Google accounts always start with a clean empty workspace.
  const needsCanaDemoSeed =
    isCanaDemoEmail(user.email) &&
    !hasCanaSeedFlag(uid) &&
    (!businessProfile.companyName.toLowerCase().includes('cana') ||
      (products.length === 0 && policies.length === 0));

  if (needsCanaDemoSeed) {
    const canaSeed = getCanaSeedData(lang);
    const [savedBiz, seededProducts, seededRules, seededProjects] = await Promise.all([
      saveBusinessProfile(uid, canaSeed.businessProfile),
      Promise.all(
        canaSeed.products
          .filter((item) => !products.some((existing) => existing.product_id === item.product_id))
          .map((item) => saveUserProduct(uid, item, lang))
      ),
      Promise.all(
        canaSeed.rules
          .filter((rule) => !policies.some((existing) => existing.policy_id === rule.policy_id))
          .map((rule) => saveUserRule(uid, displayName, rule, lang))
      ),
      Promise.all(
        canaSeed.projects
          .filter((proj) => !tasks.some((existing) => existing.task_id === proj.task_id))
          .map((proj) => saveUserProject(uid, displayName, proj, lang))
      ),
    ]);

    businessProfile = savedBiz;
    products = [...products, ...seededProducts];
    policies.push(...seededRules);
    tasks = [...tasks, ...seededProjects];
    setCanaSeedFlag(uid);
  }

  return { policies, tasks, products, businessProfile, gmailLinked };
}

export async function saveBusinessProfile(
  uid: string,
  input: Partial<BusinessProfile>
): Promise<BusinessProfile> {
  const profileId = 'main';
  const ref = doc(db, 'users', uid, 'business', profileId);
  const path = `users/${uid}/business/${profileId}`;

  const cleanProfile: BusinessProfile = {
    companyName: clampString(input.companyName || '', 140, ''),
    tagline: clampString(input.tagline || '', 240, ''),
    aboutText: clampString(input.aboutText || '', 4000, ''),
    servicesOverview: clampString(input.servicesOverview || '', 2000, ''),
    workingHours: clampString(input.workingHours || '', 240, ''),
    contactInfo: clampString(input.contactInfo || '', 400, ''),
    toneNotes: clampString(input.toneNotes || '', 1000, ''),
    updatedAt: new Date().toISOString(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        companyName: cleanProfile.companyName,
        tagline: cleanProfile.tagline,
        aboutText: cleanProfile.aboutText,
        servicesOverview: cleanProfile.servicesOverview,
        workingHours: cleanProfile.workingHours,
        contactInfo: cleanProfile.contactInfo,
        toneNotes: cleanProfile.toneNotes,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        profileId,
        ownerId: uid,
        companyName: cleanProfile.companyName,
        tagline: cleanProfile.tagline,
        aboutText: cleanProfile.aboutText,
        servicesOverview: cleanProfile.servicesOverview,
        workingHours: cleanProfile.workingHours,
        contactInfo: cleanProfile.contactInfo,
        toneNotes: cleanProfile.toneNotes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    writeLocalJson(`commitguard_business_${uid}`, cleanProfile);
  } catch (error) {
    if (isPermissionDenied(error)) {
      writeLocalJson(`commitguard_business_${uid}`, cleanProfile);
      return cleanProfile;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return cleanProfile;
}

export async function saveUserRule(
  uid: string,
  ownerName: string,
  input: Partial<PolicyDocument>,
  lang: AppLang = 'en'
): Promise<PolicyDocument> {
  const ruleId = sanitizeDocId(input.policy_id || `RULE-${Date.now()}`, 'RULE');
  const ruleRef = doc(db, 'users', uid, 'rules', ruleId);
  const path = `users/${uid}/rules/${ruleId}`;

  const title = clampString(
    input.title || '',
    140,
    tr(lang, { en: 'Untitled Rule', ru: 'Правило без названия', uz: 'Nomsiz qoida' })
  );
  const content = clampString(
    input.content || '',
    2000,
    tr(lang, { en: 'Rule terms', ru: 'Условия правила', uz: 'Qoida shartlari' })
  );
  const category = normalizeCategory(input.category);
  const fallbackOwner = tr(lang, { en: 'Owner', ru: 'Владелец', uz: 'Egasi' });
  const cleanOwner = clampString(input.owner || ownerName || fallbackOwner, 120, fallbackOwner);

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
    section_title: tr(lang, {
      en: 'Policy Terms',
      ru: 'Условия правила',
      uz: 'Qoida shartlari',
    }),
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

export async function saveUserProduct(
  uid: string,
  input: Partial<ProductItem>,
  lang: AppLang = 'en'
): Promise<ProductItem> {
  const productId = sanitizeDocId(input.product_id || `PROD-${Date.now()}`, 'PROD');
  const productRef = doc(db, 'users', uid, 'products', productId);
  const path = `users/${uid}/products/${productId}`;

  const name = clampString(
    input.name || '',
    140,
    tr(lang, { en: 'Untitled Product', ru: 'Товар без названия', uz: 'Nomsiz mahsulot' })
  );
  const price = clampString(
    input.price || '',
    80,
    tr(lang, { en: 'Custom quote', ru: 'По запросу', uz: 'Kelishilgan narxda' })
  );
  const availability = normalizeAvailability(input.availability);
  const category = clampString(
    input.category || '',
    80,
    tr(lang, { en: 'Services', ru: 'Услуги', uz: 'Xizmatlar' })
  );
  const description = clampString(
    input.description || '',
    2000,
    tr(lang, {
      en: 'Product or service details',
      ru: 'Описание товара или услуги',
      uz: 'Mahsulot yoki xizmat tafsilotlari',
    })
  );

  const savedItem: ProductItem = {
    product_id: productId,
    name,
    price,
    availability,
    category,
    description,
    updated_at: new Date().toISOString(),
  };

  try {
    const existing = await getDoc(productRef);
    if (existing.exists()) {
      await updateDoc(productRef, {
        name,
        price,
        availability,
        category,
        description,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(productRef, {
        productId,
        ownerId: uid,
        name,
        price,
        availability,
        category,
        description,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isPermissionDenied(error)) {
      const current = readLocalJson<ProductItem[]>(`commitguard_products_${uid}`, []);
      const exists = current.some((p) => p.product_id === productId);
      const next = exists
        ? current.map((p) => (p.product_id === productId ? savedItem : p))
        : [savedItem, ...current];
      writeLocalJson(`commitguard_products_${uid}`, next);
      return savedItem;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return savedItem;
}

export async function deleteUserProduct(uid: string, productId: string): Promise<void> {
  const cleanId = sanitizeDocId(productId, 'PROD');
  const path = `users/${uid}/products/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'products', cleanId));
  } catch (error) {
    if (isPermissionDenied(error)) {
      const current = readLocalJson<ProductItem[]>(`commitguard_products_${uid}`, []);
      writeLocalJson(
        `commitguard_products_${uid}`,
        current.filter((p) => p.product_id !== cleanId)
      );
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveUserProject(
  uid: string,
  ownerName: string,
  input: Partial<PmTask>,
  lang: AppLang = 'en'
): Promise<PmTask> {
  const scheduleId = sanitizeDocId(
    input.task_id || `PROJ-${Date.now().toString(36).toUpperCase()}`,
    'PROJ'
  );
  const ref = doc(db, 'users', uid, 'schedules', scheduleId);
  const path = `users/${uid}/schedules/${scheduleId}`;

  const title = clampString(
    input.title || '',
    160,
    tr(lang, { en: 'Untitled Project', ru: 'Проект без названия', uz: 'Nomsiz loyiha' })
  );
  const status = normalizeProjectStatus(input.status);
  const approvedDueDate = toIsoDateOrFallback(input.approved_due_date || daysFromNowIso(7));
  const clientName = clampString(input.clientName || '', 160, '');
  const notes = clampString(input.notes || '', 2000, '');

  const savedTask: PmTask = {
    task_id: scheduleId,
    provider: 'Workspace',
    title,
    clientName,
    notes,
    assignee: ownerName,
    status,
    approved_due_date: approvedDueDate,
    last_synced_at: new Date().toISOString(),
    stale: false,
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        title,
        status,
        approvedDueDate,
        clientName,
        notes,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        scheduleId,
        ownerId: uid,
        title,
        status,
        approvedDueDate,
        clientName,
        notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    // Keep local cache synced cleanly if present
    const local = readLocalJson<PmTask[]>(`commitguard_projects_${uid}`, []);
    if (local.some((t) => t.task_id === scheduleId)) {
      writeLocalJson(
        `commitguard_projects_${uid}`,
        local.filter((t) => t.task_id !== scheduleId)
      );
    }
  } catch (error) {
    if (isPermissionDenied(error)) {
      const current = readLocalJson<PmTask[]>(`commitguard_projects_${uid}`, []);
      const exists = current.some((t) => t.task_id === scheduleId);
      const next = exists
        ? current.map((t) => (t.task_id === scheduleId ? savedTask : t))
        : [savedTask, ...current];
      writeLocalJson(`commitguard_projects_${uid}`, next);
      return savedTask;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return savedTask;
}

export async function deleteUserProject(uid: string, taskId: string): Promise<void> {
  const scheduleId = sanitizeDocId(taskId, 'PROJ');
  const path = `users/${uid}/schedules/${scheduleId}`;

  const local = readLocalJson<PmTask[]>(`commitguard_projects_${uid}`, []);
  if (local.some((t) => t.task_id === scheduleId)) {
    writeLocalJson(
      `commitguard_projects_${uid}`,
      local.filter((t) => t.task_id !== scheduleId)
    );
  }

  try {
    await deleteDoc(doc(db, 'users', uid, 'schedules', scheduleId));
  } catch (error) {
    if (!isPermissionDenied(error)) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
}

export async function saveUserApprovalRecord(
  uid: string,
  params: {
    channel: ChannelId;
    subject: string;
    replyText: string;
    managerSigner?: string;
  },
  lang: AppLang = 'en'
): Promise<void> {
  const approvalId = sanitizeDocId(
    `APR-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    'APR'
  );
  const path = `users/${uid}/approvals/${approvalId}`;
  const defaultSubject = tr(lang, {
    en: 'Client reply',
    ru: 'Ответ клиенту',
    uz: 'Mijozga javob',
  });
  const defaultReply = tr(lang, {
    en: 'Approved reply',
    ru: 'Подтвержденный ответ',
    uz: 'Tasdiqlangan javob',
  });
  try {
    await setDoc(doc(db, 'users', uid, 'approvals', approvalId), {
      approvalId,
      ownerId: uid,
      channel: params.channel === 'message' ? 'message' : 'email',
      subject: clampString(params.subject || defaultSubject, 240, defaultSubject),
      replyText: clampString(params.replyText || '', 2500, defaultReply),
      managerSigner: clampString(params.managerSigner || '', 120, ''),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
