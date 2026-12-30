import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { tr, useI18n } from '../lib/i18n.tsx';

interface LandingPageProps {
  onSignIn: () => void;
  signingIn?: boolean;
  authError?: string | null;
  onNavigatePath?: (path: string) => void;
}

type HeroScenarioId = 'research' | 'founders';

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  signingIn = false,
  authError = null,
  onNavigatePath,
}) => {
  const { lang } = useI18n();
  const [heroScenario, setHeroScenario] = useState<HeroScenarioId>('research');
  const [showProfileApplied, setShowProfileApplied] = useState(true);
  const [showCleanDraft, setShowCleanDraft] = useState(true);

  const scenarios = {
    research: {
      tab: tr(lang, {
        en: 'Student → Research Professors',
        ru: 'Студент → Профессорам',
        uz: 'Talaba → Professorlarga',
      }),
      prompt: tr(lang, {
        en: 'Find professors working on applied computer vision & robotics who welcome undergrad researchers.',
        ru: 'Найди профессоров по компьютерному зрению и робототехнике, открытых к студентам.',
        uz: 'Kompyuter ko‘rish va robototexnika bo‘yicha talabalarni qabul qiladigan professorlarni top.',
      }),
      scoutRole: tr(lang, {
        en: 'Scout AI · Live Search',
        ru: 'Scout AI · Живой поиск',
        uz: 'Scout AI · Jonli qidiruv',
      }),
      contactName: 'Dr. Hannah Lindholm',
      contactMeta: tr(lang, {
        en: 'Associate Professor · Autonomous Perception Lab',
        ru: 'Доцент · Лаборатория автономного восприятия',
        uz: 'Dotsent · Avtonom idrok laboratoriyasi',
      }),
      sourceLabel: 'perception-lab.example.edu/people',
      subject: tr(lang, {
        en: 'Undergrad research on depth estimation',
        ru: 'Исследование по оценке глубины',
        uz: 'Chuqurlikni baholash bo‘yicha tadqiqot',
      }),
      body: tr(lang, {
        en: 'Your lab’s recent benchmark on low-light monocular depth caught my attention. I am a junior CS student who built a lightweight PyTorch segmentation pipeline this semester (3.9 GPA).\n\nCould I share my GitHub repo and ask whether you have room for an undergraduate assistant this summer?',
        ru: 'Меня привлек недавний бенчмарк вашей лаборатории по монокулярной глубине при слабом освещении. Я студент 3-го курса CS и собрал легкий пайплайн сегментации на PyTorch (GPA 3.9).\n\nМожно ли прислать ссылку на GitHub и уточнить, есть ли место для стажера-исследователя летом?',
        uz: 'Laboratoriyangizning kam yorug‘likda chuqurlikni baholash bo‘yicha yangi ishi e’tiborimni tortdi. Men 3-kurs CS talabasiman va PyTorch asosida yengil segmentatsiya loyihasini qildim (GPA 3.9).\n\nGitHub havolamni yuborib, yozda tadqiqot yordamchisi sifatida qo‘shilish imkoniyatini so‘rasam bo‘ladimi?',
      }),
    },
    founders: {
      tab: tr(lang, {
        en: 'Founder → Seed Investors',
        ru: 'Основатель → Инвесторам',
        uz: 'Asoschi → Investorlarga',
      }),
      prompt: tr(lang, {
        en: 'Find early-stage investors backing developer tools and workflow automation in Europe.',
        ru: 'Найди ранних инвесторов в инструменты для разработчиков и автоматизацию в Европе.',
        uz: 'Yevropada dasturchi vositalari va avtomatlashtirishga sarmoya kiritadigan investorlarni top.',
      }),
      scoutRole: tr(lang, {
        en: 'Scout AI · Live Search',
        ru: 'Scout AI · Живой поиск',
        uz: 'Scout AI · Jonli qidiruv',
      }),
      contactName: 'Martin Novak',
      contactMeta: tr(lang, {
        en: 'Partner · Seed Software Fund',
        ru: 'Партнер · Фонд посевных инвестиций',
        uz: 'Hamkor · Seed dasturiy ta’minot fondi',
      }),
      sourceLabel: 'seedfund.example.com/team',
      subject: tr(lang, {
        en: 'Developer workflow tool · 1,400 weekly teams',
        ru: 'Инструмент для команд · 1 400 пользователей',
        uz: 'Dasturchi vositasi · haftasiga 1 400 jamoa',
      }),
      body: tr(lang, {
        en: 'I read your note on human-in-the-loop developer software. We shipped our release-review CLI four months ago and now serve 1,400 weekly active engineers.\n\nIf workflow automation fits your current seed focus, would a short 15-minute intro next week make sense?',
        ru: 'Читал вашу заметку о софте с контролем человека в цикле. Мы запустили CLI-инструмент четыре месяца назад — сейчас им пользуются 1 400 инженеров еженедельно.\n\nЕсли тема вписывается в ваш текущий фокус, удобно ли созвониться на 15 минут на следующей неделе?',
        uz: 'Inson nazoratidagi dasturiy ta’minot haqidagi fikringizni o‘qidim. To‘rt oy oldin CLI vositamizni chiqardik — hozir haftasiga 1 400 muhandis foydalanmoqda.\n\nAgar bu yo‘nalish joriy fokusingizga mos kelsa, kelasi hafta 15 daqiqa gaplashsak bo‘ladimi?',
      }),
    },
  };

  const activeDemo = scenarios[heroScenario];

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900">
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 pt-10 pb-14 sm:px-6 sm:pt-16 sm:pb-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
              {tr(lang, {
                en: 'Automation, but with human factor',
                ru: 'Автоматизация с человеческим фактором',
                uz: 'Avtomatlashtirish, lekin inson omili bilan',
              })}
            </p>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl sm:leading-[1.08]">
              {tr(lang, {
                en: 'Reach out to the right people without sounding like a bot.',
                ru: 'Пишите нужным людям — живо, точно и без шаблонов.',
                uz: 'To‘g‘ri odamlarga botga o‘xshamasdan yozing.',
              })}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:mt-5">
              {tr(lang, {
                en: 'Assign Scout AI to search the live web for real professors, founders, or mentors. Let Writer AI craft tailored cold emails straight from your persistent profile memory. You approve every send.',
                ru: 'Поручите Scout AI найти реальных профессоров, основателей или менторов в сети. Writer AI напишет персональные письма по вашему профилю, а вы одобрите каждую отправку.',
                uz: 'Scout AI haqiqiy professorlar, asoschilar yoki mentorlarni internetdan topadi. Writer AI sizning doimiy profilingiz asosida shaxsiy xatlar yozadi — har bir yuborishni o‘zingiz tasdiqlaysiz.',
              })}
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
              >
                <span>
                  {signingIn
                    ? tr(lang, {
                        en: 'Opening workspace...',
                        ru: 'Открываем студию...',
                        uz: 'Studiya ochilmoqda...',
                      })
                    : tr(lang, {
                        en: 'Start Outreach with Google',
                        ru: 'Начать через Google',
                        uz: 'Google bilan boshlash',
                      })}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <a
                href="#how-it-works"
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:text-slate-950"
              >
                {tr(lang, {
                  en: 'See how it works',
                  ru: 'Как это работает',
                  uz: 'Qanday ishlashini ko‘rish',
                })}
              </a>
            </div>

            {authError && (
              <p className="mt-3 text-sm text-rose-700" role="alert">
                {authError}
              </p>
            )}

            <p className="mt-6 text-xs text-slate-500">
              {tr(lang, {
                en: '1 or 2 AIs · Persistent profile memory · Gmail cold outreach · EN / RU / UZ',
                ru: '1 или 2 ИИ · Память профиля · Отправка через Gmail · EN / RU / UZ',
                uz: '1 yoki 2 AI · Profil xotirasi · Gmail orqali yuborish · EN / RU / UZ',
              })}
            </p>
          </div>

          {/* Interactive Hero Preview Stage */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['research', 'founders'] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setHeroScenario(id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        heroScenario === id
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {scenarios[id].tab}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] font-medium text-emerald-700">
                  {tr(lang, {
                    en: 'Human approval required',
                    ru: 'Под вашим контролем',
                    uz: 'Sizning tasdig‘ingiz bilan',
                  })}
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {/* Step 1: Prompt */}
                <div className="px-4 py-3.5 sm:px-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {tr(lang, { en: 'Your Goal', ru: 'Ваша цель', uz: 'Maqsadingiz' })}
                  </p>
                  <p className="mt-1 text-sm text-slate-800">{activeDemo.prompt}</p>
                </div>

                {/* Step 2: Scout AI */}
                <div className="bg-slate-50/70 px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{activeDemo.scoutRole}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                      {activeDemo.sourceLabel}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-2">
                    <p className="text-sm font-semibold text-slate-950">
                      {activeDemo.contactName}
                    </p>
                    <p className="text-xs text-slate-600">{activeDemo.contactMeta}</p>
                  </div>
                </div>

                {/* Step 3: Writer AI */}
                <div className="px-4 py-4 sm:px-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <Sparkles className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                      <span>
                        {tr(lang, {
                          en: 'Writer AI · Drafted from Profile Memory',
                          ru: 'Writer AI · По вашему профилю',
                          uz: 'Writer AI · Profilingiz asosida',
                        })}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {tr(lang, { en: 'Zero slop', ru: 'Без клише', uz: 'Klishesiz' })}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs font-semibold text-slate-500">
                    {tr(lang, { en: 'Subject:', ru: 'Тема:', uz: 'Mavzu:' })}{' '}
                    <span className="text-slate-950">{activeDemo.subject}</span>
                  </p>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                    {activeDemo.body}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="text-xs text-slate-500">
                      {tr(lang, {
                        en: 'Preview only · Nothing sends automatically',
                        ru: 'Предпросмотр · Автоотправки нет',
                        uz: 'Oldindan ko‘rish · Avto-yuborish yo‘q',
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr(lang, {
                        en: 'Try in Studio',
                        ru: 'Открыть в студии',
                        uz: 'Studiyada sinash',
                      })}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Asymmetric 4-Card Bento Grid */}
      <section
        id="how-it-works"
        className="mx-auto max-w-6xl border-t border-slate-200 px-4 py-14 sm:px-6 sm:py-20"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            {tr(lang, {
              en: 'How CommitGuard Works',
              ru: 'Как устроен CommitGuard',
              uz: 'CommitGuard qanday ishlaydi',
            })}
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            {tr(lang, {
              en: 'Built for thoughtful cold outreach that actually gets replies.',
              ru: 'Создан для осмысленных писем, на которые действительно отвечают.',
              uz: 'Javob oladigan samimiy xatlar uchun yaratilgan.',
            })}
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-12">
          {/* Card 01 */}
          <article className="md:col-span-5 rounded-2xl border border-slate-200 bg-white p-6">
            <span className="font-mono text-xs font-semibold text-blue-700">01</span>
            <h3 className="mt-2 text-lg font-bold text-slate-950">
              {tr(lang, {
                en: 'Two AIs or One',
                ru: 'Два ИИ или один',
                uz: 'Ikki AI yoki bitta',
              })}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {tr(lang, {
                en: 'Run Dual-AI mode so Scout AI searches the live web while Writer AI drafts personalized emails, or switch to Single-AI all-in-one. Uses accessible free-tier models with optional separate Scout key.',
                ru: 'В режиме двух ИИ Scout AI ищет реальные контакты в сети, а Writer AI пишет письма. Или выберите один ИИ для всего сразу. Работает на доступных моделях.',
                uz: 'Ikki AI rejimida Scout AI haqiqiy kontaktlarni qidiradi, Writer AI esa xat yozadi. Yoki bitta AI rejimiga o‘ting. Bepul darajadagi modellarda ishlaydi.',
              })}
            </p>
            <div className="mt-5 flex items-center gap-4 border-t border-slate-100 pt-4 text-xs text-slate-600">
              <span className="font-semibold text-slate-950">Gemini Helium</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-950">Gemini 4 Hydrogen</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-950">Flash Lite</span>
            </div>
          </article>

          {/* Card 02: Interactive Chat-to-Profile */}
          <article className="md:col-span-7 rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-semibold text-blue-700">02</span>
                <h3 className="mt-2 text-lg font-bold text-slate-950">
                  {tr(lang, {
                    en: 'Chat to Update Your Profile',
                    ru: 'Обновляйте профиль в чате с ИИ',
                    uz: 'Profilni AI chat orqali yangilang',
                  })}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileApplied((v) => !v)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {showProfileApplied
                  ? tr(lang, { en: 'Show raw note', ru: 'Показать фразу', uz: 'Xabarni ko‘rish' })
                  : tr(lang, { en: 'Preview update', ru: 'Показать результат', uz: 'Natijani ko‘rish' })}
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              {tr(lang, {
                en: 'Tell the AI about yourself once. It remembers your background, GPA, projects, and tone across every outreach campaign.',
                ru: 'Расскажите о себе один раз или просто напишите ИИ, что добавить — он запомнит ваши проекты, опыт и стиль для всех писем.',
                uz: 'O‘zingiz haqingizda bir marta yozing yoki AIga qo‘shishni ayting — u loyihalaringiz va ohanglaringizni eslab qoladi.',
              })}
            </p>
            <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3.5 text-sm">
              {showProfileApplied ? (
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr(lang, {
                      en: 'Profile memory updated',
                      ru: 'Память профиля обновлена',
                      uz: 'Profil xotirasi yangilandi',
                    })}
                  </p>
                  <p className="text-slate-800">
                    <span className="font-semibold">
                      {tr(lang, { en: 'Achievements:', ru: 'Достижения:', uz: 'Yutuqlar:' })}
                    </span>{' '}
                    {tr(lang, {
                      en: 'Built PyTorch object-tracking pipeline · 3.9 GPA · Seeking summer CV research',
                      ru: 'Собрал пайплайн трекинга на PyTorch · GPA 3.9 · Ищу летнюю стажировку по CV',
                      uz: 'PyTorch asosida obyekt kuzatuv loyihasi · GPA 3.9 · Yozgi CV tadqiqot izlayapman',
                    })}
                  </p>
                </div>
              ) : (
                <p className="italic text-slate-700">
                  “{tr(lang, {
                    en: 'Add to my profile that I built a PyTorch tracking pipeline, have a 3.9 GPA, and want summer CV research.',
                    ru: 'Добавь в мой профиль, что я сделал проект трекинга на PyTorch, учусь на 3.9 GPA и ищу летнюю стажировку по CV.',
                    uz: 'Profilimga PyTorch loyiha qilganimni, GPA 3.9 ekanini va yozgi CV tadqiqot qidirayotganimni qo‘sh.',
                  })}”
                </p>
              )}
            </div>
          </article>

          {/* Card 03: Zero Robotic Cold Emails */}
          <article className="md:col-span-7 rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-semibold text-blue-700">03</span>
                <h3 className="mt-2 text-lg font-bold text-slate-950">
                  {tr(lang, {
                    en: 'Zero Robotic Cold Emails',
                    ru: 'Никаких роботизированных шаблонов',
                    uz: 'Shablon va robotik xatlarsiz',
                  })}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCleanDraft((v) => !v)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {showCleanDraft
                  ? tr(lang, { en: 'Compare typical AI', ru: 'Сравнить с обычным ИИ', uz: 'Oddiy AI bilan solishtirish' })
                  : tr(lang, { en: 'Show CommitGuard', ru: 'Показать CommitGuard', uz: 'CommitGuard varianti' })}
              </button>
            </div>
            <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3.5 text-sm leading-relaxed">
              {showCleanDraft ? (
                <p className="text-slate-900">
                  {tr(lang, {
                    en: '“Your recent lab benchmark on low-light depth caught my eye. I built a similar PyTorch pipeline this term—could I share the repo and ask about summer undergrad openings?”',
                    ru: '«Меня заинтересовал ваш бенчмарк по оценке глубины при слабом свете. Я собрал похожий пайплайн на PyTorch — можно прислать репозиторий и уточнить про летнюю практику?»',
                    uz: '«Kam yorug‘likda chuqurlikni baholash ishingiz e’tiborimni tortdi. Shu semestrda PyTorch asosida o‘xshash loyiha qildim — repozitoriyni ulashib, yozgi o‘rinlar haqida so‘rasam bo‘ladimi?»',
                  })}
                </p>
              ) : (
                <p className="text-slate-500 line-through decoration-rose-400">
                  {tr(lang, {
                    en: '“I hope this email finds you well! I am thrilled to leverage my passion to delve into your cutting-edge, game-changing research tapestry…”',
                    ru: '«Надеюсь, это письмо застанет вас в добром здравии! Я в восторге от возможности погрузиться в ваши передовые революционные исследования…»',
                    uz: '«Umid qilamanki, bu xat sizni yaxshi kayfiyatda topadi! Men sizning ilg‘or tadqiqotlaringizga sho‘ng‘ishdan juda mamnunman…»',
                  })}
                </p>
              )}
            </div>
          </article>

          {/* Card 04: Human Approval */}
          <article className="md:col-span-5 rounded-2xl border border-slate-200 bg-white p-6">
            <span className="font-mono text-xs font-semibold text-blue-700">04</span>
            <h3 className="mt-2 text-lg font-bold text-slate-950">
              {tr(lang, {
                en: 'You Control Every Send',
                ru: 'Каждую отправку решаете вы',
                uz: 'Har bir xatni o‘zingiz tasdiqlaysiz',
              })}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {tr(lang, {
                en: 'Emails are never guessed or fired blindly. Check each contact’s real source link, confirm the public email, save to Gmail drafts, or send only after reviewing.',
                ru: 'Адреса не выдумываются и не отправляются вслепую. Проверяйте реальный источник, редактируйте текст, сохраняйте в черновики Gmail или отправляйте сами.',
                uz: 'Emaillar taxmin qilinmaydi va ko‘r-ko‘rona yuborilmaydi. Haqiqiy manbani tekshiring, matnni tahrirlang, Gmail qoralamaga saqlang yoki tasdiqlab yuboring.',
              })}
            </p>
            <div className="mt-5 flex items-center gap-4 border-t border-slate-100 pt-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(lang, { en: 'Verified links', ru: 'Реальные ссылки', uz: 'Tekshirilgan havolalar' })}
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {tr(lang, { en: 'Manual sign-off', ru: 'Ручное подтверждение', uz: 'Qo‘lda tasdiqlash' })}
              </span>
            </div>
          </article>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900">CommitGuard</span>
            <span aria-hidden="true">·</span>
            <span>
              {tr(lang, {
                en: 'Automation, but with human factor',
                ru: 'Автоматизация с человеческим фактором',
                uz: 'Avtomatlashtirish, lekin inson omili bilan',
              })}
            </span>
          </div>
          <div className="flex items-center gap-5">
            <a
              href="/privacy"
              onClick={(e) => {
                if (onNavigatePath) {
                  e.preventDefault();
                  onNavigatePath('/privacy');
                }
              }}
              className="hover:text-slate-900"
            >
              {tr(lang, { en: 'Privacy', ru: 'Конфиденциальность', uz: 'Maxfiylik' })}
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                if (onNavigatePath) {
                  e.preventDefault();
                  onNavigatePath('/terms');
                }
              }}
              className="hover:text-slate-900"
            >
              {tr(lang, { en: 'Terms', ru: 'Условия', uz: 'Shartlar' })}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
