import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Save,
  Sparkles,
} from 'lucide-react';
import { tr, useI18n } from '../lib/i18n.tsx';
import { countFilledProfileFields, getProfileFieldLabel } from '../lib/outreachUtils.ts';
import type {
  AgentConfig,
  OutreachProfile,
  ProfileEditableField,
  ProfileUpdateProposal,
} from '../shared/types.ts';

interface ProfileViewProps {
  profile: OutreachProfile;
  agentConfig: AgentConfig;
  onSaveProfile: (next: Partial<OutreachProfile>) => Promise<OutreachProfile>;
}

const FIELD_ORDER: Array<{
  key: ProfileEditableField;
  rows?: number;
  placeholder: { en: string; ru: string; uz: string };
}> = [
  {
    key: 'fullName',
    placeholder: {
      en: 'Your name',
      ru: 'Ваше имя',
      uz: 'Ismingiz',
    },
  },
  {
    key: 'headline',
    placeholder: {
      en: 'e.g., CS Junior interested in Computer Vision & Robotics',
      ru: 'Напр.: Студент 3 курса CS, направление CV и робототехника',
      uz: 'Mas.: CS 3-kurs talabasi, CV va robototexnika yo‘nalishi',
    },
  },
  {
    key: 'education',
    placeholder: {
      en: 'University, major, graduation year, GPA (if relevant)',
      ru: 'Университет, факультет, год выпуска, GPA',
      uz: 'Universitet, yo‘nalish, bitirish yili, GPA',
    },
  },
  {
    key: 'bio',
    rows: 4,
    placeholder: {
      en: 'Write naturally about who you are and what you care about. Both AIs read this before searching or writing.',
      ru: 'Напишите своими словами о себе и ваших интересах. Оба ИИ учитывают это при поиске и написании писем.',
      uz: 'O‘zingiz va qiziqishlaringiz haqida oddiy qilib yozing. Ikkala AI ham qidirish va xat yozishda shundan foydalanadi.',
    },
  },
  {
    key: 'skills',
    rows: 2,
    placeholder: {
      en: 'Python, PyTorch, OpenCV, TypeScript, UI design, financial modeling...',
      ru: 'Python, PyTorch, OpenCV, TypeScript, дизайн интерфейсов...',
      uz: 'Python, PyTorch, OpenCV, TypeScript, interfeys dizayni...',
    },
  },
  {
    key: 'achievements',
    rows: 3,
    placeholder: {
      en: 'Projects, papers, hackathon wins, shipped products, or measurable results.',
      ru: 'Проекты, статьи, победы на хакатонах, запущенные продукты, цифры.',
      uz: 'Loyihalar, maqolalar, xakaton yutuqlari, ishga tushirilgan mahsulotlar.',
    },
  },
  {
    key: 'goals',
    rows: 2,
    placeholder: {
      en: 'e.g., Join an AI research lab this summer or connect with early-stage founders.',
      ru: 'Напр.: Попасть в ИИ-лабораторию летом или познакомиться с фаундерами.',
      uz: 'Mas.: Yozda AI tadqiqot laboratoriyasiga qo‘shilish yoki asoschilar bilan tanishish.',
    },
  },
  {
    key: 'links',
    placeholder: {
      en: 'GitHub, portfolio, LinkedIn, Google Scholar URLs',
      ru: 'Ссылки на GitHub, портфолио, LinkedIn, Scholar',
      uz: 'GitHub, portfolio, LinkedIn, Scholar havolalari',
    },
  },
  {
    key: 'tonePreference',
    rows: 2,
    placeholder: {
      en: 'e.g., Concise, humble, direct, no exclamation marks, warm professional tone.',
      ru: 'Напр.: Коротко, уважительно, по делу, без лишних восклицательных знаков.',
      uz: 'Mas.: Qisqa, samimiy, aniq, ortiqcha undov belgilarsiz.',
    },
  },
  {
    key: 'signature',
    rows: 3,
    placeholder: {
      en: 'Best,\nYour Name\nUniversity / Links',
      ru: 'С уважением,\nВаше имя\nУниверситет / Ссылки',
      uz: 'Hurmat bilan,\nIsmingiz\nUniversitet / Havolalar',
    },
  },
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  agentConfig,
  onSaveProfile,
}) => {
  const { lang } = useI18n();
  const [draft, setDraft] = useState<OutreachProfile>(profile);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ProfileUpdateProposal | null>(null);
  const [chatHistory, setChatHistory] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([]);

  // Sync draft when external profile updates (e.g. from Studio drawer or reload)
  React.useEffect(() => {
    setDraft(profile);
  }, [profile.updatedAt]);

  const filledCount = countFilledProfileFields({
    fullName: draft.fullName,
    headline: draft.headline,
    bio: draft.bio,
    education: draft.education,
    skills: draft.skills,
    achievements: draft.achievements,
    goals: draft.goals,
    links: draft.links,
    tonePreference: draft.tonePreference,
    signature: draft.signature,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const saved = await onSaveProfile(draft);
      setDraft(saved);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const message = chatInput.trim();
    if (!message || chatLoading) return;

    setChatLoading(true);
    setChatError(null);
    setProposal(null);
    setChatHistory((prev) => [...prev, { role: 'user', text: message }]);
    setChatInput('');

    try {
      const model =
        agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel;
      const res = await fetch('/api/v1/profile/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          currentProfile: draft,
          model,
          lang,
        }),
      });
      const data = (await res.json()) as ProfileUpdateProposal & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not analyze update.');
      setProposal(data);
      setChatHistory((prev) => [...prev, { role: 'ai', text: data.assistantMessage }]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleApplyProposal = async () => {
    if (!proposal) return;
    setSaving(true);
    setChatError(null);
    try {
      const merged: OutreachProfile = {
        ...draft,
        ...proposal.updatedFields,
      };
      const saved = await onSaveProfile(merged);
      setDraft(saved);
      setProposal(null);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2600);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not save proposed changes.');
    } finally {
      setSaving(false);
    }
  };

  const proposedEntries = proposal
    ? (Object.entries(proposal.updatedFields) as Array<[ProfileEditableField, string]>)
    : [];

  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 pb-24 sm:px-6 sm:pt-8 md:pb-14">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            {tr(lang, {
              en: 'Profile Memory',
              ru: 'Память профиля',
              uz: 'Profil xotirasi',
            })}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {tr(lang, {
              en: 'Saved once, remembered across every outreach search and cold email draft.',
              ru: 'Сохраните информацию о себе один раз — ИИ помнит её в каждом поиске и письме.',
              uz: 'Bir marta saqlang — AI har bir qidiruv va xat yozishda sizni eslab qoladi.',
            })}
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {filledCount}/10{' '}
          {tr(lang, { en: 'fields filled', ru: 'полей заполнено', uz: 'maydon to‘ldirilgan' })}
        </span>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Chat-to-Profile Assistant (top on mobile, sticky right on desktop) */}
        <section className="order-1 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:order-2 lg:col-span-5 lg:sticky lg:top-20">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-700" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-950">
              {tr(lang, {
                en: 'Write to AI to Update Your Profile',
                ru: 'Напишите ИИ, чтобы обновить профиль',
                uz: 'Profilni yangilash uchun AIga yozing',
              })}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {tr(lang, {
              en: 'Just tell it what changed in plain language—it prepares a diff for your approval before saving.',
              ru: 'Просто напишите обычными словами, что добавить или изменить — сначала увидите предпросмотр изменений.',
              uz: 'Oddiy tilda nima o‘zgarganini yozing — saqlashdan oldin o‘zgarishlarni ko‘rasiz.',
            })}
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {[
              tr(lang, {
                en: 'Add my 3.9 GPA and PyTorch project',
                ru: 'Добавь GPA 3.9 и проект на PyTorch',
                uz: 'GPA 3.9 va PyTorch loyihamni qo‘sh',
              }),
              tr(lang, {
                en: 'Make my tone concise and warm',
                ru: 'Сделай тон коротким и теплым',
                uz: 'Ohangimni qisqa va samimiy qil',
              }),
            ].map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setChatInput(example)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                {example}
              </button>
            ))}
          </div>

          {chatHistory.length > 0 && (
            <div className="mt-4 max-h-48 space-y-2 overflow-y-auto border-t border-slate-100 pt-3">
              {chatHistory.slice(-6).map((item, idx) => (
                <div
                  key={`${item.role}-${idx}`}
                  className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                    item.role === 'user'
                      ? 'ml-6 bg-slate-900 text-white'
                      : 'mr-6 bg-slate-100 text-slate-800'
                  }`}
                >
                  {item.text}
                </div>
              ))}
            </div>
          )}

          {proposal && (
            <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
              <p className="text-xs font-semibold text-slate-950">
                {tr(lang, {
                  en: 'Proposed Profile Changes',
                  ru: 'Предложенные изменения',
                  uz: 'Taklif etilgan o‘zgarishlar',
                })}
              </p>
              {proposedEntries.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-600">
                  {tr(lang, {
                    en: 'No field edits were needed.',
                    ru: 'Новых изменений полей не требуется.',
                    uz: 'Maydonlarni o‘zgartirish kerak emas.',
                  })}
                </p>
              ) : (
                <div className="mt-2.5 space-y-2 text-xs">
                  {proposedEntries.map(([field, nextVal]) => (
                    <div key={field} className="rounded-lg bg-white p-2.5 border border-slate-200">
                      <p className="font-semibold text-slate-950">
                        {getProfileFieldLabel(field, lang)}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-slate-700">{nextVal}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-3 flex items-center gap-2">
                {proposedEntries.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleApplyProposal()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr(lang, { en: 'Apply to Profile', ru: 'Применить', uz: 'Profilga qo‘llash' })}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="min-h-[38px] rounded-lg px-3 text-xs font-medium text-slate-600 hover:bg-white"
                >
                  {tr(lang, { en: 'Discard', ru: 'Отмена', uz: 'Bekor qilish' })}
                </button>
              </div>
            </div>
          )}

          {chatError && (
            <p className="mt-3 flex items-start gap-1.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{chatError}</span>
            </p>
          )}

          <form onSubmit={(e) => void handleSendChat(e)} className="mt-4 space-y-2">
            <textarea
              rows={2}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={tr(lang, {
                en: 'e.g., Add to my achievements that I won our university AI hackathon...',
                ru: 'Напр.: Добавь в достижения победу на университетском хакатоне по ИИ...',
                uz: 'Mas.: Yutuqlarimga universitet AI xakatonida g‘olib bo‘lganimni qo‘sh...',
              })}
              className="w-full resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {chatLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {tr(lang, {
                en: 'Draft Profile Update',
                ru: 'Подготовить обновление',
                uz: 'Yangilanishni tayyorlash',
              })}
            </button>
          </form>
        </section>

        {/* Full Editable Profile Form */}
        <form
          onSubmit={(e) => void handleSave(e)}
          className="order-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:order-1 lg:col-span-7"
        >
          <div className="space-y-4">
            {FIELD_ORDER.map(({ key, rows, placeholder }) => (
              <div key={key}>
                <label
                  htmlFor={`profile-${key}`}
                  className="block text-xs font-semibold text-slate-800"
                >
                  {getProfileFieldLabel(key, lang)}
                </label>
                {rows ? (
                  <textarea
                    id={`profile-${key}`}
                    rows={rows}
                    value={draft[key]}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                    placeholder={tr(lang, placeholder)}
                    className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-base sm:text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                ) : (
                  <input
                    id={`profile-${key}`}
                    type="text"
                    value={draft[key]}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                    placeholder={tr(lang, placeholder)}
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                )}
              </div>
            ))}
          </div>

          {error && (
            <p className="mt-4 flex items-center gap-1.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="text-xs">
              {savedNotice ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {tr(lang, { en: 'Profile saved', ru: 'Профиль сохранен', uz: 'Profil saqlandi' })}
                </span>
              ) : (
                <span className="text-slate-500">
                  {tr(lang, {
                    en: 'Synced to your private workspace',
                    ru: 'Сохраняется в вашем личном пространстве',
                    uz: 'Shaxsiy ish maydoningizga saqlanadi',
                  })}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              {tr(lang, { en: 'Save Profile', ru: 'Сохранить профиль', uz: 'Profilni saqlash' })}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
};
