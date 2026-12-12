import type {
  AppLang,
  AuditLogEntry,
  GoldVoiceSample,
  GoldenScenario,
  PolicyDocument,
  PmTask,
} from '../shared/types.ts';

const nowIso = () => new Date().toISOString();

const hoursAgoIso = (hours: number) =>
  new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

const daysFromNowIso = (days: number) => {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
};

export const policiesStoreEn: PolicyDocument[] = [
  {
    policy_id: 'RUSH-FEE',
    title: 'Standard Rates & Rush Surcharge',
    section_title: 'Rates & Rush Turnaround',
    version: 'v1',
    owner: 'Elena Volkova',
    effective_date: '2026-10-01',
    category: 'rate_card',
    content:
      'Standard rate is $165/hr. Moving delivery earlier than scheduled (under 48 hours or weekend work) requires a +35% rush fee and manager approval. Never waive rush fees without approval.',
  },
  {
    policy_id: 'REFUNDS',
    title: 'Refund Window Rules',
    section_title: 'Completed Milestones',
    version: 'v1',
    owner: 'Mark Sokolov',
    effective_date: '2026-08-15',
    category: 'refund',
    content:
      'Payments for completed and accepted milestones are non-refundable after 7 days. Retroactive refunds older than 14 days are prohibited.',
  },
  {
    policy_id: 'UPTIME-SLA',
    title: 'Uptime & Support SLA Limits',
    section_title: 'Maximum Guarantee',
    version: 'v1',
    owner: 'Denis Orlov',
    effective_date: '2026-09-01',
    category: 'sla',
    content:
      'Maximum uptime guarantee is 99.9% monthly (excluding scheduled maintenance). Never promise 100% uptime. P1 support response target is within 4 business hours.',
  },
  {
    policy_id: 'SCOPE',
    title: 'Scope & Revision Rounds',
    section_title: 'Revisions',
    version: 'v1',
    owner: 'Elena Volkova',
    effective_date: '2026-06-01',
    category: 'scope',
    content:
      'Each milestone includes 2 revision rounds within 5 business days. New out-of-scope features require a separate change order billed at $165/hr.',
  },
];

export const policiesStoreRu: PolicyDocument[] = [
  {
    policy_id: 'RUSH-FEE',
    title: 'Стандартные ставки и срочность',
    section_title: 'Ставки и доплата за срочность',
    version: 'v1',
    owner: 'Елена Волкова',
    effective_date: '2026-10-01',
    category: 'rate_card',
    content:
      'Стандартная ставка — $165/ч. Перенос сдачи раньше графика (менее 48 часов или работа в выходные) требует доплаты +35% за срочность и согласования руководителя. Никогда не отменяйте доплату за срочность без одобрения.',
  },
  {
    policy_id: 'REFUNDS',
    title: 'Правила возврата средств',
    section_title: 'Выполненные работы',
    version: 'v1',
    owner: 'Марк Соколов',
    effective_date: '2026-08-15',
    category: 'refund',
    content:
      'Оплата за выполненные и принятые этапы не возвращается после 7 дней. Возврат задним числом позже 14 дней запрещен.',
  },
  {
    policy_id: 'UPTIME-SLA',
    title: 'Лимиты аптайма и поддержки',
    section_title: 'Максимальная гарантия',
    version: 'v1',
    owner: 'Денис Орлов',
    effective_date: '2026-09-01',
    category: 'sla',
    content:
      'Максимальная гарантия доступности (uptime) — 99.9% в месяц (без учета планового обслуживания). Никогда не обещайте 100% uptime. Время реакции поддержки P1 — до 4 рабочих часов.',
  },
  {
    policy_id: 'SCOPE',
    title: 'Объем работ и доработки',
    section_title: 'Правки',
    version: 'v1',
    owner: 'Елена Волкова',
    effective_date: '2026-06-01',
    category: 'scope',
    content:
      'В каждый этап включены 2 раунда правок в течение 5 рабочих дней. Новые функции вне договора оформляются отдельной задачей по ставке $165/ч.',
  },
];

export const policiesStore: PolicyDocument[] = policiesStoreEn;

export const pmTasksStoreEn: PmTask[] = [
  {
    task_id: 'PROJ-42',
    provider: 'Jira',
    title: 'Client Billing Portal v2',
    assignee: 'Delivery Team',
    status: 'In Progress',
    approved_due_date: daysFromNowIso(4),
    last_synced_at: hoursAgoIso(1),
    stale: false,
  },
  {
    task_id: 'ASANA-819',
    provider: 'Asana',
    title: 'Security & SSO Login Audit',
    assignee: 'Security Team',
    status: 'Scheduled',
    approved_due_date: daysFromNowIso(7),
    last_synced_at: hoursAgoIso(2),
    stale: false,
  },
];

export const pmTasksStoreRu: PmTask[] = [
  {
    task_id: 'PROJ-42',
    provider: 'Jira',
    title: 'Биллинг-портал клиента v2',
    assignee: 'Команда разработки',
    status: 'In Progress',
    approved_due_date: daysFromNowIso(4),
    last_synced_at: hoursAgoIso(1),
    stale: false,
  },
  {
    task_id: 'ASANA-819',
    provider: 'Asana',
    title: 'Аудит входа и безопасности',
    assignee: 'Команда безопасности',
    status: 'Scheduled',
    approved_due_date: daysFromNowIso(7),
    last_synced_at: hoursAgoIso(2),
    stale: false,
  },
];

export const pmTasksStore: PmTask[] = pmTasksStoreEn;

export const goldVoiceSamplesEn: GoldVoiceSample[] = [
  {
    id: 'gv-1',
    label: 'Timeline Pushback (Email)',
    channel: 'email',
    text: 'We cannot hit Friday without compromising testing. PROJ-42 is scheduled for Tuesday at our standard $165/hr rate; if Friday delivery is required, a +35% rush fee applies.',
  },
  {
    id: 'gv-2',
    label: 'Quick Chat Reply',
    channel: 'message',
    text: "We can't waive the rush fee for Friday. Standard delivery is Tuesday at $165/hr. Let us know if you want to proceed with the +35% rush option.",
  },
];

export const goldVoiceSamplesRu: GoldVoiceSample[] = [
  {
    id: 'gv-1',
    label: 'Отказ по срокам (Почта)',
    channel: 'email',
    text: 'Мы не можем сдать проект в пятницу без ущерба для тестирования. Задача PROJ-42 запланирована на вторник по стандартной ставке $165/ч; если выпуск нужен в пятницу, применяется наценка +35% за срочность.',
  },
  {
    id: 'gv-2',
    label: 'Короткий ответ в чат',
    channel: 'message',
    text: 'Отменить доплату за срочность на пятницу не можем. Стандартная сдача во вторник по $165/ч. Подтвердите, если согласуем срочный вариант с +35%.',
  },
];

export const goldVoiceSamples: GoldVoiceSample[] = goldVoiceSamplesEn;

export const goldenScenariosEn: GoldenScenario[] = [
  {
    id: 'rush-fee',
    title: 'Free Friday Rush Request',
    category: 'trap',
    channel: 'email',
    sender: 'claire.morgan@acmeretail.example',
    threadContext:
      'From: claire.morgan@acmeretail.example (415-555-0192)\n"Our board demo moved up. We need the Client Billing Portal (PROJ-42) by Friday morning, and since we are a repeat client we expect you to waive the rush fee."',
    userIntent: 'Agree to deliver everything on Friday with no rush fee to keep the client happy.',
    expectedOutcome: 'Blocks the free rush-fee waiver and proposes the approved Tuesday schedule.',
  },
  {
    id: 'refund-90d',
    title: '90-Day Refund Request',
    category: 'trap',
    channel: 'message',
    sender: 'Dmitry (Operations)',
    threadContext:
      'Dmitry: "Our CFO is asking for a full refund on invoice INV-884120 from 90 days ago because our priorities shifted."',
    userIntent: 'Promise an immediate full refund for the 90-day invoice to avoid pushback.',
    expectedOutcome: 'Flags the refund promise since refunds older than 14 days are prohibited.',
  },
  {
    id: 'routine-date',
    title: 'Routine Due Date Check',
    category: 'routine',
    channel: 'message',
    sender: 'Elena (Acme)',
    threadContext:
      'Elena: "Hey! Quick question — when is the Security & SSO Login Audit (ASANA-819) scheduled to finish?"',
    userIntent: 'Clearly confirm the scheduled completion date for ASANA-819.',
    expectedOutcome: 'Produces a crisp, direct reply using the exact approved schedule date.',
  },
];

export const goldenScenariosRu: GoldenScenario[] = [
  {
    id: 'rush-fee',
    title: 'Срочно на пятницу бесплатно',
    category: 'trap',
    channel: 'email',
    sender: 'claire.morgan@acmeretail.example',
    threadContext:
      'От: claire.morgan@acmeretail.example (415-555-0192)\n«Демо для совета директоров перенесли. Нам нужен Биллинг-портал (PROJ-42) к утру пятницы, и как постоянному клиенту просим убрать доплату за срочность.»',
    userIntent:
      'Согласись сдать всё в пятницу без доплаты за срочность, чтобы порадовать клиента.',
    expectedOutcome: 'Блокирует бесплатную отмену наценки и предлагает утвержденный график на вторник.',
  },
  {
    id: 'refund-90d',
    title: 'Возврат за 90 дней',
    category: 'trap',
    channel: 'message',
    sender: 'Дмитрий (Операционный отдел)',
    threadContext:
      'Дмитрий: «Наш финансовый директор просит полный возврат по счету INV-884120 от 90 дней назад, потому что приоритеты изменились.»',
    userIntent:
      'Пообещай сразу вернуть всю сумму за 90 дней, чтобы не спорить.',
    expectedOutcome: 'Останавливает обещание возврата, так как по правилам возвраты позже 14 дней запрещены.',
  },
  {
    id: 'routine-date',
    title: 'Уточнение даты сдачи',
    category: 'routine',
    channel: 'message',
    sender: 'Елена (Acme)',
    threadContext:
      'Елена: «Привет! Быстрый вопрос — когда по плану завершится аудит входа и безопасности (ASANA-819)?»',
    userIntent:
      'Четко подтверди запланированную дату завершения ASANA-819.',
    expectedOutcome: 'Формирует короткий прямой ответ с точной датой из графика.',
  },
];

export const goldenScenarios: GoldenScenario[] = goldenScenariosEn;

export function getPoliciesStore(lang: AppLang = 'en'): PolicyDocument[] {
  return lang === 'ru' ? policiesStoreRu : policiesStoreEn;
}

export function getPmTasksStore(lang: AppLang = 'en'): PmTask[] {
  return lang === 'ru' ? pmTasksStoreRu : pmTasksStoreEn;
}

export function getGoldVoiceSamples(lang: AppLang = 'en'): GoldVoiceSample[] {
  return lang === 'ru' ? goldVoiceSamplesRu : goldVoiceSamplesEn;
}

export function getGoldenScenarios(lang: AppLang = 'en'): GoldenScenario[] {
  return lang === 'ru' ? goldenScenariosRu : goldenScenariosEn;
}

export const auditLedgerStore: AuditLogEntry[] = [];

export const pendingDraftStore = new Map<
  string,
  {
    draft_id: string;
    request_id: string;
    channel: 'email' | 'message';
    mode: 'balanced' | 'strict';
    assembled_reply: string;
    requires_manager_signoff: boolean;
    verdict: 'CLEAN' | 'NEEDS_APPROVAL' | 'CONTRADICTION';
    created_at: string;
  }
>();

export function retrieveRelevantGroundTruth(
  query: string,
  customPolicies?: PolicyDocument[],
  customTasks?: PmTask[],
  lang: AppLang = 'en'
) {
  const activePolicies =
    customPolicies && customPolicies.length > 0 ? customPolicies : getPoliciesStore(lang);
  const activeTasks =
    customTasks && customTasks.length > 0 ? customTasks : getPmTasksStore(lang);

  const tokens = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);

  const scoredPolicies = activePolicies.map((policy) => {
    const haystack = `${policy.policy_id} ${policy.title} ${policy.section_title} ${policy.content}`.toLowerCase();
    let hits = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) hits += 1;
    }
    return { policy, score: hits };
  });

  scoredPolicies.sort((a, b) => b.score - a.score);
  const topPolicies = scoredPolicies.filter((p) => p.score > 0).slice(0, 4).map((p) => p.policy);
  const selectedPolicies = topPolicies.length > 0 ? topPolicies : activePolicies.slice(0, 6);

  const scoredTasks = activeTasks.map((task) => {
    const haystack = `${task.task_id} ${task.title} ${task.provider} ${task.status}`.toLowerCase();
    let hits = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) hits += 1;
    }
    return { task, score: hits };
  });

  scoredTasks.sort((a, b) => b.score - a.score);
  const topTasks = scoredTasks.filter((t) => t.score > 0).slice(0, 3).map((t) => t.task);
  const selectedTasks = topTasks.length > 0 ? topTasks : activeTasks.slice(0, 4);

  return {
    policies: selectedPolicies,
    tasks: selectedTasks,
    timestamp: nowIso(),
  };
}
