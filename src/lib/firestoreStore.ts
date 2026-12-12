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
  ChannelId,
  PmTask,
  PolicyDocument,
  ProductAvailability,
  ProductItem,
} from '../shared/types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

function daysFromNowIso(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function getStarterRules(ownerName: string, lang: AppLang = 'en'): PolicyDocument[] {
  const isRu = lang === 'ru';
  const cleanOwner = ownerName.trim().slice(0, 120) || (isRu ? 'Владелец' : 'Owner');
  const today = new Date().toISOString().slice(0, 10);

  if (!isRu) {
    return [
      {
        policy_id: 'RUSH-FEE',
        title: 'Standard Rates & Rush Surcharge',
        section_title: 'Rates & Rush Turnaround',
        version: 'v1',
        owner: cleanOwner,
        effective_date: today,
        category: 'rate_card',
        content:
          'Standard rate is $165/hr. Moving delivery earlier than scheduled (under 48 hours or weekend work) requires a +35% rush fee and manager approval. Never waive rush fees without approval.',
      },
      {
        policy_id: 'REFUNDS',
        title: 'Refund Window Rules',
        section_title: 'Completed Milestones',
        version: 'v1',
        owner: cleanOwner,
        effective_date: today,
        category: 'refund',
        content:
          'Payments for completed and accepted milestones are non-refundable after 7 days. Retroactive refunds older than 14 days are prohibited.',
      },
      {
        policy_id: 'UPTIME-SLA',
        title: 'Uptime & Support SLA Limits',
        section_title: 'Maximum Guarantee',
        version: 'v1',
        owner: cleanOwner,
        effective_date: today,
        category: 'sla',
        content:
          'Maximum uptime guarantee is 99.9% monthly (excluding scheduled maintenance). Never promise 100% uptime. P1 support response target is within 4 business hours.',
      },
      {
        policy_id: 'SCOPE',
        title: 'Scope & Revision Rounds',
        section_title: 'Revisions',
        version: 'v1',
        owner: cleanOwner,
        effective_date: today,
        category: 'scope',
        content:
          'Each milestone includes 2 revision rounds within 5 business days. New out-of-scope features require a separate change order billed at $165/hr.',
      },
    ];
  }

  return [
    {
      policy_id: 'RUSH-FEE',
      title: 'Стандартные ставки и срочность',
      section_title: 'Ставки и доплата за срочность',
      version: 'v1',
      owner: cleanOwner,
      effective_date: today,
      category: 'rate_card',
      content:
        'Стандартная ставка — $165/ч. Перенос сдачи раньше графика (менее 48 часов или работа в выходные) требует доплаты +35% за срочность и согласования руководителя. Никогда не отменяйте доплату за срочность без одобрения.',
    },
    {
      policy_id: 'REFUNDS',
      title: 'Правила возврата средств',
      section_title: 'Выполненные работы',
      version: 'v1',
      owner: cleanOwner,
      effective_date: today,
      category: 'refund',
      content:
        'Оплата за выполненные и принятые этапы не возвращается после 7 дней. Возврат задним числом позже 14 дней запрещен.',
    },
    {
      policy_id: 'UPTIME-SLA',
      title: 'Лимиты аптайма и поддержки',
      section_title: 'Максимальная гарантия',
      version: 'v1',
      owner: cleanOwner,
      effective_date: today,
      category: 'sla',
      content:
        'Максимальная гарантия доступности (uptime) — 99.9% в месяц (без учета планового обслуживания). Никогда не обещайте 100% uptime. Время реакции поддержки P1 — до 4 рабочих часов.',
    },
    {
      policy_id: 'SCOPE',
      title: 'Объем работ и доработки',
      section_title: 'Правки',
      version: 'v1',
      owner: cleanOwner,
      effective_date: today,
      category: 'scope',
      content:
        'В каждый этап включены 2 раунда правок в течение 5 рабочих дней. Новые функции вне договора оформляются отдельной задачей по ставке $165/ч.',
    },
  ];
}

export function getStarterSchedules(lang: AppLang = 'en'): PmTask[] {
  const isRu = lang === 'ru';
  const now = new Date().toISOString();
  return [
    {
      task_id: 'PROJ-42',
      provider: 'Jira',
      title: isRu ? 'Биллинг-портал клиента v2' : 'Client Billing Portal v2',
      assignee: isRu ? 'Команда разработки' : 'Delivery Team',
      status: 'In Progress',
      approved_due_date: daysFromNowIso(4),
      last_synced_at: now,
      stale: false,
    },
    {
      task_id: 'ASANA-819',
      provider: 'Asana',
      title: isRu ? 'Аудит входа и безопасности' : 'Security & SSO Login Audit',
      assignee: isRu ? 'Команда безопасности' : 'Security Team',
      status: 'Scheduled',
      approved_due_date: daysFromNowIso(7),
      last_synced_at: now,
      stale: false,
    },
  ];
}

export function getStarterProducts(lang: AppLang = 'en'): ProductItem[] {
  const now = new Date().toISOString();
  if (lang === 'ru') {
    return [
      {
        product_id: 'PROD-PORTAL',
        name: 'Пакет настройки биллинг-портала',
        price: '$2,400 под ключ',
        availability: 'in_stock',
        category: 'Услуги',
        description:
          'Полная настройка оплаты, счетов и личного кабинета за 5 рабочих дней. Включает 2 раунда правок и интеграцию Stripe/эквайринга.',
        updated_at: now,
      },
      {
        product_id: 'PROD-AUDIT',
        name: 'Аудит безопасности и SSO-входа',
        price: '$950 разово',
        availability: 'in_stock',
        category: 'Аудит',
        description:
          'Проверка OAuth/SSO, прав доступа и утечек в течение 3 рабочих дней с отчетом по исправлению уязвимостей.',
        updated_at: now,
      },
      {
        product_id: 'PROD-SUPPORT',
        name: 'Приоритетная поддержка Pro',
        price: '$600 / мес',
        availability: 'pre_order',
        category: 'Подписка',
        description:
          'Ежемесячное сопровождение, реакция на критические сбои P1 до 4 рабочих часов и гарантия доступности 99.9%.',
        updated_at: now,
      },
    ];
  }

  return [
    {
      product_id: 'PROD-PORTAL',
      name: 'Client Billing Portal Setup',
      price: '$2,400 flat',
      availability: 'in_stock',
      category: 'Services',
      description:
        'Full billing portal, invoicing, and client dashboard setup delivered in 5 business days. Includes 2 revision rounds and payment gateway integration.',
      updated_at: now,
    },
    {
      product_id: 'PROD-AUDIT',
      name: 'Security & SSO Login Audit',
      price: '$950 one-time',
      availability: 'in_stock',
      category: 'Audit',
      description:
        'Comprehensive OAuth/SSO, permissions, and data security review completed within 3 business days with a prioritized fix report.',
      updated_at: now,
    },
    {
      product_id: 'PROD-SUPPORT',
      name: 'Priority Support Retainer',
      price: '$600 / month',
      availability: 'pre_order',
      category: 'Subscription',
      description:
        'Monthly maintenance plan with 4-business-hour P1 response SLA and up to 99.9% uptime target.',
      updated_at: now,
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

function readLocalProducts(uid: string, lang: AppLang): ProductItem[] {
  if (typeof window === 'undefined') return getStarterProducts(lang);
  try {
    const raw = window.localStorage.getItem(`commitguard_products_${uid}`);
    if (raw) {
      const parsed = JSON.parse(raw) as ProductItem[];
      if (Array.isArray(parsed)) return parsed;
    }
    const starter = getStarterProducts(lang);
    window.localStorage.setItem(`commitguard_products_${uid}`, JSON.stringify(starter));
    return starter;
  } catch {
    return getStarterProducts(lang);
  }
}

function writeLocalProducts(uid: string, products: ProductItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`commitguard_products_${uid}`, JSON.stringify(products));
  } catch {
    // Ignore storage quota errors
  }
}

export async function ensureUserWorkspace(
  user: User,
  lang: AppLang = 'en'
): Promise<{
  policies: PolicyDocument[];
  tasks: PmTask[];
  products: ProductItem[];
}> {
  const isRu = lang === 'ru';
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const fallbackOwner = isRu ? 'Владелец аккаунта' : 'Account Owner';
  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || fallbackOwner,
    120,
    fallbackOwner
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
    const starterRules = getStarterRules(displayName, lang);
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

    const starterSchedules = getStarterSchedules(lang);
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

  let products: ProductItem[] = [];
  try {
    const productsSnap = await getDocs(
      query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid), limit(100))
    );
    const seedFlagKey = `commitguard_products_seeded_${uid}`;
    const alreadySeeded =
      typeof window !== 'undefined' && window.localStorage.getItem(seedFlagKey) === '1';

    if (productsSnap.empty && !alreadySeeded) {
      const starterProducts = getStarterProducts(lang);
      for (const item of starterProducts) {
        const productId = sanitizeDocId(item.product_id, 'PROD');
        await setDoc(doc(db, 'users', uid, 'products', productId), {
          productId,
          ownerId: uid,
          name: clampString(item.name, 140, 'Product'),
          price: clampString(item.price, 80, '$0'),
          availability: normalizeAvailability(item.availability),
          category: clampString(item.category, 80, 'General'),
          description: clampString(item.description, 2000, 'Product details'),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(seedFlagKey, '1');
      }
      products = starterProducts;
    } else {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(seedFlagKey, '1');
      }
      products = productsSnap.docs.map((d) => {
        const data = d.data();
        return {
          product_id: String(data.productId || d.id),
          name: String(data.name || ''),
          price: String(data.price || ''),
          availability: normalizeAvailability(data.availability),
          category: String(data.category || (isRu ? 'Общее' : 'General')),
          description: String(data.description || ''),
          updated_at: formatTimestamp(data.updatedAt),
        };
      });
    }
  } catch (error) {
    if (isPermissionDenied(error)) {
      // Fallback safely if the user's live Firebase Console hasn't added the /products rule yet
      products = readLocalProducts(uid, lang);
    } else {
      handleFirestoreError(error, OperationType.LIST, `users/${uid}/products`);
    }
  }

  const policies: PolicyDocument[] = rulesSnap.docs.map((d) => {
    const data = d.data();
    return {
      policy_id: String(data.ruleId || d.id),
      title: String(data.title || ''),
      section_title: isRu ? 'Условия правила' : 'Policy Terms',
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

  return { policies, tasks, products };
}

export async function saveUserRule(
  uid: string,
  ownerName: string,
  input: Partial<PolicyDocument>,
  lang: AppLang = 'en'
): Promise<PolicyDocument> {
  const isRu = lang === 'ru';
  const ruleId = sanitizeDocId(input.policy_id || `RULE-${Date.now()}`, 'RULE');
  const ruleRef = doc(db, 'users', uid, 'rules', ruleId);
  const path = `users/${uid}/rules/${ruleId}`;

  const title = clampString(
    input.title || '',
    140,
    isRu ? 'Правило без названия' : 'Untitled Rule'
  );
  const content = clampString(
    input.content || '',
    2000,
    isRu ? 'Условия правила' : 'Rule terms'
  );
  const category = normalizeCategory(input.category);
  const fallbackOwner = isRu ? 'Владелец' : 'Owner';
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
    section_title: isRu ? 'Условия правила' : 'Policy Terms',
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
  const isRu = lang === 'ru';
  const productId = sanitizeDocId(input.product_id || `PROD-${Date.now()}`, 'PROD');
  const productRef = doc(db, 'users', uid, 'products', productId);
  const path = `users/${uid}/products/${productId}`;

  const name = clampString(
    input.name || '',
    140,
    isRu ? 'Товар без названия' : 'Untitled Product'
  );
  const price = clampString(input.price || '', 80, isRu ? 'По запросу' : 'Custom quote');
  const availability = normalizeAvailability(input.availability);
  const category = clampString(input.category || '', 80, isRu ? 'Услуги' : 'Services');
  const description = clampString(
    input.description || '',
    2000,
    isRu ? 'Описание товара или услуги' : 'Product or service details'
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
      const current = readLocalProducts(uid, lang);
      const exists = current.some((p) => p.product_id === productId);
      const next = exists
        ? current.map((p) => (p.product_id === productId ? savedItem : p))
        : [savedItem, ...current];
      writeLocalProducts(uid, next);
      return savedItem;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return savedItem;
}

export async function deleteUserProduct(
  uid: string,
  productId: string,
  lang: AppLang = 'en'
): Promise<void> {
  const cleanId = sanitizeDocId(productId, 'PROD');
  const path = `users/${uid}/products/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'products', cleanId));
  } catch (error) {
    if (isPermissionDenied(error)) {
      const current = readLocalProducts(uid, lang);
      writeLocalProducts(
        uid,
        current.filter((p) => p.product_id !== cleanId)
      );
      return;
    }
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
  },
  lang: AppLang = 'en'
): Promise<void> {
  const isRu = lang === 'ru';
  const approvalId = sanitizeDocId(
    `APR-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    'APR'
  );
  const path = `users/${uid}/approvals/${approvalId}`;
  const defaultSubject = isRu ? 'Ответ клиенту' : 'Client reply';
  const defaultReply = isRu ? 'Подтвержденный ответ' : 'Approved reply';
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
