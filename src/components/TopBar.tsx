import React from 'react';
import type { User } from 'firebase/auth';
import {
  LogOut,
  Send,
  SlidersHorizontal,
  UserCircle2,
  Users,
} from 'lucide-react';
import { LanguageToggle, tr, useI18n } from '../lib/i18n.tsx';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

export type ActiveTab = 'studio' | 'contacts' | 'profile' | 'agents';

interface TopBarProps {
  user: User | null;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  signingIn?: boolean;
  contactsCount?: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  user,
  activeTab,
  onSelectTab,
  onSignIn,
  onSignOut,
  signingIn = false,
  contactsCount = 0,
}) => {
  const { lang } = useI18n();

  const scrollToHowItWorks = () => {
    document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
  };

  if (!user) {
    return (
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:gap-8 sm:px-6 sm:py-3">
          <a
            href="#top"
            className="text-left text-base font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 sm:text-lg"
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

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <LanguageToggle />
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={signingIn}
              compactLabel={
                signingIn
                  ? tr(lang, { en: 'Opening...', ru: 'Вход...', uz: 'Kirish...' })
                  : tr(lang, { en: 'Sign in', ru: 'Войти', uz: 'Kirish' })
              }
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

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    count?: number;
    Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  }> = [
    {
      id: 'studio',
      label: tr(lang, { en: 'Studio', ru: 'Студия', uz: 'Studiya' }),
      mobileLabel: tr(lang, { en: 'Studio', ru: 'Студия', uz: 'Studiya' }),
      Icon: Send,
    },
    {
      id: 'contacts',
      label: tr(lang, { en: 'Contacts', ru: 'Контакты', uz: 'Kontaktlar' }),
      mobileLabel: tr(lang, { en: 'Contacts', ru: 'Контакты', uz: 'Kontaktlar' }),
      count: contactsCount > 0 ? contactsCount : undefined,
      Icon: Users,
    },
    {
      id: 'profile',
      label: tr(lang, { en: 'Profile', ru: 'Профиль', uz: 'Profil' }),
      mobileLabel: tr(lang, { en: 'Profile', ru: 'Профиль', uz: 'Profil' }),
      Icon: UserCircle2,
    },
    {
      id: 'agents',
      label: tr(lang, { en: 'AI Setup', ru: 'Настройка ИИ', uz: 'AI sozlama' }),
      mobileLabel: tr(lang, { en: 'AI Setup', ru: 'ИИ', uz: 'AI' }),
      Icon: SlidersHorizontal,
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-13 max-w-6xl items-center justify-between gap-3 px-4 sm:h-auto sm:gap-8 sm:px-6 sm:py-3">
          <button
            type="button"
            onClick={() => onSelectTab('studio')}
            className="text-left text-base font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 sm:text-lg"
          >
            CommitGuard
          </button>

          {/* Desktop 3-Zone Navigation */}
          <nav
            aria-label={tr(lang, {
              en: 'Workspace navigation',
              ru: 'Навигация по рабочему пространству',
              uz: 'Ish maydoni navigatsiyasi',
            })}
            className="hidden md:flex items-center gap-7"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative flex items-center gap-1.5 py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-slate-950' : 'text-slate-500 hover:text-slate-950'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined && (
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {item.count}
                    </span>
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-slate-950"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <LanguageToggle />
            <span className="hidden text-xs text-slate-500 lg:inline truncate max-w-[160px]">
              {user.email}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              aria-label={tr(lang, { en: 'Sign Out', ru: 'Выйти', uz: 'Chiqish' })}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {tr(lang, { en: 'Sign Out', ru: 'Выйти', uz: 'Chiqish' })}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (4 tabs, compact height) */}
      <nav
        aria-label={tr(lang, {
          en: 'Mobile workspace navigation',
          ru: 'Мобильная навигация',
          uz: 'Mobil navigatsiya',
        })}
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-4 items-stretch">
          {navItems.map(({ id, mobileLabel, count, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 pt-1.5 pb-1 transition-colors ${
                  active ? 'text-blue-700' : 'text-slate-500 active:text-slate-900'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-0.5 rounded-b-full bg-blue-700"
                  />
                )}
                <div className="relative">
                  <Icon className="h-[19px] w-[19px] shrink-0" aria-hidden={true} />
                  {count !== undefined && (
                    <span className="absolute -top-1 -right-2.5 font-mono text-[9px] font-semibold text-blue-700 tabular-nums">
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                </div>
                <span className="max-w-full truncate text-[10px] font-semibold tracking-tight leading-tight">
                  {mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
