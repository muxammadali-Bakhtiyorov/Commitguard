import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Building2, Check, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import {
  deleteUserRule,
  saveBusinessProfile,
  saveUserRule,
} from '../lib/firestoreStore.ts';
import { tr, useI18n } from '../lib/i18n.tsx';
import type { BusinessProfile, PolicyDocument } from '../shared/types.ts';

interface PoliciesViewProps {
  user: User;
  businessProfile: BusinessProfile;
  policies: PolicyDocument[];
  onBusinessProfileUpdated: (profile: BusinessProfile) => void;
  onPoliciesUpdated: (policies: PolicyDocument[]) => void;
}

export const PoliciesView: React.FC<PoliciesViewProps> = ({
  user,
  businessProfile,
  policies,
  onBusinessProfileUpdated,
  onPoliciesUpdated,
}) => {
  const { lang } = useI18n();

  const [bizForm, setBizForm] = useState<BusinessProfile>(businessProfile);
  const [savingBiz, setSavingBiz] = useState(false);

  const [editing, setEditing] = useState<Partial<PolicyDocument> | null>(null);
  const [savingRule, setSavingRule] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    setBizForm(businessProfile);
  }, [businessProfile]);

  const ownerName =
    user.displayName ||
    user.email?.split('@')[0] ||
    tr(lang, { en: 'Account Owner', ru: 'Владелец аккаунта', uz: 'Hisob egasi' });

  function flashSaved(msg: string) {
    setSaveNotice(msg);
    setTimeout(() => setSaveNotice(null), 2600);
  }

  async function handleSaveBusiness(e: React.FormEvent) {
    e.preventDefault();
    setSavingBiz(true);
    setErrorNotice(null);
    try {
      const saved = await saveBusinessProfile(user.uid, bizForm);
      onBusinessProfileUpdated(saved);
      flashSaved(
        tr(lang, {
          en: 'Business profile saved—AI will use it in every draft',
          ru: 'Профиль бизнеса сохранен — ИИ учитывает его в каждом ответе',
          uz: 'Biznes profili saqlandi — AI har bir javobda undan foydalanadi',
        })
      );
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not save business info.',
              ru: 'Не удалось сохранить информацию о бизнесе.',
              uz: 'Biznes ma’lumotlarini saqlab bo‘lmadi.',
            })
      );
    } finally {
      setSavingBiz(false);
    }
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    if (!editing?.policy_id || !editing.title || !editing.content) return;
    setSavingRule(true);
    setErrorNotice(null);
    try {
      const saved = await saveUserRule(user.uid, ownerName, editing, lang);
      const exists = policies.some((p) => p.policy_id === saved.policy_id);
      const next = exists
        ? policies.map((p) => (p.policy_id === saved.policy_id ? saved : p))
        : [saved, ...policies];
      onPoliciesUpdated(next);
      setEditing(null);
      flashSaved(
        tr(lang, {
          en: 'Rule saved to your account',
          ru: 'Правило сохранено в аккаунте',
          uz: 'Qoida hisobingizga saqlandi',
        })
      );
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not save rule.',
              ru: 'Не удалось сохранить правило.',
              uz: 'Qoidani saqlab bo‘lmadi.',
            })
      );
    } finally {
      setSavingRule(false);
    }
  }

  async function handleDeleteRule(id: string) {
    setErrorNotice(null);
    try {
      await deleteUserRule(user.uid, id);
      onPoliciesUpdated(policies.filter((p) => p.policy_id !== id));
      flashSaved(
        tr(lang, {
          en: 'Rule deleted',
          ru: 'Правило удалено',
          uz: 'Qoida o‘chirildi',
        })
      );
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not delete rule.',
              ru: 'Не удалось удалить правило.',
              uz: 'Qoidani o‘chirib bo‘lmadi.',
            })
      );
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-5 sm:space-y-10 sm:px-6 sm:py-8">
      {saveNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
        >
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{saveNotice}</span>
        </div>
      )}

      {errorNotice && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          {errorNotice}
        </div>
      )}

      {/* Section 1: About Our Business (AI Knowledge Source) */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 sm:mb-5 sm:pb-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {tr(lang, {
                  en: 'Company Context for AI',
                  ru: 'Контекст компании для ИИ',
                  uz: 'AI uchun kompaniya konteksti',
                })}
              </span>
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {tr(lang, {
                en: 'About Your Business',
                ru: 'О вашем бизнесе',
                uz: 'Biznesingiz haqida',
              })}
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              {tr(lang, {
                en: 'Write about your company, services, hours, and communication style. When AI scans emails and drafts client replies, it pulls facts directly from here.',
                ru: 'Опишите компанию, услуги, график работы и стиль общения. Когда ИИ сканирует почту и готовит ответы клиентам, он берет факты отсюда.',
                uz: 'Kompaniyangiz, xizmatlaringiz, ish vaqti va muloqot uslubingiz haqida yozing. AI xatlarni skanerlab mijozga javob tayyorlaganda shu ma’lumotlardan foydalanadi.',
              })}
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSaveBusiness}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Business / Brand Name',
                  ru: 'Название компании / бренда',
                  uz: 'Biznes / Brend nomi',
                })}
              </label>
              <input
                maxLength={140}
                value={bizForm.companyName}
                onChange={(e) => setBizForm({ ...bizForm, companyName: e.target.value })}
                placeholder={tr(lang, {
                  en: 'e.g. SilkRoad Digital Studio',
                  ru: 'Например: Студия SilkRoad Digital',
                  uz: 'Masalan: SilkRoad Digital Studio',
                })}
                className="min-h-[42px] w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-900 sm:min-h-0 sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Short Tagline / Positioning',
                  ru: 'Короткое позиционирование',
                  uz: 'Qisqa shior / yo‘nalish',
                })}
              </label>
              <input
                maxLength={240}
                value={bizForm.tagline}
                onChange={(e) => setBizForm({ ...bizForm, tagline: e.target.value })}
                placeholder={tr(lang, {
                  en: 'e.g. Automation, but with human factor',
                  ru: 'Например: Автоматизация с человеческим фактором',
                  uz: 'Masalan: Avtomatlashtirish, lekin inson omili bilan',
                })}
                className="min-h-[42px] w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-900 sm:min-h-0 sm:text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {tr(lang, {
                en: 'About Us (Who we are, experience, guarantees, FAQ)',
                ru: 'О нас (кто мы, опыт, гарантии, ответы на частые вопросы)',
                uz: 'Biz haqimizda (kimligimiz, tajriba, kafolatlar, tez-tez so‘raladigan savollar)',
              })}
            </label>
            <textarea
              maxLength={4000}
              rows={4}
              value={bizForm.aboutText}
              onChange={(e) => setBizForm({ ...bizForm, aboutText: e.target.value })}
              placeholder={tr(lang, {
                en: 'Tell AI everything clients should know about your business: what makes you different, how onboarding works, payment methods, location, guarantees...',
                ru: 'Расскажите ИИ всё, что нужно знать клиентам: ваши преимущества, как вы работаете, способы оплаты, город, гарантии...',
                uz: 'AI bilishi kerak bo‘lgan hamma narsani yozing: afzalliklaringiz, ish jarayoni, to‘lov usullari, manzil, kafolatlar...',
              })}
              className="w-full rounded-lg border border-slate-200 p-3 text-base leading-relaxed text-slate-900 sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Core Services & Workflow',
                  ru: 'Основные услуги и процесс работы',
                  uz: 'Asosiy xizmatlar va ish tartibi',
                })}
              </label>
              <textarea
                maxLength={2000}
                rows={3}
                value={bizForm.servicesOverview}
                onChange={(e) => setBizForm({ ...bizForm, servicesOverview: e.target.value })}
                placeholder={tr(lang, {
                  en: 'What services do you provide and how do new projects start?',
                  ru: 'Какие услуги вы оказываете и как начинается новый проект?',
                  uz: 'Qanday xizmatlar ko‘rsatasiz va yangi loyihalar qanday boshlanadi?',
                })}
                className="w-full rounded-lg border border-slate-200 p-3 text-base leading-relaxed text-slate-900 sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Preferred Reply Tone & Sign-off Notes',
                  ru: 'Тон ответов и подпись',
                  uz: 'Javob ohangi va uslub eslatmalari',
                })}
              </label>
              <textarea
                maxLength={1000}
                rows={3}
                value={bizForm.toneNotes}
                onChange={(e) => setBizForm({ ...bizForm, toneNotes: e.target.value })}
                placeholder={tr(lang, {
                  en: 'e.g. Polite, concise, offer a 15-min call if scope is unclear, sign off as Team CommitGuard.',
                  ru: 'Например: Вежливо и по делу, предлагать созвон на 15 минут при неясной задаче.',
                  uz: 'Masalan: Xushmuomala va aniq, tafsilotlar noaniq bo‘lsa 15 daqiqalik qo‘ng‘iroq taklif qiling.',
                })}
                className="w-full rounded-lg border border-slate-200 p-3 text-base leading-relaxed text-slate-900 sm:text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Working Hours & Response Time',
                  ru: 'График работы и время ответа',
                  uz: 'Ish vaqti va javob berish muddati',
                })}
              </label>
              <input
                maxLength={240}
                value={bizForm.workingHours}
                onChange={(e) => setBizForm({ ...bizForm, workingHours: e.target.value })}
                placeholder={tr(lang, {
                  en: 'Mon–Fri, 09:00–18:00 (GMT+5)',
                  ru: 'Пн–Пт, 09:00–18:00',
                  uz: 'Du–Ju, 09:00–18:00 (Toshkent vaqti)',
                })}
                className="min-h-[42px] w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-900 sm:min-h-0 sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'Contact / Address / Website',
                  ru: 'Контакты / адрес / сайт',
                  uz: 'Aloqa / manzil / veb-sayt',
                })}
              </label>
              <input
                maxLength={400}
                value={bizForm.contactInfo}
                onChange={(e) => setBizForm({ ...bizForm, contactInfo: e.target.value })}
                placeholder={tr(lang, {
                  en: 'Tashkent · hello@company.com · +998 90 ...',
                  ru: 'Ташкент · hello@company.com',
                  uz: 'Toshkent · hello@company.uz · +998 90 ...',
                })}
                className="min-h-[42px] w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-900 sm:min-h-0 sm:text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingBiz}
              className="min-h-[44px] w-full rounded-lg bg-slate-950 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 sm:min-h-0 sm:w-auto sm:text-xs"
            >
              {savingBiz
                ? tr(lang, { en: 'Saving...', ru: 'Сохранение...', uz: 'Saqlanmoqda...' })
                : tr(lang, {
                    en: 'Save Business Profile',
                    ru: 'Сохранить профиль бизнеса',
                    uz: 'Biznes profilini saqlash',
                  })}
            </button>
          </div>
        </form>
      </section>

      {/* Section 2: Commercial Rules & Rates */}
      <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {tr(lang, {
                  en: 'Guardrail Policies',
                  ru: 'Ограничения и тарифы',
                  uz: 'Cheklovlar va qoidalar',
                })}
              </span>
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">
              {tr(lang, {
                en: 'My Rules & Rates',
                ru: 'Мои правила и тарифы',
                uz: 'Mening qoidalarim va tariflarim',
              })}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {tr(lang, {
                en: `Saved to your Google account (${user.email}). Every reply is checked against these rules.`,
                ru: `Сохранено в вашем Google-аккаунте (${user.email}). Каждый ответ проверяется по этим правилам.`,
                uz: `Google hisobingizda saqlanadi (${user.email}). Har bir javob shu qoidalar asosida tekshiriladi.`,
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setEditing({
                policy_id: `RULE-${policies.length + 1}`,
                title: '',
                content: '',
                category: 'scope',
                owner: ownerName,
              })
            }
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 sm:min-h-0 sm:w-auto"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {tr(lang, {
                en: 'Add Rule',
                ru: 'Добавить правило',
                uz: 'Qoida qo‘shish',
              })}
            </span>
          </button>
        </div>

        {editing && (
          <form
            onSubmit={handleSaveRule}
            className="mb-6 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {tr(lang, {
                  en: 'Edit Rule',
                  ru: 'Редактировать правило',
                  uz: 'Qoidani tahrirlash',
                })}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                {tr(lang, { en: 'Cancel', ru: 'Отмена', uz: 'Bekor qilish' })}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {tr(lang, {
                    en: 'Short Code',
                    ru: 'Код (латиницей)',
                    uz: 'Qisqa kod',
                  })}
                </label>
                <input
                  required
                  maxLength={64}
                  value={editing.policy_id ?? ''}
                  onChange={(e) => setEditing({ ...editing, policy_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {tr(lang, {
                    en: 'Rule Name',
                    ru: 'Название правила',
                    uz: 'Qoida nomi',
                  })}
                </label>
                <input
                  required
                  maxLength={140}
                  value={editing.title ?? ''}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  placeholder={tr(lang, {
                    en: 'e.g. Rush Turnaround Fee',
                    ru: 'Например: Доплата за срочность',
                    uz: 'Masalan: Shoshilinch buyurtma to‘lovi',
                  })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {tr(lang, { en: 'Category', ru: 'Категория', uz: 'Toifa' })}
                </label>
                <select
                  value={editing.category ?? 'scope'}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      category: e.target.value as PolicyDocument['category'],
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="rate_card">
                    {tr(lang, {
                      en: 'Pricing & Rush',
                      ru: 'Цены и срочность',
                      uz: 'Narxlar va shoshilinchlik',
                    })}
                  </option>
                  <option value="refund">
                    {tr(lang, { en: 'Refunds', ru: 'Возвраты', uz: 'Pul qaytarish' })}
                  </option>
                  <option value="sla">
                    {tr(lang, {
                      en: 'Support & SLA',
                      ru: 'Поддержка и SLA',
                      uz: 'Qo‘llab-quvvatlash va SLA',
                    })}
                  </option>
                  <option value="scope">
                    {tr(lang, {
                      en: 'Scope & Revisions',
                      ru: 'Объем и правки',
                      uz: 'Hajm va tuzatishlar',
                    })}
                  </option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {tr(lang, {
                  en: 'What is allowed vs. blocked?',
                  ru: 'Что разрешено и что запрещено?',
                  uz: 'Nimaga ruxsat beriladi va nima taqiqlanadi?',
                })}
              </label>
              <textarea
                required
                maxLength={2000}
                rows={3}
                value={editing.content ?? ''}
                onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                placeholder={tr(lang, {
                  en: 'Describe your pricing, refund, or delivery rules in plain words...',
                  ru: 'Опишите ваши правила по ценам, возвратам или срокам простыми словами...',
                  uz: 'Narxlar, pul qaytarish yoki yetkazib berish qoidalarini oddiy so‘zlar bilan yozing...',
                })}
                className="w-full rounded-lg border border-slate-200 p-3 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingRule}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {savingRule
                  ? tr(lang, { en: 'Saving...', ru: 'Сохранение...', uz: 'Saqlanmoqda...' })
                  : tr(lang, {
                      en: 'Save Rule',
                      ru: 'Сохранить правило',
                      uz: 'Qoidani saqlash',
                    })}
              </button>
            </div>
          </form>
        )}

        {policies.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              {tr(lang, {
                en: 'No rules added yet',
                ru: 'Правил пока нет',
                uz: 'Hali qoidalar qo‘shilmagan',
              })}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {tr(lang, {
                en: 'Add your pricing policies, refund limits, or delivery boundaries so AI never promises something you did not approve.',
                ru: 'Добавьте правила по тарифам, возвратам или срокам, чтобы ИИ не давал несогласованных обещаний.',
                uz: 'AI tasdiqlanmagan va’dalar bermasligi uchun narx, qaytarish yoki muddat qoidalarini qo‘shing.',
              })}
            </p>
            <button
              type="button"
              onClick={() =>
                setEditing({
                  policy_id: 'RULE-1',
                  title: '',
                  content: '',
                  category: 'scope',
                  owner: ownerName,
                })
              }
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {tr(lang, {
                  en: 'Add First Rule',
                  ru: 'Добавить первое правило',
                  uz: 'Birinchi qoidani qo‘shish',
                })}
              </span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {policies.map((pol) => (
              <article
                key={pol.policy_id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-700">
                      {pol.policy_id}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(pol)}
                        className="inline-flex min-h-[36px] items-center rounded-md px-2.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      >
                        {tr(lang, { en: 'Edit', ru: 'Изменить', uz: 'Tahrirlash' })}
                      </button>
                      <button
                        type="button"
                        aria-label={tr(lang, {
                          en: `Delete ${pol.title}`,
                          ru: `Удалить ${pol.title}`,
                          uz: `${pol.title}ni o‘chirish`,
                        })}
                        onClick={() => void handleDeleteRule(pol.policy_id)}
                        className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-slate-900">{pol.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{pol.content}</p>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
