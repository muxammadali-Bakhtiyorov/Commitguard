import React from 'react';
import { getSavedLang, tr } from '../lib/i18n.tsx';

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
    const lang = getSavedLang();
    let readable =
      error.message ||
      tr(lang, {
        en: 'Something went wrong.',
        ru: 'Произошла непредвиденная ошибка.',
        uz: 'Kutilmagan xatolik yuz berdi.',
      });
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = tr(lang, {
          en: `Could not complete ${parsed.operationType || 'database'} action: ${parsed.error}`,
          ru: `Не удалось выполнить операцию (${parsed.operationType || 'база данных'}): ${parsed.error}`,
          uz: `Amalni bajarib bo‘lmadi (${parsed.operationType || 'ma’lumotlar bazasi'}): ${parsed.error}`,
        });
      }
    } catch {
      // Plain text error
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      const lang = getSavedLang();
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <h1 className="text-lg font-bold text-slate-950">
              {tr(lang, {
                en: 'Something went wrong',
                ru: 'Что-то пошло не так',
                uz: 'Xatolik yuz berdi',
              })}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {tr(lang, {
                en: 'Reload page',
                ru: 'Перезагрузить страницу',
                uz: 'Sahifani yangilash',
              })}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
