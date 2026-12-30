import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AppLang } from '../shared/types.ts';

const LANG_STORAGE_KEY = 'commitguard_lang';

export function getSavedLang(): AppLang {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'ru' || stored === 'en' || stored === 'uz') return stored;
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

export function tr<T>(lang: AppLang, copy: { en: T; ru: T; uz: T }): T {
  return copy[lang] ?? copy.en;
}

interface I18nContextValue {
  lang: AppLang;
  setLang: (next: AppLang) => void;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => undefined,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLang>(() => getSavedLang());

  const setLang = (next: AppLang) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
    }
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    const desc = tr(lang, {
      en: 'Automation, but with human factor. Dual-AI outreach platform that finds real contacts, remembers your profile, and drafts emails you approve.',
      ru: 'Автоматизация с человеческим фактором. Платформа из двух ИИ, которая находит реальные контакты, помнит ваш профиль и готовит письма под вашим контролем.',
      uz: 'Avtomatlashtirish, lekin inson omili bilan. Haqiqiy kontaktlarni topadigan, profilingizni eslab qoladigan va xatlarni sizning tasdig‘ingiz bilan tayyorlaydigan ikki AI platformasi.',
    });
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', desc);
  }, [lang]);

  return <I18nContext.Provider value={{ lang, setLang }}>{children}</I18nContext.Provider>;
};

export function useI18n() {
  return useContext(I18nContext);
}

export const LanguageToggle: React.FC = () => {
  const { lang, setLang } = useI18n();

  return (
    <div
      role="group"
      aria-label={tr(lang, {
        en: 'Language selector',
        ru: 'Выбор языка',
        uz: 'Tilni tanlash',
      })}
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 shrink-0"
    >
      {(['en', 'ru', 'uz'] as const).map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
          className={`rounded-md px-2 py-1 text-[11px] font-semibold tracking-wide transition-colors uppercase ${
            lang === code
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
};
