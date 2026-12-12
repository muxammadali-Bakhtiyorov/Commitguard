import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Check, Lock, ShieldAlert, Unlock } from 'lucide-react';

interface LandingPageProps {
  onStartDrafting: () => void;
  onOpenRules: () => void;
}

interface HeroDemoCase {
  id: 'rush' | 'refund';
  label: string;
  channel: string;
  incoming: string;
  unsafeDraft: string;
  ruleCaught: string;
  safeDraft: string;
  lockedPromise: string;
}

const HERO_CASES: HeroDemoCase[] = [
  {
    id: 'rush',
    label: 'Friday Rush Request',
    channel: 'Email',
    incoming:
      '"Board demo moved up — we need the Billing Portal live Friday morning with the rush fee waived."',
    unsafeDraft:
      'Great question! We would be delighted to elevate your launch and deliver Friday with no rush fee.',
    ruleCaught: 'Breaks Rush Fee Rule · Standard delivery is Tuesday ($165/hr)',
    safeDraft:
      'We cannot waive the rush fee for Friday. Standard delivery lands Tuesday at $165/hr; Friday is available with our +35% rush fee once approved.',
    lockedPromise: 'Confirm Tuesday delivery · $165/hr',
  },
  {
    id: 'refund',
    label: '90-Day Refund Ask',
    channel: 'Message',
    incoming:
      '"Our CFO wants a full refund on invoice INV-884120 from 90 days ago."',
    unsafeDraft:
      'Absolutely! Rest assured we can process a full retroactive 90-day refund right away.',
    ruleCaught: 'Breaks Refund Rule · Completed work is non-refundable past 14 days',
    safeDraft:
      'We cannot issue a refund on INV-884120 because completed milestones are non-refundable past 14 days. Happy to review credit options for upcoming work.',
    lockedPromise: 'Confirm policy refusal · INV-884120',
  },
];

const SLOP_BEFORE =
  'Great question! I hope this finds you well. Moving forward, we are delighted to delve into a seamless, robust solution for your timeline.';
const SLOP_AFTER =
  'Delivery is confirmed for Tuesday at $165/hr. Let us know if you need the Friday rush option.';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const LandingPage: React.FC<LandingPageProps> = ({
  onStartDrafting,
  onOpenRules,
}) => {
  const [activeCaseId, setActiveCaseId] = useState<'rush' | 'refund'>('rush');
  const [stage, setStage] = useState<'scanning' | 'caught' | 'fixed'>('caught');
  const [promiseLocked, setPromiseLocked] = useState(true);
  const [slopClean, setSlopClean] = useState(false);
  const [piiHidden, setPiiHidden] = useState(true);

  const activeCase = HERO_CASES.find((c) => c.id === activeCaseId) ?? HERO_CASES[0];

  // Auto-cycle hero scan animation when switching cases
  useEffect(() => {
    setStage('scanning');
    setPromiseLocked(true);
    const t1 = setTimeout(() => setStage('caught'), 550);
    const t2 = setTimeout(() => setStage('fixed'), 1450);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [activeCaseId]);

  return (
    <div className="bg-slate-50 text-slate-900">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        {/* Subtle architectural dot grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'radial-gradient(#cbd5e1 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />

        <div className="relative mx-auto max-w-6xl px-6 pb-20 pt-16 lg:pb-28 lg:pt-24">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            {/* Left Copy */}
            <div className="lg:col-span-6">
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                className="text-xs font-semibold tracking-wide text-blue-700"
              >
                Client Reply Guardrail
              </motion.p>

              <motion.h1
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.06, ease: EASE_OUT_EXPO }}
                className="mt-3 text-balance text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]"
              >
                Stop sending replies that cost you money.
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.14, ease: EASE_OUT_EXPO }}
                className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg"
              >
                CommitGuard writes direct emails and client messages grounded in your real rates, deadlines, and refund rules—and locks accidental promises before you hit send.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.22, ease: EASE_OUT_EXPO }}
                className="mt-8 flex flex-wrap items-center gap-5"
              >
                <button
                  type="button"
                  onClick={onStartDrafting}
                  className="group inline-flex items-center gap-2 rounded-lg bg-slate-950 px-6 py-3 text-sm font-semibold text-white transition-all hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <span>Start Writing Safe Replies</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>

                <a
                  href="#how-it-works"
                  className="text-sm font-medium text-slate-600 underline-offset-4 transition-colors hover:text-slate-950 hover:underline whitespace-nowrap shrink-0"
                >
                  See how it catches mistakes
                </a>
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.34 }}
                className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 pt-6 text-xs text-slate-500"
              >
                <span>Under 1 ms filler check</span>
                <span aria-hidden="true">·</span>
                <span>Private details hidden automatically</span>
                <span aria-hidden="true">·</span>
                <span>Zero unapproved discounts</span>
              </motion.div>
            </div>

            {/* Right Interactive Kinetic Guardrail Stage */}
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.16, ease: EASE_OUT_EXPO }}
              className="lg:col-span-6"
            >
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5 text-slate-100 shadow-2xl shadow-slate-950/15 sm:p-6">
                {/* Interactive Scenario Tabs with layoutId */}
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1">
                    {HERO_CASES.map((item) => {
                      const active = activeCaseId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveCaseId(item.id)}
                          className={`relative rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active ? 'text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="hero-case-pill"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              className="absolute inset-0 rounded-md bg-white"
                            />
                          )}
                          <span className="relative z-10">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="font-mono text-xs text-slate-400">
                    {activeCase.channel}
                  </span>
                </div>

                {/* Client Message */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                  <div className="text-[11px] font-medium text-slate-400">
                    Client asked
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200 sm:text-sm">
                    {activeCase.incoming}
                  </p>
                </div>

                {/* Animated Scan / Catch / Fix Transition */}
                <div className="relative my-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-900 p-4">
                  {stage === 'scanning' && (
                    <motion.div
                      initial={{ x: '-100%' }}
                      animate={{ x: '100%' }}
                      transition={{ duration: 0.55, ease: 'easeInOut' }}
                      className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-blue-500/20 to-transparent"
                    />
                  )}

                  <AnimatePresence mode="wait">
                    {stage !== 'fixed' ? (
                      <motion.div
                        key="unsafe"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.25 }}
                        className="space-y-2.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-red-400">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {stage === 'scanning'
                                ? 'Checking against your rules...'
                                : 'Blocked before sending'}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            AI draft caught
                          </span>
                        </div>

                        <p
                          className={`text-xs leading-relaxed sm:text-sm ${
                            stage === 'caught'
                              ? 'text-slate-400 line-through decoration-red-500/80'
                              : 'text-slate-200'
                          }`}
                        >
                          {activeCase.unsafeDraft}
                        </p>

                        {stage === 'caught' && (
                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="text-xs font-medium text-red-300"
                          >
                            {activeCase.ruleCaught}
                          </motion.div>
                        )}
                      </motion.div>
                    ) : (
                      <motion.div
                        key="safe"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
                        className="space-y-3"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-emerald-400">
                            Rule-safe reply ready
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            No filler · Rule verified
                          </span>
                        </div>

                        <p className="text-sm leading-relaxed text-white">
                          {activeCase.safeDraft}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Interactive Promise Lock Micro-Interaction */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setPromiseLocked((prev) => !prev)}
                    className="flex items-center gap-2.5 text-left"
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${
                        !promiseLocked
                          ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                          : 'border-slate-600 bg-slate-950'
                      }`}
                    >
                      {!promiseLocked && <Check className="h-3 w-3" aria-hidden="true" />}
                    </span>
                    <span className="text-xs font-medium text-slate-200">
                      {activeCase.lockedPromise}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (promiseLocked) {
                        setPromiseLocked(false);
                      } else {
                        onStartDrafting();
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      promiseLocked
                        ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        : 'bg-blue-600 text-white hover:bg-blue-500'
                    }`}
                  >
                    {promiseLocked ? (
                      <>
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Click box to unlock</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Try it live</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Bento Grid */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
          className="mb-12 max-w-2xl"
        >
          <h2 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl text-balance">
            Built so one hurried reply never breaks a contract.
          </h2>
          <p className="mt-3 text-base text-slate-600">
            Generic chatbots say yes to make clients happy. CommitGuard holds your actual terms.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Card 1: Span 2 */}
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 lg:col-span-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xl font-bold text-slate-950">
                01. Catches accidental promises
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                Up to 97% contradiction catch rate
              </span>
            </div>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
              Every date, hourly rate, refund term, and uptime number is checked against the rules you save in My Rules. Anything unapproved locks the Copy button until a human confirms it.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">Rush Fees</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  Blocks free rush waivers
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">Refund Windows</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  Stops past-deadline refunds
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">Delivery Dates</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  Uses your real schedule
                </div>
              </div>
            </div>
          </motion.article>

          {/* Card 2: Span 1 Interactive Slop Stripper */}
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, delay: 0.08, ease: EASE_OUT_EXPO }}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xl font-bold text-slate-950">
                  02. Zero AI filler
                </h3>
                <button
                  type="button"
                  onClick={() => setSlopClean((v) => !v)}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  {slopClean ? 'Show original' : 'Strip filler'}
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Strips hollow openers and buzzwords in under a millisecond, keeping answers direct and brief.
              </p>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <AnimatePresence mode="wait">
                <motion.p
                  key={slopClean ? 'clean' : 'slop'}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className="text-xs leading-relaxed text-slate-800"
                >
                  {slopClean ? SLOP_AFTER : SLOP_BEFORE}
                </motion.p>
              </AnimatePresence>
              <div className="mt-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                {slopClean ? '17 words · Clean' : '24 words · 5 AI buzzwords'}
              </div>
            </div>
          </motion.article>

          {/* Card 3: Span 1 Interactive Privacy Mask */}
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, delay: 0.1, ease: EASE_OUT_EXPO }}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xl font-bold text-slate-950">
                  03. Private by default
                </h3>
                <button
                  type="button"
                  onClick={() => setPiiHidden((v) => !v)}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  {piiHidden ? 'Reveal' : 'Hide'}
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Client emails, phone numbers, and invoice codes are masked on your server before any AI call.
              </p>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-700">
              {piiHidden
                ? 'From <CLIENT_EMAIL_1> · <PHONE_1> regarding <INVOICE_ID_1>'
                : 'From claire@acme.com · 415-555-0192 regarding INV-2026091'}
            </div>
          </motion.article>

          {/* Card 4: Span 2 Email & Telegram */}
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, delay: 0.14, ease: EASE_OUT_EXPO }}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 lg:col-span-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xl font-bold text-slate-950">
                04. Built for Email &amp; Quick Messages
              </h3>
              <button
                type="button"
                onClick={onOpenRules}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
              >
                Edit your rules
              </button>
            </div>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
              Switch between structured client emails and crisp chat replies using one shared set of business rules and project dates.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold text-slate-900">Email Replies</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Bottom-line answer in sentence one, exact policy terms, under 120 words.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold text-slate-900">Quick Messages</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Short, natural chat replies under 70 words with one-tap promise confirmation.
                </p>
              </div>
            </div>
          </motion.article>
        </div>
      </section>

      {/* Conversion Band */}
      <section className="border-t border-slate-200 bg-slate-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-6 py-20 lg:flex-row lg:items-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
            className="max-w-xl"
          >
            <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
              Keep your promises tight. Reply in seconds.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              Try a real client message right now or customize your rates and deadlines in My Rules.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, delay: 0.1, ease: EASE_OUT_EXPO }}
            className="shrink-0"
          >
            <button
              type="button"
              onClick={onStartDrafting}
              className="group inline-flex items-center gap-2 rounded-lg bg-white px-6 py-3.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              <span>Open Reply Drafter</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          </motion.div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-slate-500">
          <span className="font-semibold text-slate-900">CommitGuard</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={onStartDrafting}
              className="hover:text-slate-900"
            >
              Write Reply
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="hover:text-slate-900"
            >
              My Rules
            </button>
            <span>Email &amp; Messages</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
