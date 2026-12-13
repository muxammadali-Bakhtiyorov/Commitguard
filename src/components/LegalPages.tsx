import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { LanguageToggle, tr, useI18n } from '../lib/i18n.tsx';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  onBack: () => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ page, onBack }) => {
  const { lang } = useI18n();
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
              <span>
                {tr(lang, {
                  en: 'Back to CommitGuard',
                  ru: 'Вернуться в CommitGuard',
                  uz: 'CommitGuard’ga qaytish',
                })}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-12">
        <article className="space-y-6 rounded-2xl border border-slate-200 bg-white p-8">
          <div>
            <p className="text-xs font-semibold text-blue-700">
              {tr(lang, {
                en: 'Legal',
                ru: 'Юридическая информация',
                uz: 'Huquqiy ma’lumot',
              })}
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">
              {isPrivacy
                ? tr(lang, {
                    en: 'Privacy Policy',
                    ru: 'Политика конфиденциальности',
                    uz: 'Maxfiylik siyosati',
                  })
                : tr(lang, {
                    en: 'Terms of Service',
                    ru: 'Условия использования',
                    uz: 'Foydalanish shartlari',
                  })}
            </h1>
            <p className="mt-2 text-xs text-slate-500">
              {tr(lang, {
                en: 'Last updated: December 12, 2026',
                ru: 'Обновлено: 12 декабря 2026 г.',
                uz: 'Yangilangan sana: 2026-yil 12-dekabr',
              })}
            </p>
          </div>

          {isPrivacy ? (
            lang === 'ru' ? (
              <div className="space-y-5 text-sm leading-relaxed text-slate-700">
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    1. Какие данные мы используем
                  </h2>
                  <p>
                    CommitGuard использует вход через Google исключительно для авторизации в вашем рабочем пространстве и сохранения информации о вашем бизнесе, правил, проектов, продуктов и журнала подтвержденных ответов в Firebase Firestore.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    2. Доступ к Gmail
                  </h2>
                  <p>
                    Если вы подключаете Gmail, CommitGuard запрашивает доступ на чтение входящих писем и создание/отправку черновиков строго для показа выбранных писем, сканирования черновиков с проверкой по вашим правилам и сохранения или отправки писем только после вашего явного подтверждения. Токены Gmail хранятся только в оперативной памяти браузера в течение текущей сессии.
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
                    Вы можете удалить любые сохраненные правила, продукты или проекты в любой момент, а также выйти из аккаунта для немедленной очистки сессионных токенов.
                  </p>
                </section>
              </div>
            ) : lang === 'uz' ? (
              <div className="space-y-5 text-sm leading-relaxed text-slate-700">
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    1. Biz qaysi ma’lumotlardan foydalanamiz
                  </h2>
                  <p>
                    CommitGuard Google orqali kirishdan faqat ish maydoningizni autentifikatsiya qilish va biznesingiz tavsifi, qoidalari, loyihalari, mahsulotlari hamda tasdiqlangan javoblar jurnalini Firebase Firestore’da saqlash uchun foydalanadi.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    2. Gmail ruxsati
                  </h2>
                  <p>
                    Agar Gmail’ni ulasangiz, CommitGuard kiruvchi xatlarni ko‘rsatish, qoidalaringizga muvofiq qoralamalarni tayyorlash hamda faqat siz aniq tasdiqlaganingizdan so‘ng xat yuborish yoki qoralama saqlash uchun ruxsat so‘raydi. Gmail tokenlari faqat brauzer tezkor xotirasida saqlanadi va diskka yozilmaydi.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">
                    3. Shaxsiy ma’lumotlarni yashirish va AI
                  </h2>
                  <p>
                    Javob qoralamasini tuzishdan oldin matndagi email manzillari, telefon raqamlari va hisob-faktura kodlari avtomatik yashiriladi va faqat brauzeringizda tiklanadi. CommitGuard ma’lumotlaringizni sotmaydi.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">4. Ma’lumotlarni o‘chirish</h2>
                  <p>
                    Saqlangan qoidalar, mahsulotlar yoki loyihalarni istalgan vaqtda o‘chirishingiz hamda hisobdan chiqish orqali sessiya tokenlarini darhol tozalashingiz mumkin.
                  </p>
                </section>
              </div>
            ) : (
              <div className="space-y-5 text-sm leading-relaxed text-slate-700">
                <section className="space-y-1.5">
                  <h2 className="text-base font-semibold text-slate-950">1. Data We Access</h2>
                  <p>
                    CommitGuard uses Google Sign-In solely to authenticate your workspace and store your business profile, rules, projects, products, and reply approval logs under your account in Firebase Firestore.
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
                    You can delete any saved rules, products, or projects at any time, or sign out to immediately clear your in-memory session tokens.
                  </p>
                </section>
              </div>
            )
          ) : lang === 'ru' ? (
            <div className="space-y-5 text-sm leading-relaxed text-slate-700">
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">1. Использование сервиса</h2>
                <p>
                  CommitGuard помогает составлять ответы на письма и быстрые сообщения с проверкой по заданному описанию бизнеса, правилам и срокам. Вы несете полную ответственность за проверку и подтверждение каждого сообщения перед копированием, сохранением или отправкой.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">
                  2. Подтверждение человеком
                </h2>
                <p>
                  CommitGuard работает по принципу «Автоматизация с человеческим фактором» и никогда не отправляет письма автоматически. Любое исходящее действие требует вашего явного подтверждения в интерфейсе.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">3. Доступность</h2>
                <p>
                  Сервис предоставляется «как есть» без каких-либо гарантий. Мы можем обновлять функции и ограничения для поддержания безопасности и стабильной работы.
                </p>
              </section>
            </div>
          ) : lang === 'uz' ? (
            <div className="space-y-5 text-sm leading-relaxed text-slate-700">
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">1. Xizmatdan foydalanish</h2>
                <p>
                  CommitGuard siz kiritgan biznes ma’lumotlari, qoidalar va loyiha muddatlari asosida xat va tezkor xabarlarga javob qoralama tayyorlashga yordam beradi. Nusxalash, saqlash yoki yuborishdan oldin har bir xabarni tekshirish va tasdiqlash uchun to‘liq javobgarlik sizda qoladi.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">
                  2. Inson tasdig‘i
                </h2>
                <p>
                  CommitGuard «Avtomatlashtirish, lekin inson omili bilan» tamoyili asosida ishlaydi va hech qachon avtomatik xat yubormaydi. Har bir harakat sizning aniq tasdig‘ingizni talab qiladi.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">3. Mavjudlik</h2>
                <p>
                  Xizmat hech qanday kafolatlarsiz taqdim etiladi. Xavfsizlik va barqarorlikni ta’minlash uchun funksiyalar yangilanishi mumkin.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-slate-700">
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">1. Use of Service</h2>
                <p>
                  CommitGuard helps you draft email replies and quick messages checked against your business profile, rules, and dates. You are solely responsible for reviewing and confirming every message before copying, saving, or sending it.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-950">2. Human Confirmation</h2>
                <p>
                  CommitGuard follows &ldquo;Automation, but with human factor&rdquo; and never sends emails automatically. Every outbound action requires your explicit confirmation in the interface.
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
