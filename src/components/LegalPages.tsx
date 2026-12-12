import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  onBack: () => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ page, onBack }) => {
  const isPrivacy = page === 'privacy';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-6">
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
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to CommitGuard</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-12">
        <article className="space-y-6 rounded-2xl border border-slate-200 bg-white p-8">
          <div>
            <p className="text-xs font-semibold text-blue-700">Legal</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">
              {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
            </h1>
            <p className="mt-2 text-xs text-slate-500">Last updated: December 12, 2026</p>
          </div>

          {isPrivacy ? (
            <div className="space-y-5 text-sm leading-relaxed text-slate-700">
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">1. Data We Access</h2>
                <p>
                  CommitGuard uses Google Sign-In solely to authenticate your workspace and store your personal business rules, project delivery dates, and reply approval logs under your account in Firebase Firestore.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">2. Optional Gmail Access</h2>
                <p>
                  If you choose to connect Gmail, CommitGuard requests read-only inbox access and compose/send access strictly to display your selected emails, draft rule-checked replies, and save drafts or send emails only after you explicitly click confirm. Gmail tokens are kept only in browser memory during your active session and are never stored on disk or shared with third parties.
                </p>
              </section>

              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">3. PII Masking &amp; AI Processing</h2>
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
