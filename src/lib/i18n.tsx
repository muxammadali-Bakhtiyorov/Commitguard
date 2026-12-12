import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AppLang } from '../shared/types.ts';

const LANG_STORAGE_KEY = 'commitguard_lang';

export function getSavedLang(): AppLang {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'ru' || stored === 'en') return stored;
  } catch {
    // Ignore storage errors
  }
  return 'en';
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
    const desc =
      lang === 'ru'
        ? 'Надежный помощник для деловой переписки: без воды и опасных обещаний.'
        : 'Zero-slop, commitment-safe business communication guardrail.';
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
      aria-label={lang === 'ru' ? 'Выбор языка' : 'Language selector'}
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 shrink-0"
    >
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        className={`rounded-md px-2 py-1 text-[11px] font-semibold tracking-wide transition-colors ${
          lang === 'en'
            ? 'bg-white text-slate-950 shadow-xs'
            : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('ru')}
        aria-pressed={lang === 'ru'}
        className={`rounded-md px-2 py-1 text-[11px] font-semibold tracking-wide transition-colors ${
          lang === 'ru'
            ? 'bg-white text-slate-950 shadow-xs'
            : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        RU
      </button>
    </div>
  );
};
