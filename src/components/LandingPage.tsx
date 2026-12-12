import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Check, Lock, ShieldAlert, Unlock } from 'lucide-react';
import { useI18n } from '../lib/i18n.tsx';
import type { AppLang } from '../shared/types.ts';

interface LandingPageProps {
  onSignIn: () => void;
  signingIn?: boolean;
  authError?: string | null;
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

const HERO_CASES_BY_LANG: Record<AppLang, HeroDemoCase[]> = {
  en: [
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
      incoming: '"Our CFO wants a full refund on invoice INV-884120 from 90 days ago."',
      unsafeDraft:
        'Absolutely! Rest assured we can process a full retroactive 90-day refund right away.',
      ruleCaught: 'Breaks Refund Rule · Completed work is non-refundable past 14 days',
      safeDraft:
        'We cannot issue a refund on INV-884120 because completed milestones are non-refundable past 14 days. Happy to review credit options for upcoming work.',
      lockedPromise: 'Confirm policy refusal · INV-884120',
    },
  ],
  ru: [
    {
      id: 'rush',
      label: 'Срочно на пятницу',
      channel: 'Почта',
      incoming:
        '«Демо перенесли — нам нужен Биллинг-портал в пятницу утром и без доплаты за срочность.»',
      unsafeDraft:
        'Отличный вопрос! Мы будем рады пойти навстречу и запустим все в пятницу без комиссии за срочность.',
      ruleCaught: 'Нарушает правило срочности · Стандартная сдача во вторник ($165/ч)',
      safeDraft:
        'Мы не можем отменить наценку за срочность в пятницу. Стандартная сдача — во вторник по ставке $165/ч; сдача в пятницу возможна с доплатой +35% после согласования.',
      lockedPromise: 'Подтвердить сдачу во вторник · $165/ч',
    },
    {
      id: 'refund',
      label: 'Возврат за 90 дней',
      channel: 'Сообщение',
      incoming:
        '«Наш финансовый директор требует полный возврат по счету INV-884120 от 90 дней назад.»',
      unsafeDraft:
        'Конечно! Будьте уверены, мы сразу оформим полный возврат средств за 90 дней.',
      ruleCaught: 'Нарушает правило возвратов · Завершенная работа не возвращается позже 14 дней',
      safeDraft:
        'Мы не можем оформить возврат по счету INV-884120, так как завершенные этапы не подлежат возврату после 14 дней. Готовы обсудить зачет суммы на будущие задачи.',
      lockedPromise: 'Подтвердить отказ по правилам · INV-884120',
    },
  ],
};

const SLOP_COPY: Record<
  AppLang,
  { before: string; after: string; beforeStats: string; afterStats: string }
> = {
  en: {
    before:
      'Great question! I hope this finds you well. Moving forward, we are delighted to delve into a seamless, robust solution for your timeline.',
    after:
      'Delivery is confirmed for Tuesday at $165/hr. Let us know if you need the Friday rush option.',
    beforeStats: '24 words · 5 AI buzzwords',
    afterStats: '17 words · Clean',
  },
  ru: {
    before:
      'Отличный вопрос! Надеюсь, это письмо застанет вас в добром здравии. Двигаясь дальше, мы будем рады предложить бесшовное и мощное решение для ваших сроков.',
    after:
      'Сдача подтверждена на вторник по ставке $165/ч. Дайте знать, если понадобится срочный выпуск в пятницу.',
    beforeStats: '22 слова · Штампы ИИ',
    afterStats: '14 слов · Чисто',
  },
};

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  signingIn = false,
  authError = null,
}) => {
  const { lang } = useI18n();
  const isRu = lang === 'ru';

  const [activeCaseId, setActiveCaseId] = useState<'rush' | 'refund'>('rush');
  const [stage, setStage] = useState<'scanning' | 'caught' | 'fixed'>('caught');
  const [promiseLocked, setPromiseLocked] = useState(true);
  const [slopClean, setSlopClean] = useState(false);
  const [piiHidden, setPiiHidden] = useState(true);

  const cases = HERO_CASES_BY_LANG[lang];
  const activeCase = cases.find((c) => c.id === activeCaseId) ?? cases[0];
  const slopSample = SLOP_COPY[lang];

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
    <div id="top" className="bg-slate-50 text-slate-900">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />

        <div className="relative mx-auto max-w-6xl px-6 pb-20 pt-16 lg:pb-28 lg:pt-24">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                className="text-xs font-semibold tracking-wide text-blue-700"
              >
                {isRu ? 'Умный бизнес-ассистент для клиентов' : 'Business Reply Assistant Agent'}
              </motion.p>

              <motion.h1
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.06, ease: EASE_OUT_EXPO }}
                className="mt-3 text-balance text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]"
              >
                {isRu
                  ? 'Отвечайте клиентам по вашим товарам и правилам за секунды.'
                  : 'Stop sending replies that cost you money.'}
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.14, ease: EASE_OUT_EXPO }}
                className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg"
              >
                {isRu
                  ? 'Добавьте свои продукты, цены, наличие и правила бизнеса. Когда клиент спрашивает о товаре или сроках, ассистент сам готовит точный и безопасный ответ.'
                  : 'Save your products, pricing, availability, and business rules. Whenever a customer asks about an offer or timeline, the assistant drafts a verified reply in seconds.'}
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.22, ease: EASE_OUT_EXPO }}
                className="mt-8 flex flex-wrap items-center gap-5"
              >
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="group inline-flex items-center gap-2 rounded-lg bg-slate-950 px-6 py-3 text-sm font-semibold text-white transition-all hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <span>
                    {signingIn
                      ? isRu
                        ? 'Открытие...'
                        : 'Opening Workspace...'
                      : isRu
                        ? 'Начать безопасную переписку'
                        : 'Start Writing Safe Replies'}
                  </span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>

                <a
                  href="#how-it-works"
                  className="text-sm font-medium text-slate-600 underline-offset-4 transition-colors hover:text-slate-950 hover:underline whitespace-nowrap shrink-0"
                >
                  {isRu ? 'Посмотреть, как это работает' : 'See how it catches mistakes'}
                </a>
              </motion.div>

              {authError && (
                <div
                  role="alert"
                  className="mt-4 max-w-md rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {authError}
                </div>
              )}

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.34 }}
                className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 pt-6 text-xs text-slate-500"
              >
                <span>{isRu ? 'Каталог продуктов и цен' : 'Your product & price catalog'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {isRu ? 'Автоответы в почте и чатах' : 'Gmail & quick chat replies'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{isRu ? 'Никаких случайных скидок' : 'Zero unapproved discounts'}</span>
              </motion.div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.16, ease: EASE_OUT_EXPO }}
              className="lg:col-span-6"
            >
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5 text-slate-100 shadow-2xl shadow-slate-950/15 sm:p-6">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1">
                    {cases.map((item) => {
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

                  <span className="font-mono text-xs text-slate-400">{activeCase.channel}</span>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                  <div className="text-[11px] font-medium text-slate-400">
                    {isRu ? 'Запрос клиента' : 'Client asked'}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200 sm:text-sm">
                    {activeCase.incoming}
                  </p>
                </div>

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
                                ? isRu
                                  ? 'Проверка по вашим правилам...'
                                  : 'Checking against your rules...'
                                : isRu
                                  ? 'Заблокировано до отправки'
                                  : 'Blocked before sending'}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {isRu ? 'Черновик остановлен' : 'AI draft caught'}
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
                            {isRu ? 'Безопасный ответ готов' : 'Rule-safe reply ready'}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {isRu ? 'Без воды · По правилам' : 'No filler · Rule verified'}
                          </span>
                        </div>

                        <p className="text-sm leading-relaxed text-white">
                          {activeCase.safeDraft}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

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
                        onSignIn();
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
                        <span>{isRu ? 'Отметьте галочку' : 'Click box to unlock'}</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isRu ? 'Попробовать' : 'Try it live'}</span>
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
            {isRu
              ? 'Чтобы один поспешный ответ не нарушил условия договора.'
              : 'Built so one hurried reply never breaks a contract.'}
          </h2>
          <p className="mt-3 text-base text-slate-600">
            {isRu
              ? 'Обычные чат-боты соглашаются на всё ради вежливости. CommitGuard держит ваши реальные условия.'
              : 'Generic chatbots say yes to make clients happy. CommitGuard holds your actual terms.'}
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 lg:col-span-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xl font-bold text-slate-950">
                {isRu ? '01. Ловит случайные обещания' : '01. Catches accidental promises'}
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {isRu ? 'До 97% обнаружения нарушений' : 'Up to 97% contradiction catch rate'}
              </span>
            </div>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
              {isRu
                ? 'Каждая дата, ставка, срок возврата и гарантия проверяются по вашим правилам. Несогласованные условия блокируют отправку до вашего подтверждения.'
                : 'Every date, hourly rate, refund term, and uptime number is checked against your saved rules. Anything unapproved locks sending until you confirm it.'}
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">
                  {isRu ? 'Срочность' : 'Rush Fees'}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {isRu ? 'Блокирует отмену доплат' : 'Blocks free rush waivers'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">
                  {isRu ? 'Окно возврата' : 'Refund Windows'}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {isRu ? 'Останавливает возвраты не в срок' : 'Stops past-deadline refunds'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">
                  {isRu ? 'Даты сдачи' : 'Delivery Dates'}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {isRu ? 'Опирается на ваш график' : 'Uses your real schedule'}
                </div>
              </div>
            </div>
          </motion.article>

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
                  {isRu ? '02. Без воды от ИИ' : '02. Zero AI filler'}
                </h3>
                <button
                  type="button"
                  onClick={() => setSlopClean((v) => !v)}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  {slopClean
                    ? isRu
                      ? 'Показать оригинал'
                      : 'Show original'
                    : isRu
                      ? 'Убрать штампы'
                      : 'Strip filler'}
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {isRu
                  ? 'Мгновенно удаляет пустые вступления и канцелярит, оставляя четкий и краткий ответ.'
                  : 'Strips hollow openers and buzzwords in under a millisecond, keeping answers direct and brief.'}
              </p>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <AnimatePresence mode="wait">
                <motion.p
                  key={`${lang}-${slopClean ? 'clean' : 'slop'}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className="text-xs leading-relaxed text-slate-800"
                >
                  {slopClean ? slopSample.after : slopSample.before}
                </motion.p>
              </AnimatePresence>
              <div className="mt-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                {slopClean ? slopSample.afterStats : slopSample.beforeStats}
              </div>
            </div>
          </motion.article>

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
                  {isRu ? '03. Приватность по умолчанию' : '03. Private by default'}
                </h3>
                <button
                  type="button"
                  onClick={() => setPiiHidden((v) => !v)}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  {piiHidden ? (isRu ? 'Показать' : 'Reveal') : isRu ? 'Скрыть' : 'Hide'}
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {isRu
                  ? 'Почты клиентов, телефоны и номера счетов скрываются до обработки искусственным интеллектом.'
                  : 'Client emails, phone numbers, and invoice codes are masked before AI drafting runs.'}
              </p>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-700">
              {piiHidden
                ? isRu
                  ? 'От <CLIENT_EMAIL_1> · <PHONE_1> по счету <INVOICE_ID_1>'
                  : 'From <CLIENT_EMAIL_1> · <PHONE_1> regarding <INVOICE_ID_1>'
                : isRu
                  ? 'От elena@acme.ru · +7 999 555-01-92 по счету INV-2026091'
                  : 'From claire@acme.com · 415-555-0192 regarding INV-2026091'}
            </div>
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, delay: 0.14, ease: EASE_OUT_EXPO }}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 lg:col-span-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xl font-bold text-slate-950">
                {isRu ? '04. Подключение к вашему Gmail' : '04. Connected to your Gmail inbox'}
              </h3>
              <button
                type="button"
                onClick={onSignIn}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
              >
                {isRu ? 'Подключить Google-аккаунт' : 'Connect Google account'}
              </button>
            </div>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
              {isRu
                ? 'Сортируйте входящие письма по важности, составляйте безопасные ответы и подтверждайте текст перед сохранением или отправкой в Gmail.'
                : 'Read incoming client emails directly in your workspace, draft a rule-verified reply, and review everything before saving or sending through Gmail.'}
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold text-slate-900">
                  {isRu ? 'Умный выбор писем' : 'Direct Inbox Picker'}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {isRu
                    ? 'Выберите любое письмо из входящих — тема, отправитель и контекст загрузятся автоматически.'
                    : 'Pick any email in your inbox to load the thread, subject, and sender automatically.'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold text-slate-900">
                  {isRu ? 'Ваши правила в аккаунте' : 'Persistent Account Rules'}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {isRu
                    ? 'Ставки, условия возврата и сроки сдачи сохраняются под вашим Google-профилем.'
                    : 'Your prices, SLAs, and project deadlines stay saved under your Google login.'}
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
              {isRu
                ? 'Держите слово крепко. Отвечайте за секунды.'
                : 'Keep your promises tight. Reply in seconds.'}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              {isRu
                ? 'Войдите через Google, чтобы открыть рабочее пространство: ваши правила и почта всегда синхронизированы.'
                : 'Sign in with Google to open your workspace directly—your rules and Gmail inbox stay synced to your account.'}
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
              onClick={onSignIn}
              disabled={signingIn}
              className="group inline-flex items-center gap-2 rounded-lg bg-white px-6 py-3.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-200 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <span>
                {signingIn
                  ? isRu
                    ? 'Открытие...'
                    : 'Opening Workspace...'
                  : isRu
                    ? 'Открыть генератор ответов'
                    : 'Open Reply Drafter'}
              </span>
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
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-slate-900">CommitGuard</span>
            <span>
              {isRu
                ? 'Надежные ответы клиентам по вашим правилам и через Gmail'
                : 'Safe client replies backed by your rules and Gmail'}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <a href="/privacy" className="hover:text-slate-950 hover:underline underline-offset-4">
              {isRu ? 'Политика конфиденциальности' : 'Privacy Policy'}
            </a>
            <a href="/terms" className="hover:text-slate-950 hover:underline underline-offset-4">
              {isRu ? 'Условия использования' : 'Terms of Service'}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
