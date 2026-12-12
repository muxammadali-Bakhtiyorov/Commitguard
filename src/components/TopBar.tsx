import React from 'react';
import type { User } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

export type ActiveTab = 'reply' | 'rules';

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
  const scrollToHowItWorks = () => {
    document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
  };

  if (!user) {
    return (
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3">
          <a
            href="#top"
            className="text-left text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
          >
            CommitGuard
          </a>

          <nav aria-label="Landing navigation" className="hidden items-center gap-7 sm:flex">
            <a
              href="#top"
              className="py-1 text-sm font-medium text-slate-950 whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <button
              type="button"
              onClick={scrollToHowItWorks}
              className="py-1 text-sm font-medium text-slate-500 transition-colors hover:text-slate-950 whitespace-nowrap shrink-0"
            >
              How It Works
            </button>
          </nav>

          <GoogleSignInButton
            onClick={onSignIn}
            disabled={signingIn}
            label={signingIn ? 'Signing in...' : 'Sign in with Google'}
          />
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-3">
        <button
          type="button"
          onClick={() => onSelectTab('reply')}
          className="text-left text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
        >
          CommitGuard
        </button>

        <nav aria-label="Workspace navigation" className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onSelectTab('reply')}
            className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'reply' ? 'text-slate-950' : 'text-slate-500 hover:text-slate-950'
            }`}
          >
            Write Reply
            {activeTab === 'reply' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-slate-950"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('rules')}
            className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'rules' ? 'text-slate-950' : 'text-slate-500 hover:text-slate-950'
            }`}
          >
            My Rules
            {activeTab === 'rules' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-slate-950"
              />
            )}
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden text-xs text-slate-500 md:inline truncate max-w-[200px]">
            {user.email}
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
};
