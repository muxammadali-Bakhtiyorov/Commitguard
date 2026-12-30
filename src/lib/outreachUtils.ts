import type { AccessibleModelId, AppLang, LeadStatus, ProfileEditableField } from '../shared/types.ts';
import { tr } from './i18n.tsx';

export function safeHttpUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function isValidEmailAddress(raw?: string | null): boolean {
  if (!raw) return false;
  return /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(raw.trim());
}

export function getModelLabel(modelId: AccessibleModelId): string {
  if (modelId === 'gemini-4-hydrogen') return 'Gemini 4 Hydrogen';
  if (modelId === 'gemini-3.5-flash-lite') return 'Gemini 3.5 Flash Lite';
  return 'Gemini Helium';
}

export function getLeadStatusLabel(status: LeadStatus, lang: AppLang): string {
  switch (status) {
    case 'discovered':
      return tr(lang, { en: 'Discovered', ru: 'Найден', uz: 'Topilgan' });
    case 'draft_ready':
      return tr(lang, { en: 'Draft Ready', ru: 'Черновик готов', uz: 'Qoralama tayyor' });
    case 'gmail_draft':
      return tr(lang, { en: 'Saved in Gmail', ru: 'В черновиках Gmail', uz: 'Gmail qoralamada' });
    case 'sent':
      return tr(lang, { en: 'Sent', ru: 'Отправлено', uz: 'Yuborildi' });
    case 'replied':
      return tr(lang, { en: 'Replied', ru: 'Есть ответ', uz: 'Javob keldi' });
    case 'skipped':
      return tr(lang, { en: 'Skipped', ru: 'Пропущен', uz: 'O‘tkazib yuborilgan' });
  }
}

export function getLeadStatusClass(status: LeadStatus): string {
  switch (status) {
    case 'sent':
    case 'replied':
      return 'text-emerald-700';
    case 'gmail_draft':
      return 'text-blue-700';
    case 'draft_ready':
      return 'text-slate-900';
    case 'skipped':
      return 'text-slate-400';
    default:
      return 'text-slate-600';
  }
}

export function getProfileFieldLabel(field: ProfileEditableField, lang: AppLang): string {
  switch (field) {
    case 'fullName':
      return tr(lang, { en: 'Full name', ru: 'Имя и фамилия', uz: 'To‘liq ism' });
    case 'headline':
      return tr(lang, { en: 'Headline / Role', ru: 'Статус / роль', uz: 'Lavozim / yo‘nalish' });
    case 'bio':
      return tr(lang, { en: 'About me', ru: 'О себе', uz: 'Men haqimda' });
    case 'education':
      return tr(lang, { en: 'Education', ru: 'Образование', uz: 'Ta’lim' });
    case 'skills':
      return tr(lang, { en: 'Skills & tools', ru: 'Навыки и инструменты', uz: 'Ko‘nikma va vositalar' });
    case 'achievements':
      return tr(lang, { en: 'Projects & achievements', ru: 'Проекты и достижения', uz: 'Loyihalar va yutuqlar' });
    case 'goals':
      return tr(lang, { en: 'Current goals', ru: 'Текущие цели', uz: 'Joriy maqsadlar' });
    case 'links':
      return tr(lang, { en: 'Links & portfolio', ru: 'Ссылки и портфолио', uz: 'Havolalar va portfolio' });
    case 'tonePreference':
      return tr(lang, { en: 'Writing tone', ru: 'Тон писем', uz: 'Xat ohangi' });
    case 'signature':
      return tr(lang, { en: 'Email signature', ru: 'Подпись письма', uz: 'Xat imzosi' });
  }
}

export function countFilledProfileFields(profile: Record<string, string>): number {
  const keys: ProfileEditableField[] = [
    'fullName',
    'headline',
    'bio',
    'education',
    'skills',
    'achievements',
    'goals',
    'links',
    'tonePreference',
    'signature',
  ];
  return keys.filter((k) => Boolean(profile[k]?.trim())).length;
}
