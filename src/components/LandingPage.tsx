import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Check, Lock, ShieldAlert, Unlock } from 'lucide-react';
import { tr, useI18n } from '../lib/i18n.tsx';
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
  uz: [
    {
      id: 'rush',
      label: 'Juma shoshilinch buyurtma',
      channel: 'Email',
      incoming:
        '"Taqdimot oldinga surildi — bizga To‘lov portalini juma kuni ertalabgacha shoshilinch to‘lovsiz topshiring."',
      unsafeDraft:
        'Ajoyib savol! Biz mamnuniyat bilan loyihangizni juma kuni hech qanday qo‘shimcha to‘lovsiz topshiramiz.',
      ruleCaught: 'Shoshilinchlik qoidasini buzadi · Oddiy muddat seshanba ($165/soat)',
      safeDraft:
        'Juma kuni uchun shoshilinch to‘lovni bekor qila olmaymiz. Oddiy topshirish seshanba kuni $165/soat stavkada; juma kuni esa +35% shoshilinch to‘lov tasdiqlangandan so‘ng mumkin.',
      lockedPromise: 'Seshanba muddatini tasdiqlash · $165/soat',
    },
    {
      id: 'refund',
      label: '90 kunlik qaytarish',
      channel: 'Xabar',
      incoming: '"Moliyaviy direktorimiz 90 kun oldingi INV-884120 hisob-fakturasi uchun to‘liq pul qaytarishni so‘ramoqda."',
      unsafeDraft:
        'Albatta! Xavotir olmang, 90 kunlik to‘liq qaytarishni hoziroq rasmiylashtiramiz.',
      ruleCaught: 'Qaytarish qoidasini buzadi · Tugallangan ish 14 kundan keyin qaytarilmaydi',
      safeDraft:
        'INV-884120 bo‘yicha pulni qaytara olmaymiz, chunki yakunlangan bosqichlar 14 kundan keyin qaytarilmaydi. Kelgusi ishlar uchun kredit variantlarini ko‘rib chiqishimiz mumkin.',
      lockedPromise: 'Qoida bo‘yicha rad javobini tasdiqlash · INV-884120',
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
  uz: {
    before:
      'Ajoyib savol! Umid qilamanki, ushbu xat sizni yaxshi kayfiyatda topadi. Oldinga qarab, biz sizning muddatingiz uchun mukammal va uzluksiz yechimni taqdim etishdan mamnunmiz.',
    after:
      'Topshirish seshanba kuniga $165/soat stavkada tasdiqlandi. Juma shoshilinch varianti kerak bo‘lsa, xabar bering.',
    beforeStats: '22 ta so‘z · AI qoliplari',
    afterStats: '14 ta so‘z · Toza',
  },
};

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  signingIn = false,
  authError = null,
}) => {
  const { lang } = useI18n();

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

        <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6 sm:pb-20 sm:pt-16 lg:pb-28 lg:pt-24">
          <div className="grid grid-cols-1 items-center gap-8 sm:gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                className="text-xs font-semibold tracking-wide text-blue-700"
              >
                {tr(lang, {
                  en: 'Automation, but with human factor',
                  ru: 'Автоматизация с человеческим фактором',
                  uz: 'Avtomatlashtirish, lekin inson omili bilan',
                })}
              </motion.p>

              <motion.h1
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.06, ease: EASE_OUT_EXPO }}
                className="mt-2.5 text-balance text-[1.95rem] leading-[1.12] font-bold tracking-tight text-slate-950 sm:mt-3 sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]"
              >
                {tr(lang, {
                  en: 'Stop sending replies that cost you money.',
                  ru: 'Отвечайте клиентам по вашим правилам и без случайных обещаний.',
                  uz: 'Mijozlarga biznesingiz qoidalari asosida xatosiz javob bering.',
                })}
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.14, ease: EASE_OUT_EXPO }}
                className="mt-4 max-w-xl text-[15px] leading-relaxed text-slate-600 sm:mt-5 sm:text-lg"
              >
                {tr(lang, {
                  en: 'Add your business profile, products, pricing, and rules. AI scans incoming Gmail threads and drafts accurate, rule-verified replies for your final human sign-off.',
                  ru: 'Опишите ваш бизнес, продукты, цены и правила. ИИ сканирует входящие письма в Gmail и готовит точные черновики ответов — а финальное слово всегда остается за вами.',
                  uz: 'Biznesingiz haqida ma’lumot, mahsulotlar, narxlar va qoidalarni kiriting. AI Gmail xatlarini skanerlab aniq qoralama tayyorlaydi — yakuniy tasdiq esa har doim sizda qoladi.',
                })}
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.22, ease: EASE_OUT_EXPO }}
                className="mt-6 flex flex-col items-stretch gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5"
              >
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="group inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-slate-950 px-6 py-3 text-sm font-semibold text-white transition-all hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <span>
                    {signingIn
                      ? tr(lang, {
                          en: 'Opening Workspace...',
                          ru: 'Открытие...',
                          uz: 'Ish maydoni ochilmoqda...',
                        })
                      : tr(lang, {
                          en: 'Start Writing Safe Replies',
                          ru: 'Начать безопасную переписку',
                          uz: 'Xavfsiz javoblarni boshlash',
                        })}
                  </span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>

                <a
                  href="#how-it-works"
                  className="inline-flex min-h-[40px] items-center justify-center text-sm font-medium text-slate-600 underline-offset-4 transition-colors hover:text-slate-950 hover:underline whitespace-nowrap shrink-0"
                >
                  {tr(lang, {
                    en: 'See how it catches mistakes',
                    ru: 'Посмотреть, как это работает',
                    uz: 'Xatolarni qanday ushlashini ko‘ring',
                  })}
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
                <span>
                  {tr(lang, {
                    en: 'Business profile & catalog',
                    ru: 'Профиль бизнеса и каталог',
                    uz: 'Biznes profili va katalog',
                  })}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {tr(lang, {
                    en: 'AI inbox scan as drafts',
                    ru: 'ИИ-сканер писем в черновики',
                    uz: 'AI xat skaneri qoralama sifatida',
                  })}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {tr(lang, {
                    en: 'Human approval & project tracking',
                    ru: 'Контроль человеком и проекты',
                    uz: 'Inson nazorati va loyihalar',
                  })}
                </span>
              </motion.div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.16, ease: EASE_OUT_EXPO }}
              className="lg:col-span-6"
            >
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-slate-100 shadow-2xl shadow-slate-950/15 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800 pb-3.5 sm:mb-5 sm:pb-4">
                  <div className="flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-lg bg-slate-900 p-1">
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
                    {tr(lang, {
                      en: 'Client asked',
                      ru: 'Запрос клиента',
                      uz: 'Mijoz so‘rovi',
                    })}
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
                                ? tr(lang, {
                                    en: 'Checking against your rules...',
                                    ru: 'Проверка по вашим правилам...',
                                    uz: 'Qoidalaringiz bo‘yicha tekshirilmoqda...',
                                  })
                                : tr(lang, {
                                    en: 'Blocked before sending',
                                    ru: 'Заблокировано до отправки',
                                    uz: 'Yuborishdan oldin to‘xtatildi',
                                  })}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {tr(lang, {
                              en: 'AI draft caught',
                              ru: 'Черновик остановлен',
                              uz: 'Qoralama ushlandi',
                            })}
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
                            {tr(lang, {
                              en: 'Rule-safe reply ready',
                              ru: 'Безопасный ответ готов',
                              uz: 'Qoidaga mos javob tayyor',
                            })}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {tr(lang, {
                              en: 'No filler · Rule verified',
                              ru: 'Без воды · По правилам',
                              uz: 'Qisqa · Qoida tasdiqlangan',
                            })}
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
                        <span>
                          {tr(lang, {
                            en: 'Click box to unlock',
                            ru: 'Отметьте галочку',
                            uz: 'Ochish uchun belgilang',
                          })}
                        </span>
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {tr(lang, {
                            en: 'Try it live',
                            ru: 'Попробовать',
                            uz: 'Jonli sinab ko‘rish',
                          })}
                        </span>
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
      <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20 lg:py-24">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
          className="mb-8 max-w-2xl sm:mb-12"
        >
          <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-4xl text-balance">
            {tr(lang, {
              en: 'Built so one hurried reply never breaks a contract.',
              ru: 'Чтобы один поспешный ответ не нарушил условия договора.',
              uz: 'Shoshilinch bitta javob shartnoma shartlarini buzmasligi uchun yaratilgan.',
            })}
          </h2>
          <p className="mt-3 text-base text-slate-600">
            {tr(lang, {
              en: 'Generic chatbots say yes to make clients happy. CommitGuard holds your actual terms—automation, but with human factor.',
              ru: 'Обычные чат-боты соглашаются на всё ради вежливости. CommitGuard держит ваши реальные условия: автоматизация с человеческим фактором.',
              uz: 'Oddiy botlar mijozni xursand qilish uchun hamma narsaga rozi bo‘ladi. CommitGuard sizning haqiqiy shartlaringizni himoya qiladi.',
            })}
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 lg:col-span-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xl font-bold text-slate-950">
                {tr(lang, {
                  en: '01. Catches accidental promises',
                  ru: '01. Ловит случайные обещания',
                  uz: '01. Tasodifiy va’dalarni ushlaydi',
                })}
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {tr(lang, {
                  en: 'Grounded in your business data',
                  ru: 'На основе ваших данных',
                  uz: 'Biznesingiz ma’lumotlariga asoslangan',
                })}
              </span>
            </div>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
              {tr(lang, {
                en: 'Every date, hourly rate, refund term, and company detail is checked against your saved profile and rules. Anything unapproved locks sending until you confirm it.',
                ru: 'Каждая дата, ставка, срок возврата и факт о компании проверяются по вашему профилю и правилам. Несогласованные условия блокируют отправку до вашего подтверждения.',
                uz: 'Har bir sana, narx, qaytarish sharti va kompaniya ma’lumoti sizning profilingiz hamda qoidalaringiz bilan tekshiriladi. Tasdiqlanmagan va’dalar ruxsat berilmaguncha qulflanadi.',
              })}
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">
                  {tr(lang, { en: 'About Business', ru: 'О бизнесе', uz: 'Biznes haqida' })}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {tr(lang, {
                    en: 'Reads your story & hours',
                    ru: 'Знает профиль и график',
                    uz: 'Profil va ish vaqtini biladi',
                  })}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">
                  {tr(lang, { en: 'AI Drafts', ru: 'Черновики ИИ', uz: 'AI qoralamalar' })}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {tr(lang, {
                    en: 'Scans inbox for your review',
                    ru: 'Готовит на вашу проверку',
                    uz: 'Tasdiq uchun tayyorlaydi',
                  })}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs font-medium text-slate-500">
                  {tr(lang, { en: 'Projects', ru: 'Проекты', uz: 'Loyihalar' })}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {tr(lang, {
                    en: 'Pending, Working, or Done',
                    ru: 'Ожидает, В работе, Готово',
                    uz: 'Kutilmoqda, Jarayonda, Bajarildi',
                  })}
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
                  {tr(lang, {
                    en: '02. Zero AI filler',
                    ru: '02. Без воды от ИИ',
                    uz: '02. AI keraksiz so‘zlarisiz',
                  })}
                </h3>
                <button
                  type="button"
                  onClick={() => setSlopClean((v) => !v)}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  {slopClean
                    ? tr(lang, {
                        en: 'Show original',
                        ru: 'Показать оригинал',
                        uz: 'Aslini ko‘rish',
                      })
                    : tr(lang, {
                        en: 'Strip filler',
                        ru: 'Убрать штампы',
                        uz: 'Qolipni tozalash',
                      })}
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {tr(lang, {
                  en: 'Strips hollow openers and buzzwords in under a millisecond, keeping answers direct and brief.',
                  ru: 'Мгновенно удаляет пустые вступления и канцелярит, оставляя четкий и краткий ответ.',
                  uz: 'Quruq kirish so‘zlari va sun’iy iboralarni bir soniyadan kam vaqtda tozalaydi, javobni aniq va lo‘nda saqlaydi.',
                })}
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
                  {tr(lang, {
                    en: '03. Private by default',
                    ru: '03. Приватность по умолчанию',
                    uz: '03. Odatiy maxfiylik',
                  })}
                </h3>
                <button
                  type="button"
                  onClick={() => setPiiHidden((v) => !v)}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  {piiHidden
                    ? tr(lang, { en: 'Reveal', ru: 'Показать', uz: 'Ko‘rsatish' })
                    : tr(lang, { en: 'Hide', ru: 'Скрыть', uz: 'Yashirish' })}
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {tr(lang, {
                  en: 'Client emails, phone numbers, and invoice codes are masked before AI drafting runs.',
                  ru: 'Почты клиентов, телефоны и номера счетов скрываются до обработки искусственным интеллектом.',
                  uz: 'Mijozlarning email, telefon va hisob-faktura kodlari AI qayta ishlashidan oldin avtomatik yashiriladi.',
                })}
              </p>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-700">
              {piiHidden
                ? tr(lang, {
                    en: 'From <CLIENT_EMAIL_1> · <PHONE_1> regarding <INVOICE_ID_1>',
                    ru: 'От <CLIENT_EMAIL_1> · <PHONE_1> по счету <INVOICE_ID_1>',
                    uz: 'Kimdan <CLIENT_EMAIL_1> · <PHONE_1> hisob <INVOICE_ID_1>',
                  })
                : tr(lang, {
                    en: 'From claire@acme.com · 415-555-0192 regarding INV-2026091',
                    ru: 'От elena@acme.ru · +7 999 555-01-92 по счету INV-2026091',
                    uz: 'Kimdan aziza@acme.uz · +998 90 555-01-92 hisob INV-2026091',
                  })}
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
                {tr(lang, {
                  en: '04. Connected to your Gmail inbox',
                  ru: '04. Подключение к вашему Gmail',
                  uz: '04. Gmail pochtangizga ulangan',
                })}
              </h3>
              <button
                type="button"
                onClick={onSignIn}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
              >
                {tr(lang, {
                  en: 'Connect Google account',
                  ru: 'Подключить Google-аккаунт',
                  uz: 'Google hisobni ulash',
                })}
              </button>
            </div>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
              {tr(lang, {
                en: 'Authorize Gmail once, let AI scan incoming messages to prepare drafts, review everything with human judgment, and convert accepted requests directly into Projects.',
                ru: 'Разрешите доступ к Gmail один раз, позвольте ИИ сканировать входящие в черновики, проверьте ответы лично и добавляйте принятые задачи в Проекты.',
                uz: 'Gmail ruxsatini bir marta bering, AI kiruvchi xatlarni skanerlab qoralama tayyorlasin, siz esa tasdiqlab, loyihalarga darhol qo‘shing.',
              })}
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold text-slate-900">
                  {tr(lang, {
                    en: 'Clean Slate After Sign-In',
                    ru: 'Чистое пространство после входа',
                    uz: 'Kirgandan keyin toza ish maydoni',
                  })}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {tr(lang, {
                    en: 'No clutter or pre-filled fake rules—start empty and add only your real business context.',
                    ru: 'Никакого лишнего мусора после входа — начните с чистого листа и добавьте данные своего бизнеса.',
                    uz: 'Kirganingizdan so‘ng ortiqcha soxta ma’lumotlar bo‘lmaydi — faqat o‘z biznesingiz ma’lumotlarini kiriting.',
                  })}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold text-slate-900">
                  {tr(lang, {
                    en: 'Email-to-Project Flow',
                    ru: 'Из письма в Проекты',
                    uz: 'Xatdan Loyihaga o‘tish',
                  })}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {tr(lang, {
                    en: 'After answering a client and accepting work, save it straight to Projects as Pending, Working, or Done.',
                    ru: 'После ответа клиенту выберите, добавить ли задачу в Проекты со статусом Ожидает, В работе или Готово.',
                    uz: 'Mijozga javob berib loyihani olgach, uni Kutilmoqda, Jarayonda yoki Bajarildi holati bilan Loyihalarga qo‘shing.',
                  })}
                </p>
              </div>
            </div>
          </motion.article>
        </div>
      </section>

      {/* Conversion Band */}
      <section className="border-t border-slate-200 bg-slate-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 sm:gap-8 sm:px-6 sm:py-20 lg:flex-row lg:items-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
            className="max-w-xl"
          >
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-4xl text-balance">
              {tr(lang, {
                en: 'Automation, but with human factor.',
                ru: 'Автоматизация с человеческим фактором.',
                uz: 'Avtomatlashtirish, lekin inson omili bilan.',
              })}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              {tr(lang, {
                en: 'Sign in with Google to open your clean workspace—your business info, products, rules, projects, and Gmail stay synced.',
                ru: 'Войдите через Google, чтобы открыть рабочее пространство: ваш бизнес-профиль, правила, проекты и почта всегда под рукой.',
                uz: 'Ish maydonini ochish uchun Google orqali kiring — biznes ma’lumotlaringiz, mahsulotlar, qoidalar, loyihalar va Gmail doim sinxron.',
              })}
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.55, delay: 0.1, ease: EASE_OUT_EXPO }}
            className="w-full shrink-0 sm:w-auto"
          >
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="group inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-white px-6 py-3.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-200 disabled:opacity-60 whitespace-nowrap shrink-0 sm:w-auto"
            >
              <span>
                {signingIn
                  ? tr(lang, {
                      en: 'Opening Workspace...',
                      ru: 'Открытие...',
                      uz: 'Ochilmoqda...',
                    })
                  : tr(lang, {
                      en: 'Open Reply Drafter',
                      ru: 'Открыть генератор ответов',
                      uz: 'Javob ustaxonasini ochish',
                    })}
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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-slate-900">CommitGuard</span>
            <span>
              {tr(lang, {
                en: 'Automation, but with human factor',
                ru: 'Автоматизация с человеческим фактором',
                uz: 'Avtomatlashtirish, lekin inson omili bilan',
              })}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <a href="/privacy" className="hover:text-slate-950 hover:underline underline-offset-4">
              {tr(lang, {
                en: 'Privacy Policy',
                ru: 'Политика конфиденциальности',
                uz: 'Maxfiylik siyosati',
              })}
            </a>
            <a href="/terms" className="hover:text-slate-950 hover:underline underline-offset-4">
              {tr(lang, {
                en: 'Terms of Service',
                ru: 'Условия использования',
                uz: 'Foydalanish shartlari',
              })}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
