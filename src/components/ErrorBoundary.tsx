import React from 'react';
import { getSavedLang } from '../lib/i18n.tsx';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const isRu = getSavedLang() === 'ru';
    let readable =
      error.message || (isRu ? 'Произошла непредвиденная ошибка.' : 'Something went wrong.');
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = isRu
          ? `Не удалось выполнить операцию (${parsed.operationType || 'база данных'}): ${parsed.error}`
          : `Could not complete ${parsed.operationType || 'database'} action: ${parsed.error}`;
      }
    } catch {
      // Plain text error
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      const isRu = getSavedLang() === 'ru';
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <h1 className="text-lg font-bold text-slate-950">
              {isRu ? 'Что-то пошло не так' : 'Something went wrong'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {isRu ? 'Перезагрузить страницу' : 'Reload page'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
