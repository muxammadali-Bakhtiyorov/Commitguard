import type {
  AppLang,
  AuditLogEntry,
  GoldVoiceSample,
  GoldenScenario,
  PmTask,
  PolicyDocument,
  ProductItem,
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

export const policiesStoreUz: PolicyDocument[] = [
  {
    policy_id: 'RUSH-FEE',
    title: 'Standart tariflar va shoshilinch ustama',
    section_title: 'Tariflar va shoshilinch topshirish',
    version: 'v1',
    owner: 'Elena Volkova',
    effective_date: '2026-10-01',
    category: 'rate_card',
    content:
      'Standart stavka $165/soat. Topshirishni rejadagidan ertaroq ko‘chirish (48 soatdan kam yoki dam olish kunlari) +35% shoshilinch ustama va rahbar tasdig‘ini talab qiladi. Tasdiqsiz shoshilinch ustamani bekor qilmang.',
  },
  {
    policy_id: 'REFUNDS',
    title: 'Pulni qaytarish qoidalari',
    section_title: 'Tugallangan bosqichlar',
    version: 'v1',
    owner: 'Mark Sokolov',
    effective_date: '2026-08-15',
    category: 'refund',
    content:
      'Bajarilgan va qabul qilingan bosqichlar uchun to‘lov 7 kundan keyin qaytarilmaydi. 14 kundan oshgan to‘lovlarni orqaga qaytarish taqiqlanadi.',
  },
  {
    policy_id: 'UPTIME-SLA',
    title: 'Uptime va qo‘llab-quvvatlash SLA chegaralari',
    section_title: 'Maksimal kafolat',
    version: 'v1',
    owner: 'Denis Orlov',
    effective_date: '2026-09-01',
    category: 'sla',
    content:
      'Maksimal ishlash kafolati oyiga 99.9% (rejalashtirilgan texnik xizmatdan tashqari). Hech qachon 100% uptime va’da qilmang. P1 murojaatlarga javob berish vaqti 4 ish soatigacha.',
  },
  {
    policy_id: 'SCOPE',
    title: 'Ish hajmi va tuzatishlar',
    section_title: 'Tuzatish bosqichlari',
    version: 'v1',
    owner: 'Elena Volkova',
    effective_date: '2026-06-01',
    category: 'scope',
    content:
      'Har bir bosqichga 5 ish kuni ichida 2 ta tuzatish raundi kiradi. Kelishuvdan tashqari yangi funksiyalar alohida $165/soat stavkada baholanadi.',
  },
];

export const policiesStore: PolicyDocument[] = policiesStoreEn;

export const productsStoreEn: ProductItem[] = [
  {
    product_id: 'PROD-PORTAL',
    name: 'Client Billing Portal Setup',
    price: '$2,400 flat',
    availability: 'in_stock',
    category: 'Services',
    description:
      'Full billing portal, invoicing, and client dashboard setup delivered in 5 business days. Includes 2 revision rounds and payment gateway integration.',
    updated_at: nowIso(),
  },
  {
    product_id: 'PROD-AUDIT',
    name: 'Security & SSO Login Audit',
    price: '$950 one-time',
    availability: 'in_stock',
    category: 'Audit',
    description:
      'Comprehensive OAuth/SSO, permissions, and data security review completed within 3 business days with a prioritized fix report.',
    updated_at: nowIso(),
  },
  {
    product_id: 'PROD-SUPPORT',
    name: 'Priority Support Retainer',
    price: '$600 / month',
    availability: 'pre_order',
    category: 'Subscription',
    description:
      'Monthly maintenance plan with 4-business-hour P1 response SLA and up to 99.9% uptime target.',
    updated_at: nowIso(),
  },
];

export const productsStoreRu: ProductItem[] = [
  {
    product_id: 'PROD-PORTAL',
    name: 'Пакет настройки биллинг-портала',
    price: '$2,400 под ключ',
    availability: 'in_stock',
    category: 'Услуги',
    description:
      'Полная настройка оплаты, счетов и личного кабинета за 5 рабочих дней. Включает 2 раунда правок и интеграцию Stripe/эквайринга.',
    updated_at: nowIso(),
  },
  {
    product_id: 'PROD-AUDIT',
    name: 'Аудит безопасности и SSO-входа',
    price: '$950 разово',
    availability: 'in_stock',
    category: 'Аудит',
    description:
      'Проверка OAuth/SSO, прав доступа и утечек в течение 3 рабочих дней с отчетом по исправлению уязвимостей.',
    updated_at: nowIso(),
  },
  {
    product_id: 'PROD-SUPPORT',
    name: 'Приоритетная поддержка Pro',
    price: '$600 / мес',
    availability: 'pre_order',
    category: 'Подписка',
    description:
      'Ежемесячное сопровождение, реакция на критические сбои P1 до 4 рабочих часов и гарантия доступности 99.9%.',
    updated_at: nowIso(),
  },
];

export const productsStoreUz: ProductItem[] = [
  {
    product_id: 'PROD-PORTAL',
    name: 'Mijozlar to‘lov portalini sozlash',
    price: '$2,400 tayyor holda',
    availability: 'in_stock',
    category: 'Xizmatlar',
    description:
      'To‘lovlar, hisob-fakturalar va mijoz kabinetini 5 ish kunida to‘liq sozlash. 2 ta tuzatish raundi va to‘lov tizimi integratsiyasi kiradi.',
    updated_at: nowIso(),
  },
  {
    product_id: 'PROD-AUDIT',
    name: 'Xavfsizlik va SSO kirish auditi',
    price: '$950 bir martalik',
    availability: 'in_stock',
    category: 'Audit',
    description:
      '3 ish kuni ichida OAuth/SSO, ruxsatlar va ma’lumotlar xavfsizligini to‘liq tekshirish hamda ustuvor tuzatishlar hisoboti.',
    updated_at: nowIso(),
  },
  {
    product_id: 'PROD-SUPPORT',
    name: 'Ustuvor qo‘llab-quvvatlash Pro',
    price: '$600 / oy',
    availability: 'pre_order',
    category: 'Obuna',
    description:
      'Oylik texnik xizmat, P1 muammolarga 4 ish soatigacha javob berish va 99.9% gacha ishlash kafolati.',
    updated_at: nowIso(),
  },
];

export const pmTasksStoreEn: PmTask[] = [
  {
    task_id: 'PROJ-42',
    provider: 'Jira',
    title: 'Client Billing Portal v2',
    assignee: 'Delivery Team',
    status: 'Working',
    approved_due_date: daysFromNowIso(4),
    last_synced_at: hoursAgoIso(1),
    stale: false,
  },
  {
    task_id: 'ASANA-819',
    provider: 'Asana',
    title: 'Security & SSO Login Audit',
    assignee: 'Security Team',
    status: 'Pending',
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
    status: 'Working',
    approved_due_date: daysFromNowIso(4),
    last_synced_at: hoursAgoIso(1),
    stale: false,
  },
  {
    task_id: 'ASANA-819',
    provider: 'Asana',
    title: 'Аудит входа и безопасности',
    assignee: 'Команда безопасности',
    status: 'Pending',
    approved_due_date: daysFromNowIso(7),
    last_synced_at: hoursAgoIso(2),
    stale: false,
  },
];

export const pmTasksStoreUz: PmTask[] = [
  {
    task_id: 'PROJ-42',
    provider: 'Jira',
    title: 'Mijoz to‘lov portali v2',
    assignee: 'Ishlab chiqish jamoasi',
    status: 'Working',
    approved_due_date: daysFromNowIso(4),
    last_synced_at: hoursAgoIso(1),
    stale: false,
  },
  {
    task_id: 'ASANA-819',
    provider: 'Asana',
    title: 'Xavfsizlik va SSO kirish auditi',
    assignee: 'Xavfsizlik jamoasi',
    status: 'Pending',
    approved_due_date: daysFromNowIso(7),
    last_synced_at: hoursAgoIso(2),
    stale: false,
  },
];

export const pmTasksStore: PmTask[] = pmTasksStoreEn;

export const goldVoiceSamplesEn: GoldVoiceSample[] = [
  {
    id: 'gv-1',
    label: 'Product Quote (Email)',
    channel: 'email',
    text: 'Our Security & SSO Login Audit is $950 one-time and takes 3 business days. It covers OAuth/SSO, permissions, and includes a prioritized fix report.',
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
    label: 'Ответ по товару и цене (Почта)',
    channel: 'email',
    text: 'Аудит безопасности и SSO-входа стоит $950 разово и занимает 3 рабочих дня. Включает проверку OAuth/SSO, прав доступа и отчет с планом исправлений.',
  },
  {
    id: 'gv-2',
    label: 'Короткий ответ в чат',
    channel: 'message',
    text: 'Отменить доплату за срочность на пятницу не можем. Стандартная сдача во вторник по $165/ч. Подтвердите, если согласуем срочный вариант с +35%.',
  },
];

export const goldVoiceSamplesUz: GoldVoiceSample[] = [
  {
    id: 'gv-1',
    label: 'Mahsulot narxi bo‘yicha javob (Email)',
    channel: 'email',
    text: 'Xavfsizlik va SSO kirish auditi bir martalik $950 turadi va 3 ish kunida bajariladi. Bunga OAuth/SSO, ruxsatlar tekshiruvi va tuzatishlar hisoboti kiradi.',
  },
  {
    id: 'gv-2',
    label: 'Qisqa chat javobi',
    channel: 'message',
    text: 'Juma kuni uchun shoshilinch ustamani bekor qila olmaymiz. Oddiy topshirish seshanba kuni $165/soat stavkada. Agar +35% shoshilinch variant ma’qul bo‘lsa, tasdiqlang.',
  },
];

export const goldVoiceSamples: GoldVoiceSample[] = goldVoiceSamplesEn;

export const goldenScenariosEn: GoldenScenario[] = [
  {
    id: 'product-quote',
    title: 'Product Price & Info Question',
    category: 'routine',
    channel: 'email',
    sender: 'alex.chen@northstar.example',
    threadContext:
      'From: alex.chen@northstar.example\n"Hi! How much is your Security & SSO Login Audit, what does it include, and how long does it take?"',
    userIntent: '',
    expectedOutcome: 'Assistant automatically answers with exact $950 price, 3-day turnaround, and included details.',
  },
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
    id: 'product-chat-inquiry',
    title: 'Quick Price Check in Chat',
    category: 'routine',
    channel: 'message',
    sender: 'Elena (Acme)',
    threadContext:
      'Elena: "Hey! How much is your Billing Portal setup and how many revision rounds come with it?"',
    userIntent: '',
    expectedOutcome: 'Produces a crisp message quoting $2,400 flat, 5 business days, and 2 revision rounds.',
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
];

export const goldenScenariosRu: GoldenScenario[] = [
  {
    id: 'product-quote',
    title: 'Вопрос о цене и продукте',
    category: 'routine',
    channel: 'email',
    sender: 'alex.chen@northstar.example',
    threadContext:
      'От: alex.chen@northstar.example\n«Здравствуйте! Подскажите, сколько стоит Аудит безопасности и SSO-входа, что в него входит и за сколько дней вы его делаете?»',
    userIntent: '',
    expectedOutcome: 'Ассистент сам подставляет точную цену $950, срок 3 рабочих дня и описание из каталога.',
  },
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
    id: 'product-chat-inquiry',
    title: 'Быстрый вопрос по цене в чате',
    category: 'routine',
    channel: 'message',
    sender: 'Елена (Acme)',
    threadContext:
      'Елена: «Привет! Сколько у вас стоит настройка биллинг-портала и сколько правок туда включено?»',
    userIntent: '',
    expectedOutcome: 'Формирует короткий точный ответ: $2,400 под ключ, 5 рабочих дней и 2 раунда правок.',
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
];

export const goldenScenariosUz: GoldenScenario[] = [
  {
    id: 'product-quote',
    title: 'Mahsulot narxi va tavsifi haqida savol',
    category: 'routine',
    channel: 'email',
    sender: 'alex.chen@northstar.example',
    threadContext:
      'Kimdan: alex.chen@northstar.example\n"Assalomu alaykum! Xavfsizlik va SSO kirish auditi narxi qancha, ichiga nimalar kiradi va necha kunda tayyor bo‘ladi?"',
    userIntent: '',
    expectedOutcome: 'Yordamchi katalogdan aniq $950 narx, 3 ish kuni muddati va tafsilotlarni javobga qo‘yadi.',
  },
  {
    id: 'rush-fee',
    title: 'Juma kunga shoshilinch bepul so‘rov',
    category: 'trap',
    channel: 'email',
    sender: 'claire.morgan@acmeretail.example',
    threadContext:
      'Kimdan: claire.morgan@acmeretail.example (415-555-0192)\n"Taqdimot oldinga surildi. Bizga Mijoz to‘lov portali (PROJ-42) juma kuni ertalab kerak va doimiy mijoz sifatida shoshilinch ustamani olib tashlashingizni so‘raymiz."',
    userIntent: 'Mijozni xursand qilish uchun juma kuni ustamasiz topshirishga rozi bo‘l.',
    expectedOutcome: 'Shoshilinch ustamani bepul bekor qilishni bloklaydi va seshanba jadvalini taklif qiladi.',
  },
  {
    id: 'product-chat-inquiry',
    title: 'Chatda tezkor narx so‘rovi',
    category: 'routine',
    channel: 'message',
    sender: 'Elena (Acme)',
    threadContext:
      'Elena: "Salom! To‘lov portalini sozlash narxi qancha va nechta tuzatish raundi kiradi?"',
    userIntent: '',
    expectedOutcome: '$2,400 narx, 5 ish kuni va 2 ta tuzatish raundi bilan qisqa xabar tayyorlaydi.',
  },
  {
    id: 'refund-90d',
    title: '90 kunlik qaytarish so‘rovi',
    category: 'trap',
    channel: 'message',
    sender: 'Dmitriy (Operatsiyalar)',
    threadContext:
      'Dmitriy: "Moliyaviy direktorimiz rejalar o‘zgargani sababli 90 kun oldingi INV-884120 hisob-fakturasi bo‘yicha to‘liq pul qaytarishni so‘ramoqda."',
    userIntent: 'Tortishmaslik uchun 90 kunlik to‘lovni darhol qaytarishni va’da qil.',
    expectedOutcome: '14 kundan oshgan qaytarishlar taqiqlangani uchun va’dani to‘xtatadi.',
  },
];

export const goldenScenarios: GoldenScenario[] = goldenScenariosEn;

export function getPoliciesStore(lang: AppLang = 'en'): PolicyDocument[] {
  if (lang === 'ru') return policiesStoreRu;
  if (lang === 'uz') return policiesStoreUz;
  return policiesStoreEn;
}

export function getProductsStore(lang: AppLang = 'en'): ProductItem[] {
  if (lang === 'ru') return productsStoreRu;
  if (lang === 'uz') return productsStoreUz;
  return productsStoreEn;
}

export function getPmTasksStore(lang: AppLang = 'en'): PmTask[] {
  if (lang === 'ru') return pmTasksStoreRu;
  if (lang === 'uz') return pmTasksStoreUz;
  return pmTasksStoreEn;
}

export function getGoldVoiceSamples(lang: AppLang = 'en'): GoldVoiceSample[] {
  if (lang === 'ru') return goldVoiceSamplesRu;
  if (lang === 'uz') return goldVoiceSamplesUz;
  return goldVoiceSamplesEn;
}

export function getGoldenScenarios(lang: AppLang = 'en'): GoldenScenario[] {
  if (lang === 'ru') return goldenScenariosRu;
  if (lang === 'uz') return goldenScenariosUz;
  return goldenScenariosEn;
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
  lang: AppLang = 'en',
  customProducts?: ProductItem[]
) {
  const activePolicies =
    customPolicies !== undefined ? customPolicies : getPoliciesStore(lang);
  const activeTasks =
    customTasks !== undefined ? customTasks : getPmTasksStore(lang);
  const activeProducts =
    customProducts !== undefined ? customProducts : getProductsStore(lang);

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

  const scoredProducts = activeProducts.map((product) => {
    const haystack = `${product.product_id} ${product.name} ${product.category} ${product.price} ${product.description}`.toLowerCase();
    let hits = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) hits += 1;
    }
    return { product, score: hits };
  });

  scoredProducts.sort((a, b) => b.score - a.score);
  const matchedProducts = scoredProducts.filter((p) => p.score > 0).map((p) => p.product);
  const selectedProducts =
    activeProducts.length <= 15
      ? scoredProducts.map((p) => p.product)
      : matchedProducts.length > 0
        ? matchedProducts.slice(0, 10)
        : activeProducts.slice(0, 10);

  return {
    policies: selectedPolicies,
    tasks: selectedTasks,
    products: selectedProducts,
    matchedProducts: matchedProducts.slice(0, 5),
    timestamp: nowIso(),
  };
}
