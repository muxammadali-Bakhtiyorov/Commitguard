import React from 'react';
import type { User } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import { LanguageToggle, tr, useI18n } from '../lib/i18n.tsx';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

export type ActiveTab = 'email' | 'message' | 'products' | 'projects' | 'rules';

interface TopBarProps {
  user: User | null;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  signingIn?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  user,
  activeTab,
  onSelectTab,
  onSignIn,
  onSignOut,
  signingIn = false,
}) => {
  const { lang } = useI18n();

  const scrollToHowItWorks = () => {
    document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
  };

  if (!user) {
    return (
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3 sm:gap-8">
          <a
            href="#top"
            className="text-left text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
          >
            CommitGuard
          </a>

          <nav
            aria-label={tr(lang, {
              en: 'Landing navigation',
              ru: 'Навигация по главной странице',
              uz: 'Bosh sahifa navigatsiyasi',
            })}
            className="hidden items-center gap-7 sm:flex"
          >
            <a
              href="#top"
              className="py-1 text-sm font-medium text-slate-950 whitespace-nowrap shrink-0"
            >
              {tr(lang, { en: 'Overview', ru: 'Обзор', uz: 'Umumiy' })}
            </a>
            <button
              type="button"
              onClick={scrollToHowItWorks}
              className="py-1 text-sm font-medium text-slate-500 transition-colors hover:text-slate-950 whitespace-nowrap shrink-0"
            >
              {tr(lang, { en: 'How It Works', ru: 'Как это работает', uz: 'Qanday ishlaydi' })}
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <LanguageToggle />
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={signingIn}
              label={
                signingIn
                  ? tr(lang, { en: 'Signing in...', ru: 'Вход...', uz: 'Kirilmoqda...' })
                  : tr(lang, {
                      en: 'Sign in with Google',
                      ru: 'Войти через Google',
                      uz: 'Google orqali kirish',
                    })
              }
            />
          </div>
        </div>
      </header>
    );
  }

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    {
      id: 'email',
      label: tr(lang, { en: 'Email Replies', ru: 'Ответы на письма', uz: 'Email javoblari' }),
    },
    {
      id: 'message',
      label: tr(lang, { en: 'Quick Messages', ru: 'Быстрые сообщения', uz: 'Tezkor xabarlar' }),
    },
    {
      id: 'products',
      label: tr(lang, { en: 'Products', ru: 'Продукты', uz: 'Mahsulotlar' }),
    },
    {
      id: 'projects',
      label: tr(lang, { en: 'Projects', ru: 'Проекты', uz: 'Loyihalar' }),
    },
    {
      id: 'rules',
      label: tr(lang, { en: 'Business & Rules', ru: 'Бизнес и правила', uz: 'Biznes va qoidalar' }),
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3 sm:gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('email')}
          className="text-left text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
        >
          CommitGuard
        </button>

        <nav
          aria-label={tr(lang, {
            en: 'Workspace navigation',
            ru: 'Навигация по рабочему пространству',
            uz: 'Ish maydoni navigatsiyasi',
          })}
          className="flex items-center gap-3 sm:gap-6 overflow-x-auto"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-1 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === item.id ? 'text-slate-950' : 'text-slate-500 hover:text-slate-950'
              }`}
            >
              {item.label}
              {activeTab === item.id && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-slate-950"
                />
              )}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <LanguageToggle />
          <span className="hidden text-xs text-slate-500 md:inline truncate max-w-[160px]">
            {user.email}
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">
              {tr(lang, { en: 'Sign Out', ru: 'Выйти', uz: 'Chiqish' })}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
