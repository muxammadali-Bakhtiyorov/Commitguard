import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { LanguageToggle, useI18n } from '../lib/i18n.tsx';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  onBack: () => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ page, onBack }) => {
  const { lang } = useI18n();
  const isRu = lang === 'ru';
  const isPrivacy = page === 'privacy';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onBack();
            }}
            className="text-lg font-bold tracking-tight text-slate-950"
          >
            CommitGuard
          </a>
          <div className="flex items-center gap-4">
            <LanguageToggle />
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{isRu ? 'Вернуться в CommitGuard' : 'Back to CommitGuard'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-12">
        <article className="space-y-6 rounded-2xl border border-slate-200 bg-white p-8">
          <div>
            <p className="text-xs font-semibold text-blue-700">
              {isRu ? 'Юридическая информация' : 'Legal'}
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">
              {isPrivacy
                ? isRu
                  ? 'Политика конфиденциальности'
                  : 'Privacy Policy'
                : isRu
                  ? 'Условия использования'
                  : 'Terms of Service'}
            </h1>
            <p className="mt-2 text-xs text-slate-500">
              {isRu ? 'Обновлено: 12 декабря 2026 г.' : 'Last updated: December 12, 2026'}
            </p>
          </div>

          {isPrivacy ? (
            isRu ? (
              <div className="space-y-5 text-sm leading-relaxed text-slate-700">
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    1. Какие данные мы используем
                  </h2>
                  <p>
                    CommitGuard использует вход через Google исключительно для авторизации в вашем рабочем пространстве и сохранения ваших личных деловых правил, сроков сдачи проектов и журнала подтвержденных ответов в Firebase Firestore.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    2. Необязательный доступ к Gmail
                  </h2>
                  <p>
                    Если вы решите подключить Gmail, CommitGuard запрашивает доступ на чтение входящих писем и создание/отправку черновиков строго для показа выбранных писем, проверки ответов по вашим правилам и сохранения или отправки писем только после вашего явного подтверждения. Токены Gmail хранятся только в оперативной памяти браузера в течение текущей сессии и не записываются на диск.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    3. Скрытие личных данных и обработка ИИ
                  </h2>
                  <p>
                    Перед генерацией черновика адреса электронной почты, номера телефонов и номера счетов в тексте автоматически маскируются локально и восстанавливаются только в вашем браузере. CommitGuard не продает ваши данные и не использует ваши письма для обучения сторонних моделей.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">4. Удаление данных</h2>
                  <p>
                    Вы можете удалить любые сохраненные правила или сроки проектов во вкладке «Мои правила» в любой момент, а также выйти из аккаунта для немедленной очистки сессионных токенов.
                  </p>
                </section>
              </div>
            ) : (
              <div className="space-y-5 text-sm leading-relaxed text-slate-700">
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">1. Data We Access</h2>
                  <p>
                    CommitGuard uses Google Sign-In solely to authenticate your workspace and store your personal business rules, project delivery dates, and reply approval logs under your account in Firebase Firestore.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    2. Optional Gmail Access
                  </h2>
                  <p>
                    If you choose to connect Gmail, CommitGuard requests read-only inbox access and compose/send access strictly to display your selected emails, draft rule-checked replies, and save drafts or send emails only after you explicitly click confirm. Gmail tokens are kept only in browser memory during your active session and are never stored on disk or shared with third parties.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    3. PII Masking &amp; AI Processing
                  </h2>
                  <p>
                    Before generating a suggested reply, email addresses, phone numbers, and invoice or reference IDs in your text are automatically masked locally and restored only in your browser. CommitGuard does not sell your data or use your emails to train external models.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">4. Data Deletion</h2>
                  <p>
                    You can delete any saved rules or project deadlines directly from the My Rules tab at any time, or sign out to immediately clear your in-memory session tokens.
                  </p>
                </section>
              </div>
            )
          ) : isRu ? (
            <div className="space-y-5 text-sm leading-relaxed text-slate-700">
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">1. Использование сервиса</h2>
                <p>
                  CommitGuard помогает составлять ответы на письма и быстрые сообщения с проверкой по заданным вами правилам и срокам. Вы несете полную ответственность за проверку и подтверждение каждого сообщения перед копированием, сохранением или отправкой.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">
                  2. Подтверждение человеком
                </h2>
                <p>
                  CommitGuard никогда не отправляет письма и не сохраняет черновики в Gmail автоматически. Любое исходящее действие требует вашего явного подтверждения в интерфейсе.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">3. Доступность</h2>
                <p>
                  Сервис предоставляется «как есть» без каких-либо гарантий. Мы можем обновлять функции и ограничения для поддержания безопасности и стабильной работы.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-slate-700">
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">1. Use of Service</h2>
                <p>
                  CommitGuard helps you draft email replies and quick messages checked against business rules and dates that you configure. You are solely responsible for reviewing and confirming every message before copying, saving, or sending it.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">2. Human Confirmation</h2>
                <p>
                  CommitGuard never sends emails or saves Gmail drafts automatically. Every outbound action requires your explicit confirmation in the interface.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">3. Availability</h2>
                <p>
                  The service is provided as-is without warranties of any kind. We may update features or limits to maintain security and reliability.
                </p>
              </section>
            </div>
          )}
        </article>
      </main>
    </div>
  );
};
