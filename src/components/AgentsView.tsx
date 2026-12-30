import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  MailCheck,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import { tr, useI18n } from '../lib/i18n.tsx';
import { getModelLabel } from '../lib/outreachUtils.ts';
import { ACCESSIBLE_MODELS } from '../shared/models.ts';
import type {
  AccessibleModelId,
  AccessibleModelSpec,
  AgentConfig,
  AiProviderId,
  OutreachLogEntry,
  ServerAiStatus,
} from '../shared/types.ts';

interface AgentsViewProps {
  agentConfig: AgentConfig;
  logs: OutreachLogEntry[];
  gmailConnected: boolean;
  gmailLinked: boolean;
  onSaveConfig: (next: Partial<AgentConfig>) => Promise<AgentConfig>;
  onConnectGmail: () => Promise<string | null>;
}

const PROVIDER_GROUPS: Array<{
  id: AiProviderId;
  label: { en: string; ru: string; uz: string };
}> = [
  {
    id: 'gemini',
    label: {
      en: 'Gemini (Free Tier · Web Search + PDF)',
      ru: 'Gemini (Бесплатный тариф · Поиск + PDF)',
      uz: 'Gemini (Bepul tarif · Qidiruv + PDF)',
    },
  },
  {
    id: 'openrouter',
    label: {
      en: 'OpenRouter (Free Open-Weight Models)',
      ru: 'OpenRouter (Бесплатные open-weight модели)',
      uz: 'OpenRouter (Bepul ochiq modellar)',
    },
  },
  {
    id: 'groq',
    label: {
      en: 'Groq (Fast Free Open-Weight Models)',
      ru: 'Groq (Быстрые бесплатные модели)',
      uz: 'Groq (Tez bepul ochiq modellar)',
    },
  },
  {
    id: 'custom',
    label: {
      en: 'Custom OpenAI-Compatible Endpoint',
      ru: 'Свой OpenAI-совместимый сервер',
      uz: 'Maxsus OpenAI-mos server',
    },
  },
];

export const AgentsView: React.FC<AgentsViewProps> = ({
  agentConfig,
  logs,
  gmailConnected,
  gmailLinked,
  onSaveConfig,
  onConnectGmail,
}) => {
  const { lang } = useI18n();
  const [draft, setDraft] = useState<AgentConfig>(agentConfig);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [status, setStatus] = useState<ServerAiStatus>({
    primaryKeyConfigured: false,
    scoutKeyConfigured: false,
    openrouterKeyConfigured: false,
    groqKeyConfigured: false,
    customConfigured: false,
    customModelLabel: '',
    models: ACCESSIBLE_MODELS,
  });
  const [statusLoaded, setStatusLoaded] = useState(false);

  useEffect(() => {
    setDraft(agentConfig);
  }, [agentConfig.updatedAt]);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/ai/status')
      .then((res) => res.json())
      .then((data: ServerAiStatus) => {
        if (!active) return;
        setStatus({
          primaryKeyConfigured: Boolean(data.primaryKeyConfigured),
          scoutKeyConfigured: Boolean(data.scoutKeyConfigured),
          openrouterKeyConfigured: Boolean(data.openrouterKeyConfigured),
          groqKeyConfigured: Boolean(data.groqKeyConfigured),
          customConfigured: Boolean(data.customConfigured),
          customModelLabel: typeof data.customModelLabel === 'string' ? data.customModelLabel : '',
          models:
            Array.isArray(data.models) && data.models.length > 0 ? data.models : ACCESSIBLE_MODELS,
        });
        setStatusLoaded(true);
      })
      .catch(() => {
        if (active) setStatusLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const renderGroupedModelOptions = (models: AccessibleModelSpec[], searchOnly = false) =>
    PROVIDER_GROUPS.map((group) => {
      const items = models.filter(
        (m) => m.provider === group.id && (!searchOnly || m.supportsSearch)
      );
      if (items.length === 0) return null;
      return (
        <optgroup key={group.id} label={tr(lang, group.label)}>
          {items.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id === 'custom-openai' && status.customModelLabel
                ? `${m.label} (${status.customModelLabel})`
                : m.label}
            </option>
          ))}
        </optgroup>
      );
    });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const saved = await onSaveConfig(draft);
      setDraft(saved);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2600);
    } finally {
      setSaving(false);
    }
  };

  const handleGmailClick = async () => {
    setConnectingGmail(true);
    try {
      await onConnectGmail();
    } finally {
      setConnectingGmail(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-24 sm:px-6 sm:pt-8 md:pb-14">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          {tr(lang, { en: 'AI Setup', ru: 'Настройка ИИ', uz: 'AI sozlamalari' })}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {tr(lang, {
            en: 'Choose whether one AI handles everything or two specialized AIs split research and writing.',
            ru: 'Выберите, работает ли один ИИ сразу или два отдельных ИИ делят поиск и написание писем.',
            uz: 'Bitta AI barchasini bajarishini yoki ikki AI qidiruv va yozishni bo‘lib olishini tanlang.',
          })}
        </p>
      </div>

      <form onSubmit={(e) => void handleSave(e)} className="mt-6 space-y-6">
        {/* Mode Switch */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-950">
            {tr(lang, { en: 'Agent Mode', ru: 'Режим агентов', uz: 'Agent rejimi' })}
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setDraft((prev) => ({ ...prev, mode: 'dual' }))}
              className={`rounded-xl border p-4 text-left transition-colors ${
                draft.mode === 'dual'
                  ? 'border-blue-700 bg-blue-50/50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-950">
                  {tr(lang, {
                    en: 'Dual AI: Scout + Writer',
                    ru: 'Два ИИ: Scout + Writer',
                    uz: 'Ikki AI: Scout + Writer',
                  })}
                </span>
                {draft.mode === 'dual' && (
                  <CheckCircle2 className="h-4 w-4 text-blue-700" aria-hidden="true" />
                )}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                {tr(lang, {
                  en: 'Scout AI searches the live web for real contacts & public emails. Writer AI drafts tailored outreach from your profile.',
                  ru: 'Scout AI ищет реальные контакты и публичные адреса. Writer AI пишет живые письма на основе вашего профиля.',
                  uz: 'Scout AI haqiqiy kontaktlar va ochiq emaillarni qidiradi. Writer AI profilingiz asosida xat yozadi.',
                })}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDraft((prev) => ({ ...prev, mode: 'single' }))}
              className={`rounded-xl border p-4 text-left transition-colors ${
                draft.mode === 'single'
                  ? 'border-blue-700 bg-blue-50/50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-950">
                  {tr(lang, {
                    en: 'Single AI: All-in-One',
                    ru: 'Один ИИ: всё в одном',
                    uz: 'Bitta AI: hammasi birida',
                  })}
                </span>
                {draft.mode === 'single' && (
                  <CheckCircle2 className="h-4 w-4 text-blue-700" aria-hidden="true" />
                )}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                {tr(lang, {
                  en: 'One accessible model searches contacts and drafts every email using your primary server key.',
                  ru: 'Одна доступная модель ищет контакты и пишет все письма через основной ключ.',
                  uz: 'Bitta model ham qidiruvni, ham xat yozishni asosiy kalit orqali bajaradi.',
                })}
              </p>
            </button>
          </div>

          {/* Model Pickers */}
          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
            {draft.mode === 'dual' ? (
              <>
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Search className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                    {tr(lang, {
                      en: 'Scout AI Model (Research)',
                      ru: 'Модель Scout AI (поиск)',
                      uz: 'Scout AI modeli (qidiruv)',
                    })}
                  </label>
                  <select
                    value={draft.scoutModel}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        scoutModel: e.target.value as AccessibleModelId,
                      }))
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {renderGroupedModelOptions(status.models, true)}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {tr(lang, {
                      en: 'Live web search uses Gemini grounding for verified public emails and links.',
                      ru: 'Живой поиск использует Gemini для проверки публичных адресов и ссылок.',
                      uz: 'Jonli veb-qidiruv ochiq email va havolalarni tekshirish uchun Geminidan foydalanadi.',
                    })}
                  </p>
                </div>
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Sparkles className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                    {tr(lang, {
                      en: 'Writer AI Model (Emails & Profile)',
                      ru: 'Модель Writer AI (письма и профиль)',
                      uz: 'Writer AI modeli (xatlar va profil)',
                    })}
                  </label>
                  <select
                    value={draft.writerModel}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        writerModel: e.target.value as AccessibleModelId,
                      }))
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {renderGroupedModelOptions(status.models, false)}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {tr(lang, {
                      en: 'Supports Gemini, free OpenRouter open-weight models, Groq, or your own OpenAI-compatible server.',
                      ru: 'Поддерживаются Gemini, бесплатные open-weight модели OpenRouter, Groq и свой OpenAI-совместимый сервер.',
                      uz: 'Gemini, bepul OpenRouter ochiq modellari, Groq yoki maxsus OpenAI-mos serverni qo‘llab-quvvatlaydi.',
                    })}
                  </p>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-800">
                  {tr(lang, {
                    en: 'Primary AI Model',
                    ru: 'Основная модель ИИ',
                    uz: 'Asosiy AI modeli',
                  })}
                </label>
                <select
                  value={draft.primaryModel}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      primaryModel: e.target.value as AccessibleModelId,
                    }))
                  }
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {renderGroupedModelOptions(status.models, false)}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  {tr(lang, {
                    en: 'Non-Gemini models write emails and update your profile directly; live web search and PDF scanning still use Gemini if GEMINI_API_KEY is set.',
                    ru: 'Сторонние модели пишут письма и обновляют профиль напрямую; веб-поиск и чтение PDF используют Gemini при наличии GEMINI_API_KEY.',
                    uz: 'Boshqa modellar xat yozadi va profilni yangilaydi; jonli qidiruv va PDF o‘qish esa GEMINI_API_KEY bo‘lsa Geminida ishlaydi.',
                  })}
                </p>
              </div>
            )}
          </div>

          {/* Defaults */}
          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {tr(lang, {
                  en: 'Default contacts per run',
                  ru: 'Контактов по умолчанию',
                  uz: 'Standart kontaktlar soni',
                })}
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={draft.defaultLeadCount}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    defaultLeadCount: Math.max(1, Math.min(10, Number(e.target.value) || 4)),
                  }))
                }
                className="mt-1.5 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {tr(lang, {
                  en: 'Daily send guide',
                  ru: 'Лимит отправок в день',
                  uz: 'Kunlik yuborish chegarasi',
                })}
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.dailySendLimit}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    dailySendLimit: Math.max(1, Math.min(100, Number(e.target.value) || 20)),
                  }))
                }
                className="mt-1.5 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm tabular-nums"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 self-end pb-2 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={draft.autoIncludeSignature}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, autoIncludeSignature: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>
                {tr(lang, {
                  en: 'Append profile signature',
                  ru: 'Добавлять подпись из профиля',
                  uz: 'Profil imzosini qo‘shish',
                })}
              </span>
            </label>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-xs font-semibold text-emerald-700">
              {savedNotice
                ? tr(lang, { en: 'AI setup saved', ru: 'Настройки сохранены', uz: 'Sozlamalar saqlandi' })
                : ''}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              {tr(lang, { en: 'Save AI Setup', ru: 'Сохранить настройки', uz: 'Saqlash' })}
            </button>
          </div>
        </section>

        {/* Read-only Server Key Configuration Status */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-950">
              {tr(lang, {
                en: 'API Key Connections (Bring Your Own Keys)',
                ru: 'Подключение своих ключей API',
                uz: 'O‘z API kalitlaringiz ulanishi',
              })}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {tr(lang, {
              en: 'For security, keys are never entered in the browser or stored in your profile. Add your own keys in Settings > Secrets and our server routes every request privately.',
              ru: 'Для безопасности ключи не вводятся в браузере и не сохраняются в профиле. Добавляйте свои ключи в Settings > Secrets — сервер отправляет запросы напрямую.',
              uz: 'Xavfsizlik uchun kalitlar brauzerga kiritilmaydi va profilda saqlanmaydi. O‘z kalitlaringizni Settings > Secrets bo‘limiga qo‘shing — server so‘rovlarni xavfsiz yuboradi.',
            })}
          </p>

          <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-mono font-semibold text-slate-900">GEMINI_API_KEY</p>
                <p className="text-slate-500">
                  {tr(lang, {
                    en: 'Gemini primary key (web search, PDF reading, writing)',
                    ru: 'Основной ключ Gemini (веб-поиск, чтение PDF, письма)',
                    uz: 'Asosiy Gemini kaliti (qidiruv, PDF o‘qish, xatlar)',
                  })}
                </p>
              </div>
              <span
                className={`shrink-0 font-semibold ${
                  !statusLoaded
                    ? 'text-slate-400'
                    : status.primaryKeyConfigured
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                }`}
              >
                {!statusLoaded
                  ? '...'
                  : status.primaryKeyConfigured
                    ? tr(lang, { en: 'Attached', ru: 'Подключен', uz: 'Ulangan' })
                    : tr(lang, { en: 'Add in Settings > Secrets', ru: 'Добавьте в Secrets', uz: 'Secrets ga qo‘shing' })}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-mono font-semibold text-slate-900">GEMINI_SCOUT_API_KEY</p>
                <p className="text-slate-500">
                  {tr(lang, {
                    en: 'Optional second Gemini key dedicated to Scout AI search',
                    ru: 'Опциональный второй ключ Gemini для поиска Scout AI',
                    uz: 'Scout AI qidiruvi uchun ixtiyoriy ikkinchi Gemini kaliti',
                  })}
                </p>
              </div>
              <span
                className={`shrink-0 font-semibold ${
                  !statusLoaded
                    ? 'text-slate-400'
                    : status.scoutKeyConfigured
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                }`}
              >
                {!statusLoaded
                  ? '...'
                  : status.scoutKeyConfigured
                    ? tr(lang, { en: 'Separate key attached', ru: 'Отдельный ключ', uz: 'Alohida kalit' })
                    : tr(lang, { en: 'Optional', ru: 'Опционально', uz: 'Ixtiyoriy' })}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-mono font-semibold text-slate-900">OPENROUTER_API_KEY</p>
                <p className="text-slate-500">
                  {tr(lang, {
                    en: 'Free open-weight models (Gemma 4, Nemotron, GLM, Auto-Free)',
                    ru: 'Бесплатные open-weight модели (Gemma 4, Nemotron, GLM, Auto-Free)',
                    uz: 'Bepul ochiq modellar (Gemma 4, Nemotron, GLM, Auto-Free)',
                  })}
                </p>
              </div>
              <span
                className={`shrink-0 font-semibold ${
                  !statusLoaded
                    ? 'text-slate-400'
                    : status.openrouterKeyConfigured
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                }`}
              >
                {!statusLoaded
                  ? '...'
                  : status.openrouterKeyConfigured
                    ? tr(lang, { en: 'Attached', ru: 'Подключен', uz: 'Ulangan' })
                    : tr(lang, { en: 'Optional', ru: 'Опционально', uz: 'Ixtiyoriy' })}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-mono font-semibold text-slate-900">GROQ_API_KEY</p>
                <p className="text-slate-500">
                  {tr(lang, {
                    en: 'Fast free-tier open-weight models (GPT-OSS 120B/20B, Qwen 3.8)',
                    ru: 'Быстрые бесплатные модели (GPT-OSS 120B/20B, Qwen 3.8)',
                    uz: 'Tez bepul modellar (GPT-OSS 120B/20B, Qwen 3.8)',
                  })}
                </p>
              </div>
              <span
                className={`shrink-0 font-semibold ${
                  !statusLoaded
                    ? 'text-slate-400'
                    : status.groqKeyConfigured
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                }`}
              >
                {!statusLoaded
                  ? '...'
                  : status.groqKeyConfigured
                    ? tr(lang, { en: 'Attached', ru: 'Подключен', uz: 'Ulangan' })
                    : tr(lang, { en: 'Optional', ru: 'Опционально', uz: 'Ixtiyoriy' })}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-mono font-semibold text-slate-900">
                  CUSTOM_AI_BASE_URL · CUSTOM_AI_API_KEY
                </p>
                <p className="text-slate-500">
                  {tr(lang, {
                    en: 'Any HTTPS OpenAI-compatible open-source host (plus optional CUSTOM_AI_MODEL)',
                    ru: 'Любой HTTPS OpenAI-совместимый сервер (и опционально CUSTOM_AI_MODEL)',
                    uz: 'Har qanday HTTPS OpenAI-mos ochiq server (va ixtiyoriy CUSTOM_AI_MODEL)',
                  })}
                </p>
              </div>
              <span
                className={`shrink-0 font-semibold ${
                  !statusLoaded
                    ? 'text-slate-400'
                    : status.customConfigured
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                }`}
              >
                {!statusLoaded
                  ? '...'
                  : status.customConfigured
                    ? tr(lang, { en: 'Attached', ru: 'Подключен', uz: 'Ulangan' })
                    : tr(lang, { en: 'Optional', ru: 'Опционально', uz: 'Ixtiyoriy' })}
              </span>
            </div>
          </div>

          <div className="mt-4 text-xs text-slate-500">
            {tr(lang, {
              en: `Active pairing: ${draft.mode === 'dual' ? `${getModelLabel(draft.scoutModel)} (Scout) + ${getModelLabel(draft.writerModel)} (Writer)` : `${getModelLabel(draft.primaryModel)} (All-in-One)`}`,
              ru: `Активная связка: ${draft.mode === 'dual' ? `${getModelLabel(draft.scoutModel)} (Scout) + ${getModelLabel(draft.writerModel)} (Writer)` : `${getModelLabel(draft.primaryModel)} (один ИИ)`}`,
              uz: `Faol juftlik: ${draft.mode === 'dual' ? `${getModelLabel(draft.scoutModel)} (Scout) + ${getModelLabel(draft.writerModel)} (Writer)` : `${getModelLabel(draft.primaryModel)} (bitta AI)`}`,
            })}
          </div>
        </section>

        {/* Gmail Connection */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
                <MailCheck className="h-4 w-4 text-slate-700" aria-hidden="true" />
                {tr(lang, { en: 'Gmail Outreach Connection', ru: 'Подключение Gmail', uz: 'Gmail ulanishi' })}
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                {gmailConnected
                  ? tr(lang, {
                      en: 'Gmail is active for this session. Emails only send after you confirm.',
                      ru: 'Gmail активен. Письма отправляются только после вашего подтверждения.',
                      uz: 'Gmail ushbu sessiya uchun faol. Xatlar faqat tasdiqlaganingizdan keyin yuboriladi.',
                    })
                  : gmailLinked
                    ? tr(lang, {
                        en: 'Previously linked. Reconnect to refresh your sending token.',
                        ru: 'Почта уже подключалась. Нажмите, чтобы обновить токен отправки.',
                        uz: 'Avval ulangan. Yuborish tokenini yangilash uchun qayta ulang.',
                      })
                    : tr(lang, {
                        en: 'Connect Gmail once to save drafts or send approved outreach directly.',
                        ru: 'Подключите Gmail один раз, чтобы сохранять черновики и отправлять письма.',
                        uz: 'Qoralamalar saqlash va xat yuborish uchun Gmailni bir marta ulang.',
                      })}
              </p>
            </div>
            <button
              type="button"
              disabled={connectingGmail}
              onClick={() => void handleGmailClick()}
              className={`min-h-[42px] shrink-0 rounded-xl px-4 text-xs font-semibold transition-colors ${
                gmailConnected
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-slate-950 text-white hover:bg-blue-700'
              }`}
            >
              {connectingGmail
                ? tr(lang, { en: 'Connecting...', ru: 'Подключение...', uz: 'Ulanmoqda...' })
                : gmailConnected
                  ? tr(lang, { en: 'Gmail Connected', ru: 'Gmail подключен', uz: 'Gmail ulangan' })
                  : gmailLinked
                    ? tr(lang, { en: 'Reconnect Gmail', ru: 'Обновить доступ', uz: 'Qayta ulash' })
                    : tr(lang, { en: 'Connect Gmail', ru: 'Подключить Gmail', uz: 'Gmail ulash' })}
            </button>
          </div>
        </section>

        {/* Recent Activity Log */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-950">
            {tr(lang, { en: 'Recent Outreach History', ru: 'История отправок', uz: 'Yuborishlar tarixi' })}
          </h2>
          {logs.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              {tr(lang, {
                en: 'Sent emails, saved Gmail drafts, and copies will appear here.',
                ru: 'Здесь появятся отправленные письма, черновики Gmail и скопированные тексты.',
                uz: 'Yuborilgan xatlar, Gmail qoralamalari va nusxalar shu yerda ko‘rinadi.',
              })}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">{tr(lang, { en: 'Recipient', ru: 'Получатель', uz: 'Qabul qiluvchi' })}</th>
                    <th className="py-2 pr-3">{tr(lang, { en: 'Subject', ru: 'Тема', uz: 'Mavzu' })}</th>
                    <th className="py-2 pr-3">{tr(lang, { en: 'Action', ru: 'Действие', uz: 'Amal' })}</th>
                    <th className="py-2 text-right">{tr(lang, { en: 'Date', ru: 'Дата', uz: 'Sana' })}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.slice(0, 20).map((entry) => (
                    <tr key={entry.logId}>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900">{entry.recipientName}</p>
                        {entry.recipientEmail && (
                          <p className="font-mono text-[11px] text-slate-500">{entry.recipientEmail}</p>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 max-w-[240px] truncate">
                        {entry.subject}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-800 whitespace-nowrap">
                        {entry.action === 'sent'
                          ? tr(lang, { en: 'Sent', ru: 'Отправлено', uz: 'Yuborilgan' })
                          : entry.action === 'gmail_draft'
                            ? tr(lang, { en: 'Gmail Draft', ru: 'Черновик Gmail', uz: 'Gmail qoralama' })
                            : tr(lang, { en: 'Copied', ru: 'Скопировано', uz: 'Nusxalandi' })}
                      </td>
                      <td className="py-2.5 text-right font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {new Date(entry.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </form>
    </main>
  );
};
