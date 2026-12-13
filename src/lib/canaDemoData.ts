import type {
  AppLang,
  BusinessProfile,
  PmTask,
  PolicyDocument,
  ProductItem,
} from '../shared/types.ts';

export const CANA_DEMO_EMAIL = 'tashkentmuxammadali@gmail.com';

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function isCanaDemoEmail(email?: string | null): boolean {
  return (email ?? '').trim().toLowerCase() === CANA_DEMO_EMAIL;
}

export function getCanaSeedData(lang: AppLang = 'en'): {
  businessProfile: Omit<BusinessProfile, 'updatedAt'>;
  products: Array<Omit<ProductItem, 'updated_at'>>;
  rules: Array<Partial<PolicyDocument>>;
  projects: Array<Partial<PmTask>>;
} {
  if (lang === 'ru') {
    return {
      businessProfile: {
        companyName: 'CANA School (Central Asian Neuroengineering Academy)',
        tagline: 'Частная школа и лицей в Ташкенте — место, где начинается твое большое будущее',
        aboutText:
          'CANA School — частная общеобразовательная школа в Мирзо-Улугбекском районе Ташкента. Основатель школы — Юсупий Фарангис Улугбековна (сооснователь Interhouse Lyceum, директор Foundation Program в Tashkent University of Technology; образование: УзГУМЯ IELTE, Webster University, American University of Technology). В школе 4 ступени (Нулевой класс, Начальные классы 1–4, Средние классы 5–9 и Лицей 10–11), более 80 квалифицированных преподавателей, 50+ образовательных партнеров и кампус на 800+ ученических мест. Обучение ведется на русском и английском языках (второй иностранный — арабский или китайский). В пакет школьного дня входят 3-разовое питание, учебники, школьная форма, сопровождение психолога и логопеда, а также мобильное приложение CANA School с уведомлениями в Telegram.',
        servicesOverview:
          'Программы и длительность (cana.uz): Нулевой класс (август–июнь, 11 мес., 6 000 000 сум/мес), Начальные классы 1–4 (сентябрь–май, 9 мес., 7 500 000 сум/мес; STEAM, AI, Детский MBA, Public Speaking), Средние классы 5–9 (сентябрь–май, 9 мес., 7 500 000 сум/мес; математика, английский, химия, биология, физика, арабский/китайский), Лицей (сентябрь–15 июня, 9,5 мес., 4 000 000 сум/мес; направления: экономика, медицина, инженерия, юриспруденция, подготовка к IELTS и SAT). Секции: программирование, робототехника, шахматы, искусство, кулинария, падел, футбол, баскетбол, гимнастика, танцы, каратэ.',
        workingHours: 'Пн–Сб, 08:00–17:00 (время Ташкента, GMT+5)',
        contactInfo:
          'Ташкент, Мирзо-Улугбекский р-н, ул. Кибрайская, 7А (махалля Подшобог, ориентир м. Буюк Ипак Йули / Аты-Баты) · Тел: +998 99 906 00 00 · Email: Canaschool@mail.ru · Сайт: https://cana.uz · Instagram: @canaschool.uz · Telegram: @canaschool',
        toneNotes:
          'Отвечайте тепло, уважительно и точно на языке обращения. Называйте официальные цены в сумах/месяц и длительность программ с сайта cana.uz. Упоминайте 10% скидку на второго и последующих детей, но не обещайте несогласованные скидки или зачисление без тестирования и Дня открытых дверей.',
      },
      products: [
        {
          product_id: 'CANA-ZERO',
          name: 'Нулевой класс (подготовка к школе)',
          price: '6 000 000 сум/мес',
          availability: 'in_stock',
          category: 'Школьные программы',
          description:
            'Длительность: август – июнь (11 месяцев; 60 млн сум/год по справочникам). Мягкая адаптация к школе для детей ~6 лет: развитие речи и логики, чтение и письмо на русском и английском, English Start, базовая математика в игровой форме, социализация, 3-разовое питание, форма, учебники, психолог и логопед.',
        },
        {
          product_id: 'CANA-ELEM',
          name: 'Начальные классы (1–4 классы)',
          price: '7 500 000 сум/мес',
          availability: 'in_stock',
          category: 'Школьные программы',
          description:
            'Длительность: сентябрь – май (9 месяцев; 67,5 млн сум/год). Углубленная математика и английский, STEAM, основы AI (искусственного интеллекта) для детей, Детский MBA (финансовая грамотность и предпринимательство), Public Speaking, проектная деятельность, 3-разовое питание, учебники, форма, психолог и логопед.',
        },
        {
          product_id: 'CANA-MID',
          name: 'Средние классы (5–9 классы)',
          price: '7 500 000 сум/мес',
          availability: 'in_stock',
          category: 'Школьные программы',
          description:
            'Длительность: сентябрь – май (9 месяцев; 67,5 млн сум/год). Системная академическая программа на русском и английском: углубленная математика и английский, химия, биология, физика, STEM, Public Speaking, а также второй иностранный язык на выбор (арабский или китайский), 3-разовое питание, форма и учебники.',
        },
        {
          product_id: 'CANA-LYCEUM',
          name: 'Лицей (10–11 классы / 1–2 курсы)',
          price: '4 000 000 сум/мес',
          availability: 'in_stock',
          category: 'Лицей и вузы',
          description:
            'Длительность: сентябрь – 15 июня (9,5 месяцев; 36 млн сум/год). Профильная подготовка по направлениям: экономика, медицина (биология/химия), инженерия (физика/математика) и юриспруденция. Комплексная подготовка к IELTS и SAT, профориентация и поступление в ТОП-вузы Узбекистана и зарубежья (50+ партнеров).',
        },
        {
          product_id: 'CANA-CLUBS',
          name: 'Кружки, IT, робототехника и спорт',
          price: 'По программе / по запросу',
          availability: 'custom_quote',
          category: 'Секции и подготовка',
          description:
            'Внеклассные секции и направления в кампусе CANA School: курсы по программированию и разработке, робототехника, шахматный клуб, искусство и творчество, кулинария, падел, футбол, баскетбол, гимнастика, танцы, каратэ, арабский и китайский языки, IELTS и SAT. Уточняйте в администрации, какие секции включены в тариф.',
        },
      ],
      rules: [
        {
          policy_id: 'CANA-TUITION',
          title: 'Официальная стоимость и длительность программ',
          category: 'rate_card',
          content:
            'Официальные тарифы на cana.uz: Нулевой класс (август–июнь, 11 мес.) — 6 000 000 сум/мес; Начальные классы 1–4 и Средние классы 5–9 (сентябрь–май, 9 мес.) — 7 500 000 сум/мес (67,5 млн сум/год); Лицей (сентябрь–15 июня, 9,5 мес.) — 4 000 000 сум/мес (36 млн сум/год). Запрещено обещать цены ниже прайса.',
        },
        {
          policy_id: 'CANA-SIBLING',
          title: 'Семейная скидка 10% и что включено в обучение',
          category: 'scope',
          content:
            'Действует скидка 10% на второго и каждого последующего ребенка из одной семьи. В пакет школьного обучения входят 3-разовое питание, комплект учебников, школьная форма, занятия с психологом и логопедом и доступ к приложению CANA School. Наличие трансфера (развозки) уточняется индивидуально по тел. +998 99 906 00 00.',
        },
        {
          policy_id: 'CANA-ADMISSIONS',
          title: 'Порядок поступления и День открытых дверей',
          category: 'sla',
          content:
            'Прием в CANA School проходит через запись на День открытых дверей / консультацию и внутреннее тестирование или собеседование по уровню знаний. Не гарантируйте место в классе, стипендию или перевод без прохождения оценки и подписания договора. Режим работы кампуса: Пн–Сб, 08:00–17:00.',
        },
        {
          policy_id: 'CANA-EXAMS',
          title: 'Границы обещаний по IELTS, SAT и поступлению',
          category: 'scope',
          content:
            'Лицей готовит учеников к IELTS, SAT и поступлению по профилям экономики, медицины, инженерии и юриспруденции в сотрудничестве с 50+ партнерами, но нельзя гарантировать конкретный балл экзамена или 100% зачисление в конкретный вуз.',
        },
      ],
      projects: [
        {
          task_id: 'CANA-TOUR-1',
          title: 'День открытых дверей и экскурсия по кампусу (3 класс)',
          clientName: 'Семья Каримовых',
          status: 'Pending',
          approved_due_date: isoDaysFromNow(2),
          notes:
            'Запрос по Начальным классам (7 500 000 сум/мес, 9 мес.), STEAM/Детский MBA и скидке 10% для второго ребенка.',
        },
        {
          task_id: 'CANA-TEST-2',
          title: 'Тестирование и собеседование в Лицей (Инженерия + SAT)',
          clientName: 'Алимов Тимур (10 класс)',
          status: 'Working',
          approved_due_date: isoDaysFromNow(4),
          notes:
            'Проверка уровня математики и английского для программы Лицея (9,5 мес., 4 000 000 сум/мес).',
        },
        {
          task_id: 'CANA-ENROLL-3',
          title: 'Зачисление в Нулевой класс (11 мес.) и оформление формы',
          clientName: 'Семья Назаровых',
          status: 'Done',
          approved_due_date: isoDaysFromNow(-1),
          notes:
            'Договор по программе 6 000 000 сум/мес (август–июнь) оформлен, родители подключены к приложению CANA School.',
        },
      ],
    };
  }

  if (lang === 'uz') {
    return {
      businessProfile: {
        companyName: 'CANA School (Central Asian Neuroengineering Academy)',
        tagline: 'Toshkentdagi xususiy maktab va litsey — katta kelajagingiz boshlanadigan maskan',
        aboutText:
          'CANA School — Toshkent shahrining Mirzo Ulug‘bek tumanidagi xususiy umumta’lim maktabi. Asoschisi — Yusupiy Farangis Ulug‘bekovna (Interhouse Lyceum hammuassisi, Tashkent University of Technology Foundation dasturi direktori; O‘zDJTU IELTE, Webster University, American University of Technology bitiruvchisi). Maktabda 4 ta yo‘nalish (0-sinf, Boshlang‘ich 1–4-sinflar, O‘rta 5–9-sinflar va Litsey 10–11-sinflar), 80+ malakali o‘qituvchi, 50+ xalqaro hamkor va 800+ o‘rinli zamonaviy kampus mavjud. Ta’lim rus va ingliz tillarida (ikkinchi til sifatida arab yoki xitoy tili) olib boriladi. Paketga 3 mahal ovqat, darsliklar, maktab formasi, psixolog va logoped ko‘magi hamda Telegram bildirishnomali CANA School ilovasi kiradi.',
        servicesOverview:
          'Dasturlar va muddatlar (cana.uz): 0-sinf (avgust–iyun, 11 oy, 6 000 000 so‘m/oy), Boshlang‘ich 1–4-sinflar (sentabr–may, 9 oy, 7 500 000 so‘m/oy; STEAM, AI, Bolalar MBA, Public Speaking), O‘rta 5–9-sinflar (sentabr–may, 9 oy, 7 500 000 so‘m/oy; matematika, ingliz tili, kimyo, biologiya, fizika, arab/xitoy tili), Litsey (sentabr–15-iyun, 9,5 oy, 4 000 000 so‘m/oy; iqtisodiyot, tibbiyot, muhandislik, huquqshunoslik, IELTS va SAT tayyorlov). To‘garaklar: dasturlash, robototexnika, shaxmat, san’at, pazandachilik, padel, futbol, basketbol, gimnastika, raqs, karate.',
        workingHours: 'Du–Sha, 08:00–17:00 (Toshkent vaqti, GMT+5)',
        contactInfo:
          'Toshkent, Mirzo Ulug‘bek tumani, Qibray ko‘chasi, 7A (Podshobog‘ mahallasi, Buyuk Ipak Yo‘li metrosi / Aty-Baty yaqinida) · Tel: +998 99 906 00 00 · Email: Canaschool@mail.ru · Sayt: https://cana.uz · Instagram: @canaschool.uz · Telegram: @canaschool',
        toneNotes:
          'Ota-onalar va abituriyentlarga samimiy, aniq va tushunarli javob bering. cana.uz saytidagi oylik narxlar va o‘qish muddatlarini aniq keltiring. Bir oiladan 2- va keyingi farzandlar uchun 10% chegirma mavjudligini ayting, lekin kirish testidan va Ochiq eshiklar kunidan oldin kafolatlangan qabul yoki qo‘shimcha chegirma va’da qilmang.',
      },
      products: [
        {
          product_id: 'CANA-ZERO',
          name: '0-sinf (Maktabga tayyorlov)',
          price: '6 000 000 so‘m/oy',
          availability: 'in_stock',
          category: 'Maktab dasturlari',
          description:
            'Muddati: avgust – iyun (11 oy; ma’lumotnomalarda yillik 60 mln so‘m). ~6 yoshli bolalar uchun maktabga moslashuv: nutq va mantiq, rus va ingliz tillarida o‘qish/yozish, English Start, o‘yin shaklida boshlang‘ich matematika, ijtimoiylashuv, 3 mahal ovqat, forma, darsliklar, psixolog va logoped.',
        },
        {
          product_id: 'CANA-ELEM',
          name: 'Boshlang‘ich sinflar (1–4-sinflar)',
          price: '7 500 000 so‘m/oy',
          availability: 'in_stock',
          category: 'Maktab dasturlari',
          description:
            'Muddati: sentabr – may (9 oy; yiliga 67,5 mln so‘m). Chuqurlashtirilgan matematika va ingliz tili, STEAM, bolalar uchun AI (sun’iy intellekt), Bolalar MBA (tadbirkorlik va moliyaviy savodxonlik), Public Speaking, loyihalar, 3 mahal ovqat, darsliklar, forma, psixolog va logoped.',
        },
        {
          product_id: 'CANA-MID',
          name: 'O‘rta sinflar (5–9-sinflar)',
          price: '7 500 000 so‘m/oy',
          availability: 'in_stock',
          category: 'Maktab dasturlari',
          description:
            'Muddati: sentabr – may (9 oy; yiliga 67,5 mln so‘m). Rus va ingliz tillarida tizimli ta’lim: chuqurlashtirilgan matematika va ingliz tili, kimyo, biologiya, fizika, STEM, Public Speaking va ikkinchi xorijiy til tanlovi (arab yoki xitoy tili), 3 mahal ovqat, forma va darsliklar.',
        },
        {
          product_id: 'CANA-LYCEUM',
          name: 'Litsey (10–11-sinflar / 1–2-kurslar)',
          price: '4 000 000 so‘m/oy',
          availability: 'in_stock',
          category: 'Litsey va OTM tayyorlov',
          description:
            'Muddati: sentabr – 15-iyun (9,5 oy; yiliga 36 mln so‘m). Ixtisoslashgan yo‘nalishlar: iqtisodiyot, tibbiyot (biologiya/kimyo), muhandislik (fizika/matematika) va huquqshunoslik. IELTS va SAT tayyorlov, kasbga yo‘naltirish va O‘zbekiston hamda xorijdagi TOP OTMlarga (50+ hamkor) kirishga tayyorlash.',
        },
        {
          product_id: 'CANA-CLUBS',
          name: 'To‘garaklar, IT, robototexnika va sport',
          price: 'Dastur asosida / so‘rov bo‘yicha',
          availability: 'custom_quote',
          category: 'Qo‘shimcha mashg‘ulotlar',
          description:
            'CANA School kampusidagi to‘garaklar: dasturlash kurslari, robototexnika, shaxmat klubi, san’at va ijod, pazandachilik, padel, futbol, basketbol, gimnastika, raqs, karate, arab va xitoy tillari, IELTS va SAT. Qaysi to‘garaklar tarifga kirishini ma’muriyatdan aniqlashtiring.',
        },
      ],
      rules: [
        {
          policy_id: 'CANA-TUITION',
          title: 'Rasmiy o‘quv narxlari va davomiylik qoidasi',
          category: 'rate_card',
          content:
            'cana.uz rasmiy narxlari: 0-sinf (avgust–iyun, 11 oy) — 6 000 000 so‘m/oy; Boshlang‘ich 1–4 va O‘rta 5–9-sinflar (sentabr–may, 9 oy) — 7 500 000 so‘m/oy (yiliga 67,5 mln so‘m); Litsey (sentabr–15-iyun, 9,5 oy) — 4 000 000 so‘m/oy (yiliga 36 mln so‘m). Tasdiqlanmagan arzon narx va’da qilmang.',
        },
        {
          policy_id: 'CANA-SIBLING',
          title: 'Oilaviy 10% chegirma va tarif ichidagi xizmatlar',
          category: 'scope',
          content:
            'Bir oiladan ikkinchi va har bir keyingi farzand uchun 10% chegirma mavjud. Maktab to‘lovi ichiga 3 mahal ovqat, darsliklar, maktab formasi, psixolog va logoped mashg‘ulotlari hamda CANA School ilovasi kiradi. Avtobus (transfer) masalasi +998 99 906 00 00 orqali alohida aniqlashtiriladi.',
        },
        {
          policy_id: 'CANA-ADMISSIONS',
          title: 'Qabul tartibi va Ochiq eshiklar kuni',
          category: 'sla',
          content:
            'Qabul Ochiq eshiklar kuni / maslahatga yozilish hamda ichki bilim darajasi testi va suhbat asosida amalga oshiriladi. Sinovdan va shartnomadan oldin sinfda joy yoki grant kafolatlamang. Kampus ish vaqti: Du–Sha, 08:00–17:00.',
        },
        {
          policy_id: 'CANA-EXAMS',
          title: 'IELTS, SAT va OTMga kirish bo‘yicha cheklov',
          category: 'scope',
          content:
            'Litsey IELTS, SAT va iqtisodiyot, tibbiyot, muhandislik hamda huquqshunoslik bo‘yicha 50+ hamkor OTMlarga tayyorlaydi, ammo aniq imtihon bali yoki 100% OTMga kirish kafolatini bermang.',
        },
      ],
      projects: [
        {
          task_id: 'CANA-TOUR-1',
          title: 'Ochiq eshiklar kuni va kampus bo‘ylab ekskursiya (3-sinf)',
          clientName: 'Karimovlar oilasi',
          status: 'Pending',
          approved_due_date: isoDaysFromNow(2),
          notes:
            'Boshlang‘ich sinf (7 500 000 so‘m/oy, 9 oy), STEAM/Bolalar MBA va 2-farzand uchun 10% chegirma bo‘yicha murojaat.',
        },
        {
          task_id: 'CANA-TEST-2',
          title: 'Litseyga kirish testi va suhbat (Muhandislik + SAT)',
          clientName: 'Alimov Timur (10-sinf)',
          status: 'Working',
          approved_due_date: isoDaysFromNow(4),
          notes:
            '9,5 oylik Litsey dasturi (4 000 000 so‘m/oy) uchun matematika va ingliz tili sinovi belgilangan.',
        },
        {
          task_id: 'CANA-ENROLL-3',
          title: '0-sinf (11 oy) shartnomasi va maktab formasi o‘lchami',
          clientName: 'Nazarovlar oilasi',
          status: 'Done',
          approved_due_date: isoDaysFromNow(-1),
          notes:
            '6 000 000 so‘m/oy (avgust–iyun) shartnomasi imzolandi, CANA School ilovasiga ulandi.',
        },
      ],
    };
  }

  return {
    businessProfile: {
      companyName: 'CANA School (Central Asian Neuroengineering Academy)',
      tagline: 'Private school & lyceum in Tashkent — where your big future begins',
      aboutText:
        'CANA School (Central Asian Neuroengineering Academy) is a private general-education school in Mirzo-Ulugbek District, Tashkent. Founded by Farangis Ulugbekovna Yusupiy (Co-founder of Interhouse Lyceum and Director of the Foundation Program at Tashkent University of Technology; UzSWLU IELTE, Webster University, American University of Technology). The campus serves 800+ students with 80+ qualified teachers and 50+ global educational & university partners across 4 academic stages: Zero Grade, Elementary (Grades 1–4), Middle School (Grades 5–9), and Lyceum (Grades 10–11). Instruction is offered in Russian and English, with Arabic or Chinese available as a second foreign language. School packages include 3 meals/day, textbooks, school uniform, psychologist and speech-therapist support, plus the CANA School mobile app with Telegram parent updates.',
      servicesOverview:
        'Programs & Longevity (cana.uz): Zero Grade (Aug–Jun, 11 months, 6,000,000 UZS/mo), Elementary Grades 1–4 (Sep–May, 9 months, 7,500,000 UZS/mo; STEAM, AI, Kids MBA, Public Speaking), Middle School Grades 5–9 (Sep–May, 9 months, 7,500,000 UZS/mo; Math, English, Chemistry, Biology, Physics, Arabic/Chinese), Lyceum Grades 10–11 (Sep–Jun 15, 9.5 months, 4,000,000 UZS/mo; Economics, Medicine, Engineering, Law tracks + IELTS & SAT prep). Extracurriculars: Programming/IT, Robotics, Chess, Art, Culinary Arts, Padel, Football, Basketball, Gymnastics, Dance, Karate.',
      workingHours: 'Mon–Sat, 08:00–17:00 (Tashkent Time, GMT+5)',
      contactInfo:
        'Mirzo-Ulugbek District, Qibray St. 7A (Podshobog mahalla, near Buyuk Ipak Yuli metro / Aty-Baty), Tashkent · Tel: +998 99 906 00 00 · Email: Canaschool@mail.ru · Website: https://cana.uz · Instagram: @canaschool.uz · Telegram: @canaschool',
      toneNotes:
        'Respond warmly, clearly, and accurately in the parent or student language (EN/RU/UZ). Always cite exact UZS monthly tuition and program duration from cana.uz. Mention the 10% sibling discount when relevant, but never promise unapproved fee reductions or guaranteed enrollment prior to an entrance assessment and Open House consultation.',
    },
    products: [
      {
        product_id: 'CANA-ZERO',
        name: 'Zero Grade / Preschool Prep (Нулевой класс)',
        price: '6,000,000 UZS/mo',
        availability: 'in_stock',
        category: 'School Programs',
        description:
          'Duration: August – June (11 months; 60M UZS/year directory benchmark). Gentle school adaptation for ~6-year-olds: speech & logic, reading & writing in Russian and English, English Start, playful basic math, socialization, 3 meals/day, school uniform, textbooks, psychologist & speech therapist.',
      },
      {
        product_id: 'CANA-ELEM',
        name: 'Elementary School (Grades 1–4)',
        price: '7,500,000 UZS/mo',
        availability: 'in_stock',
        category: 'School Programs',
        description:
          'Duration: September – May (9 months; 67.5M UZS/year). Intensive mathematics and English alongside STEAM, AI for kids, Kids MBA (financial literacy & entrepreneurship), Public Speaking, project-based learning, 3 meals/day, textbooks, uniform, psychologist & speech therapist.',
      },
      {
        product_id: 'CANA-MID',
        name: 'Middle School (Grades 5–9)',
        price: '7,500,000 UZS/mo',
        availability: 'in_stock',
        category: 'School Programs',
        description:
          'Duration: September – May (9 months; 67.5M UZS/year). Systematic bilingual (Russian & English) academic track: advanced mathematics & English, Chemistry, Biology, Physics, STEM, Public Speaking, plus choice of Arabic or Chinese second foreign language, 3 meals/day, uniform & textbooks.',
      },
      {
        product_id: 'CANA-LYCEUM',
        name: 'Lyceum / High School (Grades 10–11)',
        price: '4,000,000 UZS/mo',
        availability: 'in_stock',
        category: 'Lyceum & University Prep',
        description:
          'Duration: September – June 15 (9.5 months; 36M UZS/year). Specialized university-prep tracks in Economics, Medicine (Biology/Chemistry), Engineering (Physics/Math), or Law, paired with comprehensive IELTS & SAT preparation, career guidance, and admissions support for top universities in Uzbekistan and abroad.',
      },
      {
        product_id: 'CANA-CLUBS',
        name: 'IT Coding, Robotics, Languages & Sports Clubs',
        price: 'Included / Custom Quote',
        availability: 'custom_quote',
        category: 'Extracurriculars & Prep',
        description:
          'On-campus clubs at CANA School: Programming & Development, Robotics, Chess Club, Art & Creativity, Culinary Arts, Padel, Football, Basketball, Gymnastics, Dance, Karate, Arabic & Chinese language tracks, and IELTS/SAT prep. Admissions confirms which clubs are bundled per grade level.',
      },
    ],
    rules: [
      {
        policy_id: 'CANA-TUITION',
        title: 'Published Tuition & Academic Program Longevity',
        category: 'rate_card',
        content:
          'Official rates on cana.uz: Zero Grade (Aug–Jun, 11 mos) = 6,000,000 UZS/mo; Elementary 1–4 & Middle 5–9 (Sep–May, 9 mos) = 7,500,000 UZS/mo (67.5M UZS/yr); Lyceum (Sep–Jun 15, 9.5 mos) = 4,000,000 UZS/mo (36M UZS/yr). Never quote lower rates or unapproved tuition waivers.',
      },
      {
        policy_id: 'CANA-SIBLING',
        title: '10% Sibling Discount & Package Inclusions',
        category: 'scope',
        content:
          'A 10% tuition discount applies to the second and each subsequent child from the same family. Full school packages include 3 meals/day, textbook sets, school uniform, psychologist & speech-therapist support, and the CANA School mobile app. Shuttle/bus availability must be confirmed individually with admissions (+998 99 906 00 00).',
      },
      {
        policy_id: 'CANA-ADMISSIONS',
        title: 'Admissions Testing & Open House Policy',
        category: 'sla',
        content:
          'Admission requires scheduling an Open House tour or consultation and completing an internal academic placement assessment and interview. Never guarantee a seat reservation or scholarship over email prior to testing and contract signing. Campus hours: Mon–Sat 08:00–17:00.',
      },
      {
        policy_id: 'CANA-EXAMS',
        title: 'IELTS, SAT & University Acceptance Boundaries',
        category: 'scope',
        content:
          'Lyceum provides structured IELTS, SAT, and track-based preparation across Economics, Medicine, Engineering, and Law with 50+ partner universities, but replies must never guarantee a specific IELTS/SAT score or 100% university admission outcome.',
      },
    ],
    projects: [
      {
        task_id: 'CANA-TOUR-1',
        title: 'Open House Campus Tour & Elementary Consultation (Grade 3)',
        clientName: 'Karimova Family',
        status: 'Pending',
        approved_due_date: isoDaysFromNow(2),
        notes:
          'Parent asked about Elementary 9-month program (7,500,000 UZS/mo), Kids MBA, 3 meals/day, and 10% sibling discount.',
      },
      {
        task_id: 'CANA-TEST-2',
        title: 'Lyceum Entrance Assessment — Engineering & SAT Track',
        clientName: 'Timur Alimov (Grade 10)',
        status: 'Working',
        approved_due_date: isoDaysFromNow(4),
        notes:
          'Math & English placement review for the 9.5-month Lyceum track (4,000,000 UZS/mo).',
      },
      {
        task_id: 'CANA-ENROLL-3',
        title: 'Zero Grade (11-Month Prep) Contract & Uniform Sizing',
        clientName: 'Nazarov Family',
        status: 'Done',
        approved_due_date: isoDaysFromNow(-1),
        notes:
          'August–June Zero Grade enrollment (6,000,000 UZS/mo) finalized and CANA School app access activated.',
      },
    ],
  };
}
