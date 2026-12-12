import React from 'react';

export type ActiveTab = 'home' | 'reply' | 'rules';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}

export const TopBar: React.FC<TopBarProps> = ({ activeTab, onSelectTab }) => {
  const scrollToHowItWorks = () => {
    if (activeTab !== 'home') {
      onSelectTab('home');
      setTimeout(() => {
        document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
    } else {
      document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3.5">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="text-left text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
        >
          CommitGuard
        </button>

        <nav aria-label="Primary navigation" className="flex items-center gap-4 sm:gap-7">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className={`relative py-1 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'home' ? 'text-slate-950' : 'text-slate-500 hover:text-slate-950'
            }`}
          >
            Overview
            {activeTab === 'home' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-slate-950"
              />
            )}
          </button>

          <button
            type="button"
            onClick={scrollToHowItWorks}
            className="hidden py-1 text-sm font-medium text-slate-500 transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 md:inline-block"
          >
            How It Works
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('reply')}
            className={`relative py-1 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'reply' ? 'text-slate-950' : 'text-slate-500 hover:text-slate-950'
            }`}
          >
            Write Reply
            {activeTab === 'reply' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-slate-950"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('rules')}
            className={`relative py-1 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'rules' ? 'text-slate-950' : 'text-slate-500 hover:text-slate-950'
            }`}
          >
            My Rules
            {activeTab === 'rules' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-slate-950"
              />
            )}
          </button>
        </nav>

        <button
          type="button"
          onClick={() => onSelectTab('reply')}
          className="rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          Start Drafting
        </button>
      </div>
    </header>
  );
};
