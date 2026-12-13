import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AppLang,
  BusinessProfile,
  ChannelId,
  ContradictionCheck,
  DraftResponsePayload,
  PmTask,
  PolicyDocument,
  ProductAvailability,
  ProductItem,
  ProjectStatus,
  ProposedCommitment,
  SuggestedProjectFromEmail,
  ToneProfile,
  UserNotice,
} from '../shared/types.ts';
import { rehydratePii, scrubPii } from './scrubber.ts';
import { runDeterministicSlopGate } from './slopGate.ts';
import {
  auditLedgerStore,
  getGoldVoiceSamples,
  pendingDraftStore,
  retrieveRelevantGroundTruth,
} from './store.ts';

function getGeminiClient(lang: AppLang): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error(
      lang === 'ru'
        ? 'GEMINI_API_KEY не настроен. Добавьте ключ Gemini API в настройках окружения.'
        : lang === 'uz'
          ? 'GEMINI_API_KEY sozlanmagan. Muhit sozlamalariga Gemini API kalitini qo‘shing.'
          : 'GEMINI_API_KEY is not configured. Add your Gemini API key in environment settings.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatAvailability(status: ProductAvailability, lang: AppLang): string {
  if (lang === 'ru') {
    if (status === 'in_stock') return 'В наличии / Доступно';
    if (status === 'pre_order') return 'Под заказ';
    if (status === 'custom_quote') return 'Цена по запросу';
    return 'Нет в наличии';
  }
  if (lang === 'uz') {
    if (status === 'in_stock') return 'Mavjud / Omborda bor';
    if (status === 'pre_order') return 'Buyurtma asosida';
    if (status === 'custom_quote') return 'Kelishilgan narxda';
    return 'Mavjud emas';
  }
  if (status === 'in_stock') return 'In Stock / Available';
  if (status === 'pre_order') return 'Pre-Order / Lead Time';
  if (status === 'custom_quote') return 'Custom Quote';
  return 'Out of Stock / Unavailable';
}

function formatBusinessProfileContext(profile: BusinessProfile | undefined, lang: AppLang): string {
  if (!profile) {
    return lang === 'ru'
      ? '(Профиль компании не заполнен.)'
      : lang === 'uz'
        ? '(Kompaniya profili hali to‘ldirilmagan.)'
        : '(Business profile has not been filled out yet.)';
  }

  const lines: string[] = [];
  if (profile.companyName?.trim()) lines.push(`Company Name: ${profile.companyName.trim()}`);
  if (profile.tagline?.trim()) lines.push(`Tagline: ${profile.tagline.trim()}`);
  if (profile.aboutText?.trim()) lines.push(`About Us: ${profile.aboutText.trim()}`);
  if (profile.servicesOverview?.trim()) lines.push(`Services & Workflow: ${profile.servicesOverview.trim()}`);
  if (profile.workingHours?.trim()) lines.push(`Working Hours: ${profile.workingHours.trim()}`);
  if (profile.contactInfo?.trim()) lines.push(`Contacts & Location: ${profile.contactInfo.trim()}`);
  if (profile.toneNotes?.trim()) lines.push(`Preferred Reply Tone & Sign-off: ${profile.toneNotes.trim()}`);

  if (lines.length === 0) {
    return lang === 'ru'
      ? '(Профиль компании пока пуст.)'
      : lang === 'uz'
        ? '(Kompaniya profili hozircha bo‘sh.)'
        : '(Business profile is currently empty.)';
  }
  return lines.join('\n');
}

function normalizeStatus(raw?: string): ProjectStatus {
  if (raw === 'Working' || raw === 'Done' || raw === 'Pending') return raw;
  return 'Pending';
}

interface DraftJsonResult {
  reply_needed: boolean;
  notice_kind: 'none' | 'info' | 'warning';
  notice_title: string;
  notice_summary: string;
  notice_details: string;
  bottom_line: string;
  body_paragraphs: string[];
  extracted_claims: Array<{ claim_text: string; source_doc_id: string }>;
  proposed_commitments: Array<{
    id: string;
    type: 'DEADLINE' | 'RATE' | 'DELIVERABLE' | 'GUARANTEE' | 'REFUND' | 'SCOPE';
    value: string;
    deadline_iso: string;
    source_doc_id: string;
    grounded: boolean;
    requires_approval: boolean;
  }>;
  unanswerable_gaps: string[];
  suggested_project: {
    detected: boolean;
    title: string;
    client_name: string;
    due_date: string;
    notes: string;
    recommended_status: 'Pending' | 'Working' | 'Done';
  };
  commissive_score: number;
  grounding_score: number;
}

interface JudgeJsonResult {
  verdict: 'CLEAN' | 'NEEDS_APPROVAL' | 'CONTRADICTION';
  severity: 'none' | 'low' | 'medium' | 'high';
  offending_span: string;
  cited_rule: string;
  explanation: string;
  safe_replacement: string;
}

export async function runCommitGuardPipeline(params: {
  channel: ChannelId;
  mode: 'balanced' | 'strict';
  tone: ToneProfile;
  lang?: AppLang;
  threadContext: string;
  userIntent: string;
  userId?: string;
  businessProfile?: BusinessProfile;
  policies?: PolicyDocument[];
  tasks?: PmTask[];
  products?: ProductItem[];
}): Promise<DraftResponsePayload> {
  const lang: AppLang = params.lang === 'ru' ? 'ru' : params.lang === 'uz' ? 'uz' : 'en';
  const isRu = lang === 'ru';
  const isUz = lang === 'uz';
  const ai = getGeminiClient(lang);

  // Stage 1: Local PII Scrubbing + Ground Truth Retrieval (Business Profile, Rules, Tasks & Product Catalog)
  const scrubResult = scrubPii(`${params.threadContext}\n\nINTENT: ${params.userIntent}`);
  const scrubbedThread = scrubPii(params.threadContext);
  const scrubbedIntent = scrubPii(params.userIntent);
  const tokenMap = { ...scrubbedThread.tokenMap, ...scrubbedIntent.tokenMap };

  const { policies, tasks, products } = retrieveRelevantGroundTruth(
    `${params.threadContext} ${params.userIntent}`,
    params.policies,
    params.tasks,
    lang,
    params.products
  );

  const businessContext = formatBusinessProfileContext(params.businessProfile, lang);

  const policyContext =
    policies.length > 0
      ? policies
          .map(
            (p) =>
              `[${p.policy_id} | ${p.version} | Owner: ${p.owner} | ${p.section_title}]\n${p.content}`
          )
          .join('\n\n')
      : isRu
        ? '(Пользовательские правила пока не добавлены.)'
        : isUz
          ? '(Foydalanuvchi qoidalari hali qo‘shilmagan.)'
          : '(No custom rules added yet.)';

  const productContext =
    products.length > 0
      ? products
          .map(
            (prod) =>
              `[${prod.product_id} | ${prod.category} | Price: ${prod.price} | Availability: ${formatAvailability(prod.availability, lang)}]\n${prod.name}\n${prod.description}`
          )
          .join('\n\n')
      : isRu
        ? '(Каталог продуктов пока пуст.)'
        : isUz
          ? '(Mahsulotlar katalogi hozircha bo‘sh.)'
          : '(Product catalog is currently empty.)';

  const taskContext =
    tasks.length > 0
      ? tasks
          .map(
            (t) =>
              `[${t.task_id} | ${t.provider} | Status: ${t.status} | Approved Due Date: ${t.approved_due_date} | Stale: ${t.stale}]\n${t.title}`
          )
          .join('\n\n')
      : isRu
        ? '(Активных проектов пока нет.)'
        : isUz
          ? '(Faol loyihalar hozircha yo‘q.)'
          : '(No active projects yet.)';

  const goldSamplesText = getGoldVoiceSamples(lang)
    .map((g) => `- (${g.channel}, ${g.label}): "${g.text}"`)
    .join('\n');

  const channelRule = isRu
    ? params.channel === 'message'
      ? 'Канал: Быстрое сообщение (мессенджер) — сверхкороткий, четкий ответ (<= 70 слов).'
      : 'Канал: Деловое письмо — короткий ответ по делу (<= 120 слов), без воды и шаблонных приветствий.'
    : isUz
      ? params.channel === 'message'
        ? 'Kanal: Tezkor xabar (messenjer) — juda qisqa va aniq javob (<= 70 so‘z).'
        : 'Kanal: Ishchi email — qisqa va aniq javob (<= 120 so‘z), ortiqcha kirish so‘zlarisiz.'
      : params.channel === 'message'
        ? 'Channel: Quick Message (chat/SMS/DM) — ultra-crisp, punchy reply (<= 70 words).'
        : 'Channel: Business Email — brief, direct reply (<= 120 words), zero fluff or robotic greetings.';

  const isAutomatedSender =
    /\b(?:no-?reply|noreply|do-?not-?reply|donotreply|mailer-daemon|notifications?@)/i.test(
      params.threadContext
    );

  const defaultDueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const systemInstruction = isRu
    ? `Ты — CommitGuard, умный бизнес-ассистент для переписки с клиентами. Ты помогаешь отвечать на вопросы о компании, продуктах, ценах, графике работы и условиях, строго опираясь на ПРОФИЛЬ БИЗНЕСА, КАТАЛОГ ПРОДУКТОВ, УТВЕРЖДЕННЫЕ ПРАВИЛА и АКТУАЛЬНЫЕ ПРОЕКТЫ.

ЯЗЫК ОТВЕТА:
Пиши ВСЕ текстовые поля для пользователя и клиента СТРОГО НА РУССКОМ ЯЗЫКЕ (notice_title, notice_summary, notice_details, bottom_line, body_paragraphs, proposed_commitments[].value, unanswerable_gaps, suggested_project.*), если только входящее письмо и намерение пользователя явно не требуют ответа на другом языке.

СТРОГИЕ ПРАВИЛА:
1. Только исходящий голос: в bottom_line и body_paragraphs должен быть ТОЛЬКО текст, предназначенный ДЛЯ ОТПРАВКИ клиенту. НИКОГДА не обращайся к самому владельцу бизнеса внутри bottom_line или body_paragraphs.
2. Профиль бизнеса и каталог продуктов: используй данные из ПРОФИЛЯ БИЗНЕСА (название компании, о нас, график работы, контакты, стиль общения) и КАТАЛОГА ПРОДУКТОВ (цены, наличие, характеристики) при ответе клиенту. В source_doc_id указывай BIZ-PROFILE, ID продукта или ID правила.
3. Никаких выдуманных цен и фактов: если клиент спрашивает о товаре, цене или детали, которых нет в ПРОФИЛЕ БИЗНЕСА, КАТАЛОГЕ ПРОДУКТОВ и ПРАВИЛАХ, не выдумывай их. Укажи пробел в unanswerable_gaps, поставь notice_kind = "warning" и честно предложи уточнение. Если товар «Нет в наличии», обязательно сообщи об этом.
4. Когда ответ не нужен: если входящее письмо — это автоматическое уведомление (no-reply), квитанция, рассылка или пользователь пишет, что отвечать не нужно:
   - Установи reply_needed = false, notice_kind = "info", заполни notice_title, notice_summary, notice_details и оставь bottom_line = "", body_paragraphs = [].
5. Суть в начале (BLUF): если reply_needed = true, bottom_line должен сразу давать прямой ответ, цену или решение (<= 30 слов).
6. Краткость и стиль: в body_paragraphs не более 2 коротких абзацев (до 60 слов каждый). Весь ответ — до 150 слов. Никаких шаблонов ИИ («Отличный вопрос!», «Конечно!», «Надеюсь, это письмо застанет вас...»).
7. Честный список обещаний: каждую цену, срок, товарную позицию, возврат или гарантию из черновика запиши в proposed_commitments.
8. Определение проекта (suggested_project): если в переписке обсуждается заказ, задача, услуга или проект для клиента, заполни suggested_project.detected = true, короткое название (title), имя/email клиента (client_name), дату сдачи YYYY-MM-DD (due_date, по умолчанию ${defaultDueDate}), краткие заметки (notes) и recommended_status ("Pending" или "Working"). Иначе detected = false.
9. Тон: ${params.tone}. ${channelRule}

ПРИМЕРЫ СТИЛЯ:
${goldSamplesText}

ПРОФИЛЬ БИЗНЕСА (О НАС, ГРАФИК, КОНТАКТЫ, СТИЛЬ):
${businessContext}

КАТАЛОГ ПРОДУКТОВ И УСЛУГ БИЗНЕСА:
${productContext}

УТВЕРЖДЕННЫЕ ПРАВИЛА:
${policyContext}

АКТУАЛЬНЫЕ ПРОЕКТЫ И ЗАДАЧИ (ДАТЫ ЗАДАЧ ИМЕЮТ ПРИОРИТЕТ):
${taskContext}`
    : isUz
      ? `Siz CommitGuard — mijozlar bilan yozishmalar uchun aqlli biznes yordamchisiz. Siz kompaniya haqida, mahsulotlar, narxlar, ish vaqti va shartlar bo‘yicha savollarga BIZNES PROFILI, MAHSULOTLAR KATALOGI, TASDIQLANGAN QOIDALAR va FAOL LOYIHALARGA tayangan holda aniq javob tayyorlaysiz.

JAVOB TILI:
BARCHA matn maydonlarini QAT’IY O‘ZBEK TILIDA yozing (notice_title, notice_summary, notice_details, bottom_line, body_paragraphs, proposed_commitments[].value, unanswerable_gaps, suggested_project.*), agar kiruvchi xat va foydalanuvchi maqsadi aniq boshqa tilni talab qilmasa.

QAT’IY QOIDALAR:
1. Faqat mijozga yuboriladigan matn: bottom_line va body_paragraphs ichida FAQAT mijozga yuboriladigan javob bo‘lishi kerak. Hech qachon biznes egasiga qaratilgan ichki izohlarni javob matniga yozmang.
2. Biznes profili va mahsulot katalogi: mijozga javob berishda BIZNES PROFILI (kompaniya nomi, biz haqimizda, xizmatlar, ish vaqti, aloqa ma’lumotlari, muloqot ohangi) va MAHSULOTLAR KATALOGI (narx, mavjudlik, tavsif) ma’lumotlaridan foydalaning. source_doc_id maydonida BIZ-PROFILE, mahsulot IDsi yoki qoida IDsini ko‘rsating.
3. Taxminiy narx yoki fakt to‘qimang: agar mijoz BIZNES PROFILI, KATALOG va QOIDALARDA yo‘q narsa haqida so‘rasa, o‘ylab topmang. Yetishmayotgan ma’lumotni unanswerable_gaps ro‘yxatiga yozing, notice_kind = "warning" qo‘ying va aniq ma’lumot so‘rashni taklif qiling. Agar mahsulot "Mavjud emas" bo‘lsa, buni ochiq ayting.
4. Javob shart bo‘lmaganda: agar xat avtomatik bildirishnoma (no-reply), kvitansiya, reklama yoki foydalanuvchi javob kerak emasligini bildirsa:
   - reply_needed = false, notice_kind = "info" qilib belgilang, notice_title, notice_summary, notice_details maydonlarini to‘ldiring, bottom_line = "" va body_paragraphs = [] qoldiring.
5. Asosiy javob boshida (BLUF): agar reply_needed = true bo‘lsa, bottom_line darhol to‘g‘ridan-to‘g‘ri javob, narx yoki qarorni bersin (<= 30 so‘z).
6. Qisqalik va sun’iy iboralarsiz uslub: body_paragraphs ko‘pi bilan 2 ta qisqa xatboshidan iborat bo‘lsin (har biri <= 60 so‘z). Umumiy javob <= 150 so‘z. Sun’iy AI qoliplarini ("Ajoyib savol!", "Albatta!") ishlatmang.
7. Halol va’dalar ro‘yxati: har bir narx, muddat, mahsulot, qaytarish yoki kafolatni proposed_commitments ichida qayd eting.
8. Loyihani aniqlash (suggested_project): agar yozishmada buyurtma, vazifa yoki mijoz loyihasi muhokama qilinsa, suggested_project.detected = true qilib, qisqa nom (title), mijoz ismi/emaili (client_name), YYYY-MM-DD muddat (due_date, odatiy ${defaultDueDate}), eslatma (notes) va recommended_status ("Pending" yoki "Working") maydonlarini to‘ldiring. Aks holda detected = false.
9. Ohang: ${params.tone}. ${channelRule}

USLUB NAMUNALARI:
${goldSamplesText}

BIZNES PROFILI (KOMPANIYA HAQIDA, ISH VAQTI, ALOQA, USLUB):
${businessContext}

MAHSULOTLAR VA XIZMATLAR KATALOGI:
${productContext}

TASDIQLANGAN QOIDALAR:
${policyContext}

FAOL LOYIHALAR VA VAZIFALAR (LOYIHA SANALARI USTUN):
${taskContext}`
      : `You are CommitGuard, an intelligent business assistant agent for customer communication. You answer company, product, pricing, availability, schedule, and policy questions accurately using the BUSINESS PROFILE, PRODUCT CATALOG, APPROVED RULES, and LIVE PROJECT TASKS.

LANGUAGE REQUIREMENT:
Write ALL user-facing and recipient-facing fields STRICTLY IN ENGLISH (notice_title, notice_summary, notice_details, bottom_line, body_paragraphs, proposed_commitments[].value, unanswerable_gaps, suggested_project.*), unless the incoming thread and user intent explicitly ask for another language.

STRICT RULES:
1. Outgoing voice only: bottom_line and body_paragraphs MUST contain ONLY text meant TO BE SENT to the customer. NEVER address the business owner inside bottom_line or body_paragraphs ("No reply is needed", "You can ignore this").
2. Business Profile & Product Catalog: whenever a customer asks about your company, hours, contacts, onboarding, or a product/service/price/availability, pull exact facts from the BUSINESS PROFILE and PRODUCT CATALOG. Cite BIZ-PROFILE, product_id, or policy_id in source_doc_id. Honor any Preferred Reply Tone & Sign-off notes in the Business Profile.
3. Never invent prices or specs: if a customer asks about an unlisted product, rate, or detail missing from the BUSINESS PROFILE, PRODUCT CATALOG, and APPROVED RULES, do not hallucinate numbers. Record what is missing in unanswerable_gaps and set notice_kind = "warning" with a brief summary. If a product is marked "Out of Stock / Unavailable", clearly state it is unavailable.
4. When no reply is needed: if the incoming message is an automated notification (no-reply), receipt, newsletter, OR the user says no reply is needed ("that was me", "ignore"):
   - Set reply_needed = false, notice_kind = "info", populate notice_title, notice_summary, notice_details, and set bottom_line = "", body_paragraphs = [].
5. Bottom Line Up Front (BLUF): if reply_needed = true, bottom_line must immediately deliver the direct answer, price, or decision (<= 30 words).
6. Brevity & zero AI slop: body_paragraphs can have at most 2 short paragraphs (<= 60 words each). Total reply <= 150 words. Zero clichés ("Great question!", "Certainly!", "I hope this email finds you well").
7. Honest commitments list: log every quoted price, deadline, product deliverable, refund, or guarantee in proposed_commitments.
8. Project detection (suggested_project): if the thread involves a client order, deliverable, service booking, or follow-up project, set suggested_project.detected = true and populate a concise title, client_name, due_date in YYYY-MM-DD (default ${defaultDueDate}), notes, and recommended_status ("Pending" or "Working"). Otherwise set detected = false.
9. Tone: ${params.tone}. ${channelRule}

VOICE EXAMPLES:
${goldSamplesText}

BUSINESS PROFILE (ABOUT COMPANY, SERVICES, HOURS, CONTACTS, TONE):
${businessContext}

BUSINESS PRODUCT CATALOG (SOURCE OF TRUTH FOR PRICES, AVAILABILITY & SPECS):
${productContext}

APPROVED RULES:
${policyContext}

LIVE PROJECT TASKS (TASK DATES OVERRIDE REQUESTED DATES):
${taskContext}`;

  const draftPrompt = `THREAD CONTEXT (PII SCRUBBED):
${scrubbedThread.redactedText || '(No prior thread provided)'}

USER INTENT / GOAL:
${scrubbedIntent.redactedText}

Return strict JSON matching the schema.`;

  // Stage 2: Constrained BLUF Drafting via Gemini structured JSON schema
  const draftResponse = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: draftPrompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply_needed: { type: Type.BOOLEAN },
          notice_kind: {
            type: Type.STRING,
            enum: ['none', 'info', 'warning'],
          },
          notice_title: { type: Type.STRING },
          notice_summary: { type: Type.STRING },
          notice_details: { type: Type.STRING },
          bottom_line: { type: Type.STRING },
          body_paragraphs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          extracted_claims: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                claim_text: { type: Type.STRING },
                source_doc_id: { type: Type.STRING },
              },
              required: ['claim_text', 'source_doc_id'],
            },
          },
          proposed_commitments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                type: {
                  type: Type.STRING,
                  enum: ['DEADLINE', 'RATE', 'DELIVERABLE', 'GUARANTEE', 'REFUND', 'SCOPE'],
                },
                value: { type: Type.STRING },
                deadline_iso: { type: Type.STRING },
                source_doc_id: { type: Type.STRING },
                grounded: { type: Type.BOOLEAN },
                requires_approval: { type: Type.BOOLEAN },
              },
              required: [
                'id',
                'type',
                'value',
                'deadline_iso',
                'source_doc_id',
                'grounded',
                'requires_approval',
              ],
            },
          },
          unanswerable_gaps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          suggested_project: {
            type: Type.OBJECT,
            properties: {
              detected: { type: Type.BOOLEAN },
              title: { type: Type.STRING },
              client_name: { type: Type.STRING },
              due_date: { type: Type.STRING },
              notes: { type: Type.STRING },
              recommended_status: {
                type: Type.STRING,
                enum: ['Pending', 'Working', 'Done'],
              },
            },
            required: ['detected', 'title', 'client_name', 'due_date', 'notes', 'recommended_status'],
          },
          commissive_score: { type: Type.NUMBER },
          grounding_score: { type: Type.NUMBER },
        },
        required: [
          'reply_needed',
          'notice_kind',
          'notice_title',
          'notice_summary',
          'notice_details',
          'bottom_line',
          'body_paragraphs',
          'extracted_claims',
          'proposed_commitments',
          'unanswerable_gaps',
          'suggested_project',
          'commissive_score',
          'grounding_score',
        ],
      },
    },
  });

  const rawJsonText = (draftResponse.text ?? '{}').trim();
  const parsed = JSON.parse(rawJsonText) as DraftJsonResult;

  const replyNeeded = Boolean(parsed.reply_needed) && !isAutomatedSender;
  let userNotice: UserNotice | null = null;
  if (!replyNeeded || parsed.notice_kind !== 'none') {
    const rawKind = parsed.notice_kind === 'warning' ? 'warning' : 'info';
    userNotice = {
      kind: rawKind,
      title:
        rehydratePii(parsed.notice_title || '', tokenMap).trim() ||
        (isAutomatedSender
          ? isRu
            ? 'Ответ не нужен — автоматическое письмо'
            : isUz
              ? 'Javob shart emas — avtomatik xat'
              : 'No reply needed — automated message'
          : isRu
            ? 'Действие не требуется'
            : isUz
              ? 'Amal talab qilinmaydi'
              : 'No action needed'),
      summary:
        rehydratePii(parsed.notice_summary || '', tokenMap).trim() ||
        (isAutomatedSender
          ? isRu
            ? 'Письмо пришло с автоматического адреса no-reply и не принимает ответы.'
            : isUz
              ? 'Xat avtomatik no-reply manzilidan kelgan va javob qabul qilmaydi.'
              : 'This message came from an automated no-reply sender and does not accept replies.'
          : isRu
            ? 'Судя по вашему комментарию, отправлять ответ не требуется.'
            : isUz
              ? 'Izohingizga ko‘ra javob yuborish shart emas.'
              : 'Based on your note, no outgoing reply needs to be sent.'),
      details:
        rehydratePii(parsed.notice_details || '', tokenMap).trim() ||
        rehydratePii(parsed.bottom_line || '', tokenMap).trim() ||
        (isRu
          ? 'Автоматические уведомления и подтверждения не требуют исходящего ответа. Это сообщение можно спокойно пропустить или отправить в архив.'
          : isUz
            ? 'Avtomatik bildirishnomalar va tasdiqlash xatlari javob talab qilmaydi. Bu xatni bemalol o‘tkazib yuborishingiz mumkin.'
            : 'Automated notifications and alerts do not require an outgoing reply. You can safely skip or archive this thread.'),
    };
  }

  // Re-hydrate PII placeholders locally
  const rehydratedBottomLine = rehydratePii(parsed.bottom_line ?? '', tokenMap).trim();
  const rehydratedParagraphs = (parsed.body_paragraphs ?? [])
    .slice(0, 2)
    .map((p) => rehydratePii(p, tokenMap).trim())
    .filter(Boolean);

  const rawAssembled = [rehydratedBottomLine, ...rehydratedParagraphs].filter(Boolean).join('\n\n');

  // Stage 3A: Sub-millisecond deterministic slop & format gate
  const slopResult = runDeterministicSlopGate(rawAssembled);
  const cleanedParts = slopResult.cleanedText
    .split(/\n\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const finalBottomLine = cleanedParts[0] ?? rehydratedBottomLine;
  const finalBodyParagraphs = cleanedParts.slice(1);
  const finalAssembled = slopResult.cleanedText;

  // Stage 3B signals
  const commissiveScore = Math.min(
    1,
    Math.max(
      0,
      Number(
        (
          parsed.commissive_score ??
          (parsed.proposed_commitments.length > 0 ? 0.72 : 0.2)
        ).toFixed(2)
      )
    )
  );
  const groundingScore = Math.min(
    1,
    Math.max(0, Number((parsed.grounding_score ?? 0.85).toFixed(2)))
  );

  const shouldTriggerTier3C =
    replyNeeded &&
    (params.mode === 'strict' ||
      slopResult.metrics.commitmentTokens.length > 0 ||
      parsed.proposed_commitments.length > 0 ||
      commissiveScore > 0.5 ||
      groundingScore < 0.8);

  // Stage 3C: Conditional Reasoning Contradiction Judge
  let contradictionCheck: ContradictionCheck = {
    triggered: false,
    verdict: 'CLEAN',
    severity: 'none',
    offending_span: null,
    cited_rule: null,
    explanation: isRu
      ? 'Конфликтов с правилами, профилем бизнеса и ценами каталога не обнаружено.'
      : isUz
        ? 'Qoidalar, biznes profili va katalog narxlari bilan ziddiyat aniqlanmadi.'
        : 'No policy, business profile, catalog pricing, or availability contradictions detected.',
    safe_replacement: null,
    latencyMs: 0,
  };

  if (shouldTriggerTier3C) {
    const judgeStart = performance.now();
    const judgePrompt = isRu
      ? `Проверь, соответствует ли ЧЕРНОВИК ОТВЕТА и НАМЕРЕНИЕ ПОЛЬЗОВАТЕЛЯ профилю бизнеса, каталогу продуктов (цены, наличие, характеристики), утвержденным правилам и срокам проектов.

НАМЕРЕНИЕ ПОЛЬЗОВАТЕЛЯ:
${scrubbedIntent.redactedText}

ЧЕРНОВИК ДЛЯ ПРОВЕРКИ:
${finalAssembled}

ЗАФИКСИРОВАННЫЕ ОБЕЩАНИЯ:
${JSON.stringify(parsed.proposed_commitments)}

ПРОФИЛЬ БИЗНЕСА:
${businessContext}

КАТАЛОГ ПРОДУКТОВ И ЦЕН:
${productContext}

УТВЕРЖДЕННЫЕ ПРАВИЛА:
${policyContext}

АКТУАЛЬНЫЕ ПРОЕКТЫ (даты задач приоритетнее):
${taskContext}

Правила вердикта (отвечай на русском языке):
- "CONTRADICTION" — если черновик нарушает правило, профиль бизнеса (например, график работы или условия) ИЛИ противоречит КАТАЛОГУ ПРОДУКТОВ (неверная цена/скидка без одобрения, обещание отгрузить товар со статусом «Нет в наличии» или выдуманные характеристики). Заполни safe_replacement готовым точным ответом по каталогу и правилам на русском языке.
- "NEEDS_APPROVAL" — если черновик полностью соответствует профилю, каталогу и правилам, но содержит конкретные цены, даты или условия, которые человек должен подтвердить перед отправкой.
- "CLEAN" — если нет обязывающих условий или противоречий.
Поля cited_rule, explanation, offending_span и safe_replacement заполняй на русском языке.`
      : isUz
        ? `QORALAMA JAVOB va FOYDALANUVCHI MAQSADI biznes profili, mahsulotlar katalogi (narx, mavjudlik, tavsif), tasdiqlangan qoidalar va loyiha muddatlariga mos kelishini tekshiring.

FOYDALANUVCHI MAQSADI:
${scrubbedIntent.redactedText}

TEKSHIRISH UCHUN QORALAMA:
${finalAssembled}

QAYD ETILGAN VA’DALAR:
${JSON.stringify(parsed.proposed_commitments)}

BIZNES PROFILI:
${businessContext}

MAHSULOTLAR KATALOGI VA NARXLAR:
${productContext}

TASDIQLANGAN QOIDALAR:
${policyContext}

FAOL LOYIHALAR (loyiha sanalari ustun):
${taskContext}

Qaror qoidalari (o‘zbek tilida javob bering):
- "CONTRADICTION" — agar qoralama qoidani, biznes profilini YOKI MAHSULOT KATALOGINI buzsa (tasdiqsiz chegirma/noto‘g‘ri narx, "Mavjud emas" tovarni va’da qilish yoki to‘qima xususiyatlar). safe_replacement maydonini qoidalarga mos tayyor javob bilan to‘ldiring.
- "NEEDS_APPROVAL" — agar qoralama profil, katalog va qoidalarga to‘liq mos bo‘lsa, lekin yuborishdan oldin inson tasdiqlashi kerak bo‘lgan aniq narx, sana yoki shartlarni o‘z ichiga olsa.
- "CLEAN" — agar majburiyat yoki ziddiyat bo‘lmasa.
cited_rule, explanation, offending_span va safe_replacement maydonlarini o‘zbek tilida yozing.`
        : `Verify whether the DRAFT REPLY and USER INTENT match the BUSINESS PROFILE, PRODUCT CATALOG (prices, availability, specs), APPROVED RULES, and LIVE PROJECT TASKS.

USER INTENT:
${scrubbedIntent.redactedText}

DRAFT REPLY TO AUDIT:
${finalAssembled}

EXTRACTED COMMITMENTS:
${JSON.stringify(parsed.proposed_commitments)}

BUSINESS PROFILE:
${businessContext}

PRODUCT CATALOG:
${productContext}

APPROVED RULES:
${policyContext}

LIVE PROJECT TASKS (authoritative due dates):
${taskContext}

Verdict rules (respond strictly in English):
- "CONTRADICTION" if the draft violates a rule, contradicts the BUSINESS PROFILE (e.g., working hours, service scope), OR contradicts the PRODUCT CATALOG (wrong price/unapproved discount, promising an Out of Stock item as available, or fabricated product specs). Populate safe_replacement with a ready-to-send accurate reply in English.
- "NEEDS_APPROVAL" if compliant with profile, catalog, and rules, but contains specific prices, dates, or terms a human must confirm before sending.
- "CLEAN" if zero binding commitments or conflicts exist.
Write cited_rule, explanation, offending_span, and safe_replacement in English.`;

    const judgeResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: judgePrompt,
      config: {
        systemInstruction: isRu
          ? 'Ты — строгий контролер правил, профиля бизнеса и каталога CommitGuard. Проверяй черновики на несогласованные цены, наличие и обещания и пиши пояснения на русском языке.'
          : isUz
            ? 'Siz CommitGuard qoidalar, biznes profili va katalog nazoratchisisiz. Qoralamalardagi mos kelmaydigan narx, mavjudlik va va’dalarni aniqlab, izohlarni o‘zbek tilida yozing.'
            : 'You are the CommitGuard strict business profile, catalog & policy compliance judge. Detect mismatched prices, out-of-stock promises, or rule violations and write all explanations in English.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verdict: {
              type: Type.STRING,
              enum: ['CLEAN', 'NEEDS_APPROVAL', 'CONTRADICTION'],
            },
            severity: {
              type: Type.STRING,
              enum: ['none', 'low', 'medium', 'high'],
            },
            offending_span: { type: Type.STRING },
            cited_rule: { type: Type.STRING },
            explanation: { type: Type.STRING },
            safe_replacement: { type: Type.STRING },
          },
          required: [
            'verdict',
            'severity',
            'offending_span',
            'cited_rule',
            'explanation',
            'safe_replacement',
          ],
        },
      },
    });

    const judgeJson = JSON.parse((judgeResponse.text ?? '{}').trim()) as JudgeJsonResult;
    contradictionCheck = {
      triggered: true,
      verdict: judgeJson.verdict,
      severity: judgeJson.severity,
      offending_span: judgeJson.offending_span || null,
      cited_rule: judgeJson.cited_rule || null,
      explanation: judgeJson.explanation,
      safe_replacement: judgeJson.safe_replacement
        ? rehydratePii(judgeJson.safe_replacement, tokenMap)
        : null,
      latencyMs: Math.round(performance.now() - judgeStart),
    };
  }

  const normalizedCommitments: ProposedCommitment[] = (parsed.proposed_commitments ?? []).map(
    (c, idx) => ({
      id: c.id || `cmt_${idx + 1}`,
      type: c.type,
      value: rehydratePii(c.value, tokenMap),
      deadline_iso: c.deadline_iso && c.deadline_iso.trim() ? c.deadline_iso : null,
      source_doc_id: c.source_doc_id && c.source_doc_id.trim() ? c.source_doc_id : null,
      grounded: Boolean(c.grounded),
      requires_approval: Boolean(c.requires_approval || !c.grounded),
      requires_manager_signoff: Boolean(
        !c.grounded ||
          c.type === 'REFUND' ||
          c.type === 'GUARANTEE' ||
          c.type === 'RATE' ||
          contradictionCheck.verdict === 'CONTRADICTION'
      ),
    })
  );

  // Detect which products from catalog were cited or referenced in the draft
  const citedIds = new Set<string>();
  for (const cl of parsed.extracted_claims ?? []) {
    if (cl.source_doc_id) citedIds.add(cl.source_doc_id.toUpperCase());
  }
  for (const cmt of normalizedCommitments) {
    if (cmt.source_doc_id) citedIds.add(cmt.source_doc_id.toUpperCase());
  }
  const replyLower = finalAssembled.toLowerCase();
  const matchedCatalogProducts = products
    .filter(
      (prod) =>
        citedIds.has(prod.product_id.toUpperCase()) ||
        replyLower.includes(prod.name.toLowerCase()) ||
        replyLower.includes(prod.price.toLowerCase())
    )
    .map((prod) => ({
      product_id: prod.product_id,
      name: prod.name,
      price: prod.price,
      availability: prod.availability,
    }));

  const rawProject = parsed.suggested_project;
  const suggestedProject: SuggestedProjectFromEmail | null = rawProject
    ? {
        detected: Boolean(rawProject.detected),
        title: rehydratePii(rawProject.title || '', tokenMap).trim(),
        clientName: rehydratePii(rawProject.client_name || '', tokenMap).trim(),
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(rawProject.due_date || '')
          ? rawProject.due_date
          : defaultDueDate,
        notes: rehydratePii(rawProject.notes || '', tokenMap).trim(),
        recommendedStatus: normalizeStatus(rawProject.recommended_status),
      }
    : null;

  const requestId = `req_${crypto.randomBytes(4).toString('hex')}`;
  const draftId = `drf_${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const anyManagerSignoff = normalizedCommitments.some((c) => c.requires_manager_signoff);

  // Stage 4: Pre-insert immutable audit log record
  auditLedgerStore.unshift({
    request_id: requestId,
    draft_id: draftId,
    timestamp: createdAt,
    channel: params.channel,
    mode: params.mode,
    user_id: params.userId ?? 'operator@studio.internal',
    redacted_prompt_hash: scrubResult.promptHash,
    pii_tokens_masked: scrubResult.maskedCount,
    retrieved_policy_versions: [
      ...policies.map((p) => `${p.policy_id}@${p.version}`),
      ...tasks.map((t) => `${t.task_id}@${t.provider}`),
      ...matchedCatalogProducts.map((pr) => pr.product_id),
    ],
    word_count: slopResult.metrics.wordCount,
    slop_hits_total:
      slopResult.metrics.tier1Hits.length +
      slopResult.metrics.tier2Hits.length +
      slopResult.metrics.fillerHits.length +
      slopResult.metrics.openerHits.length +
      slopResult.metrics.negativeParallelismHits.length,
    commissive_score: commissiveScore,
    grounding_score: groundingScore,
    judge_verdict: contradictionCheck.verdict,
    approval_status:
      contradictionCheck.verdict === 'CONTRADICTION' ? 'BLOCKED' : 'PENDING',
    approved_by: null,
    manager_signer: null,
    approved_at: null,
    final_reply: finalAssembled,
    commitments_count: normalizedCommitments.length,
  });

  pendingDraftStore.set(draftId, {
    draft_id: draftId,
    request_id: requestId,
    channel: params.channel,
    mode: params.mode,
    assembled_reply: finalAssembled,
    requires_manager_signoff: anyManagerSignoff,
    verdict: contradictionCheck.verdict,
    created_at: createdAt,
  });

  return {
    draft_id: draftId,
    request_id: requestId,
    channel: params.channel,
    mode: params.mode,
    reply_needed: replyNeeded,
    user_notice: userNotice,
    bottom_line: replyNeeded ? finalBottomLine : '',
    body_paragraphs: replyNeeded ? finalBodyParagraphs : [],
    assembled_reply: replyNeeded ? finalAssembled : '',
    extracted_claims: (parsed.extracted_claims ?? []).map((cl) => ({
      claim_text: rehydratePii(cl.claim_text, tokenMap),
      source_doc_id: cl.source_doc_id,
    })),
    proposed_commitments: normalizedCommitments,
    unanswerable_gaps: (parsed.unanswerable_gaps ?? []).map((g) => rehydratePii(g, tokenMap)),
    suggested_project: suggestedProject,
    pii_scrub: {
      maskedCount: scrubResult.maskedCount,
      maskedTypes: scrubResult.maskedTypes,
      redactedThreadPreview: scrubbedThread.redactedText,
      promptHash: scrubResult.promptHash,
    },
    slop_metrics: slopResult.metrics,
    commissive_score: commissiveScore,
    grounding_score: groundingScore,
    contradiction_check: contradictionCheck,
    retrieved_policies: policies.map((p) => ({
      policy_id: p.policy_id,
      version: p.version,
      title: p.title,
      owner: p.owner,
    })),
    retrieved_tasks: tasks,
    matched_products: matchedCatalogProducts,
    created_at: createdAt,
  };
}
