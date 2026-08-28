import { BoardGame, KickstarterCampaign, Vendor, User, Order } from '../types';

export const mockVendors: Vendor[] = [
  {
    id: 'ven_mastophil',
    nameFa: 'مستفیل گیمز (Mastophil)',
    nameEn: 'Mastophil Games',
    slug: 'mastophil-games',
    logo: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=200&auto=format&fit=crop&q=80',
    banner: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?w=1200&auto=format&fit=crop&q=80',
    descriptionFa: 'تولیدکننده پیشگام بازی‌های رومیزی استراتژیک و بومی‌سازی نسخه‌های باکیفیت جهانی در ایران با بیش از ۷ سال سابقه تولید قطعات سفارشی چوبی و مینیاتوری.',
    website: 'https://mastophil.ir',
    instagram: '@mastophil_games',
    telegram: '@mastophil',
    verified: true,
    rating: 4.9,
    gamesCount: 8,
    campaignsCount: 3,
    city: 'تهران',
    foundedYear: 1397,
    bankCardInfo: {
      bankName: 'بانک ملت',
      cardNumber: '۶۱۰۴-۳۳۷۸-۹۸۲۰-۴۱۱۲',
      shebaNumber: 'IR720120000000003456789123',
      accountHolderName: 'شرکت مستفیل اندیشه نو (مهندس رحمانی)',
    }
  },
  {
    id: 'ven_hoopa',
    nameFa: 'هوپا گیمز (Hoopa Games)',
    nameEn: 'Hoopa Games',
    slug: 'hoopa-games',
    logo: 'https://images.unsplash.com/photo-1563089145-599997674d42?w=200&auto=format&fit=crop&q=80',
    banner: 'https://images.unsplash.com/photo-1606167668584-78701c57f13d?w=1200&auto=format&fit=crop&q=80',
    descriptionFa: 'ناشر معتبر بازی‌های خانوادگی، پارتی‌گیم‌ها و رده سنی کودک و نوجوان با بالاترین استاندارد مقوای کره‌ای و بسته‌بندی صادراتی.',
    website: 'https://hoopa.ir',
    instagram: '@hoopagames',
    telegram: '@hoopa_channel',
    verified: true,
    rating: 4.8,
    gamesCount: 24,
    campaignsCount: 2,
    city: 'تهران',
    foundedYear: 1394,
    bankCardInfo: {
      bankName: 'بانک سامان',
      cardNumber: '۶۲۱۹-۸۶۱۰-۵۵۴۲-۸۹۳۱',
      shebaNumber: 'IR560560000000009876543210',
      accountHolderName: 'گروه فرهنگی تولیدی بازی‌های هوپا',
    }
  },
  {
    id: 'ven_roomiz',
    nameFa: 'رومیز گیمز (Roomiz Studio)',
    nameEn: 'Roomiz Studio',
    slug: 'roomiz-studio',
    logo: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=200&auto=format&fit=crop&q=80',
    banner: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=1200&auto=format&fit=crop&q=80',
    descriptionFa: 'تیم خلاق تولید و ترجمه تخصصی عمیق‌ترین بازی‌های سبک تماتیک، داستان‌محور، فانتزی و کمپین‌های کیک‌استارتر با مجسمه‌های رزینی.',
    website: 'https://roomizgames.ir',
    instagram: '@roomizgames',
    telegram: '@roomiz',
    verified: true,
    rating: 4.95,
    gamesCount: 6,
    campaignsCount: 4,
    city: 'اصفهان',
    foundedYear: 1398,
    bankCardInfo: {
      bankName: 'بانک پاسارگاد',
      cardNumber: '۵۰۲۲-۲۹۱۰-۸۸۴۵-۷۶۰۳',
      shebaNumber: 'IR900570000000001234567890',
      accountHolderName: 'استودیو طراحی و نشر بازی‌های رومیز',
    }
  },
  {
    id: 'ven_baziman',
    nameFa: 'بازیمن (Baziman Creative)',
    nameEn: 'Baziman',
    slug: 'baziman',
    logo: 'https://images.unsplash.com/photo-1614680376593-902f749f7ffc?w=200&auto=format&fit=crop&q=80',
    banner: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=1200&auto=format&fit=crop&q=80',
    descriptionFa: 'طراحی و توسعه بردگیم‌های ۱۰۰٪ اصیل ایرانی با تم تاریخی، افسانه‌های کهن و داستان‌های شاهنامه با گیم‌پلی اروپایی مدرن.',
    website: 'https://baziman.com',
    instagram: '@baziman_ir',
    telegram: '@baziman_boardgames',
    verified: true,
    rating: 4.7,
    gamesCount: 5,
    campaignsCount: 2,
    city: 'مشهد',
    foundedYear: 1399,
    bankCardInfo: {
      bankName: 'بانک تجارت',
      cardNumber: '۵۸۵۹-۸۳۱۰-۶۶۷۷-۳۴۱۸',
      shebaNumber: 'IR330180000000004561237890',
      accountHolderName: 'محمد صادقی (مدیر نشر بازیمن)',
    }
  }
];

export const mockGames: BoardGame[] = [
  {
    id: 'bg_blood_rage_fa',
    slug: 'blood-rage-deluxe-persian',
    titleFa: 'بلاد ریج: نسخه دیلاکس فارسی (Blood Rage)',
    titleEn: 'Blood Rage: Deluxe Persian Edition',
    bggId: 170216,
    yearPublished: 2024,
    priceToman: 3850000,
    originalPriceToman: 4600000,
    inStock: true,
    stockCount: 150,
    wpProductId: 1042,
    wpProductUrl: 'https://onito.ir/product/blood-rage-deluxe',
    minPlayers: 2,
    maxPlayers: 4,
    bestPlayerCount: '4 نفره',
    recommendedPlayerCount: '3 تا 4 نفره',
    minPlaytime: 60,
    maxPlaytime: 90,
    minAge: 14,
    complexityWeight: 2.88,
    boxDimensions: {
      lengthMm: 310,
      widthMm: 310,
      heightMm: 105,
      weightGrams: 2400
    },
    sleeves: [
      {
        id: 'slv_std_usa',
        name: 'اسلیو استاندارد امریکن (Standard USA)',
        widthMm: 56,
        heightMm: 87,
        cardCount: 102,
        pricePerPackToman: 85000,
        packQuantity: 60,
        brand: 'مایفار اولترا مات'
      },
      {
        id: 'slv_monster_tarot',
        name: 'اسلیو سایز بزرگ هیولاها (Tarot Size)',
        widthMm: 70,
        heightMm: 120,
        cardCount: 24,
        pricePerPackToman: 95000,
        packQuantity: 30,
        brand: 'مایفار کلیر پروتکت'
      }
    ],
    editions: [
      {
        id: 'ed_std',
        name: 'نسخه استاندارد جعبه فارسی (با مینیاتورهای پلاستیکی پایه)',
        publisher: 'مستفیل گیمز',
        language: 'فارسی / انگلیسی (کارت‌ها دو زبانه)',
        releaseYear: 1403,
        priceModifierToman: 0,
        inStock: true
      },
      {
        id: 'ed_deluxe_resin',
        name: 'نسخه دیلاکس کالکتور (مینیاتورهای رزینی و رنگ‌شده + توکن‌های فلزی)',
        publisher: 'مستفیل گیمز',
        language: 'فارسی اختصاصی',
        releaseYear: 1403,
        priceModifierToman: 1100000,
        inStock: true
      }
    ],
    mechanisms: ['Card Drafting', 'Area Majority / Influence', 'Action Points', 'Hand Management', 'Take That'],
    categories: ['Mythology', 'Miniatures', 'Fighting', 'Fantasy', 'Territory Building'],
    descriptionFa: 'راگناروک فرا رسیده و پایان جهان نزدیک است! در بازی حماسی بلاد ریج اثر طراح نابغه اریک لانگ، شما در نقش وایکینگ‌های شجاع به نبرد می‌پردازید تا با کسب بیشترین افتخار و افتادن در میدان نبرد، به تالار والهالا راه یابید. این نسخه بازتولید شده با متریال صادراتی، مینیاتورهای با جزییات خیره‌کننده و قوانین کاملاً فارسی ویرایش سوم است.',
    shortDescriptionFa: 'نبرد حماسی وایکینگ‌ها برای افتخار در آستانه راگناروک، همراه با مکانیزم کارت درفتینگ و کنترل منطقه.',
    featuresFa: [
      'شامل ۴۹ مینیاتور فوق‌العاده با جزییات بالا',
      'کارت‌ها با روکش عاجی ضد خش ۳۵۰ گرمی',
      'دفترچه راهنمای تمام‌رنگی همراه با راهنمای استراتژی',
      'صفحه بازی پارچه‌ای سفارشی ضد آب در نسخه کالکتور'
    ],
    contentsListFa: [
      'صفحه اصلی نقشه ایگدراسیل و ۹ قلمرو',
      '۴۹ عدد فیگور مینیاتوری دقیق',
      '۱۰۲ عدد کارت دوران‌های سه‌گانه',
      '۴ عدد صفحه قبیله دورو لمینیت',
      'توکن‌های اختصاصی افتخار و خشم'
    ],
    images: {
      cover: 'https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=800&auto=format&fit=crop&q=80',
      box3D: 'https://images.unsplash.com/photo-1563941402622-4e7a488bcc57?w=800&auto=format&fit=crop&q=80',
      gallery: [
        'https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=800&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1606167668584-78701c57f13d?w=800&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1511512578047-dfb367046420?w=800&auto=format&fit=crop&q=80'
      ]
    },
    vendorId: 'ven_mastophil',
    isKickstarter: true,
    campaignId: 'cmp_blood_rage_reprint',
    targetQuotaCount: 150,
    currentPreordersCount: 118,
    minAdvanceDepositPercentage: 40,
    productionQuotaStatus: 'collecting_preorders',
    availableAddons: [
      {
        id: 'addon_cloth_board',
        titleFa: 'برد اضافه صحافی‌شده دوبل لوکس (Board Extension)',
        priceToman: 500000,
        descriptionFa: 'صفحه بازی بزرگتر با روکش کتان ضخیم ۳ میلی‌متری و لبه‌های دوخته‌شده ضد سایش.',
        category: 'deluxe'
      },
      {
        id: 'addon_gods_miniatures',
        titleFa: 'پک مینیاتورهای اختصاصی خدایان آزگارد (Gods of Asgard)',
        priceToman: 650000,
        descriptionFa: 'شامل ۳ فیگور رزینی با جزییات بالا (ثور، اودین و لوکی) به همراه کارت‌های قوانین اختصاصی.',
        category: 'component'
      },
      {
        id: 'addon_metal_coins',
        titleFa: 'مجموعه سکه‌ها و توکن‌های فلزی سنگین + کیسه مخمل',
        priceToman: 320000,
        descriptionFa: 'جایگزین توکن‌های مقوایی با سکه‌های آلیاژ برنج سنگین و طرح برجسته وایکینگی.',
        category: 'component'
      },
      {
        id: 'addon_full_sleeves',
        titleFa: 'پک کامل اسلیوهای مات اختصاصی مایفار',
        priceToman: 140000,
        descriptionFa: 'پوشش محافظتی ۱۲۶ عددی ضد خش و مات برای تمام کارت‌های بازی.',
        category: 'sleeves'
      }
    ],
    installmentSupported: true,
    installmentPlans: [
      {
        id: 'plan_cash_discount',
        title: 'پرداخت نقدی ۱۰۰٪ (با ۵٪ تخفیف تسویه کامل)',
        installmentCount: 1,
        interestRatePercent: 0,
        descriptionFa: 'پرداخت یکجای کل مبلغ با ارسال فوری و بدون کارمزد',
        badgeText: 'تخفیف نقدی',
        stages: [
          { stageNumber: 1, stageName: 'تسویه کامل نقدی', percentage: 100, dueDateDescription: 'هنگام ثبت سفارش', isCurrentStage: true }
        ]
      },
      {
        id: 'plan_2stage_50_50',
        title: 'طرح ۲ قسطه (۵۰٪ پیش‌پرداخت + ۵۰٪ ماه بعد)',
        installmentCount: 2,
        interestRatePercent: 0,
        descriptionFa: 'پرداخت در ۲ مرحله با کارمزد صفر درصد',
        badgeText: 'کارمزد ۰٪',
        stages: [
          { stageNumber: 1, stageName: 'پیش‌پرداخت اولیه (۵۰٪)', percentage: 50, dueDateDescription: 'امروز هنگام سفارش', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم (۵۰٪)', percentage: 50, dueDateDescription: '۳۰ روز پس از ثبت سفارش' }
        ]
      },
      {
        id: 'plan_3stage_prod',
        title: 'طرح ۳ قسطه (۴۰٪ + ۳۰٪ + ۳۰٪ همگام با تولید)',
        installmentCount: 3,
        interestRatePercent: 2,
        descriptionFa: '۴۰٪ هنگام پیش‌خرید، ۳۰٪ اواسط شهریور (چاپ) و ۳۰٪ هنگام ارسال (مهر)',
        badgeText: 'محبوب‌ترین',
        stages: [
          { stageNumber: 1, stageName: 'پیش‌پرداخت پیش‌خرید (۴۰٪)', percentage: 40, dueDateDescription: 'هنگام سفارش امروز', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم: فاز چاپ و تولید (۳۰٪)', percentage: 30, dueDateDescription: '۱۵ شهریور ۱۴۰۵' },
          { stageNumber: 3, stageName: 'قسط سوم: آماده‌سازی ارسال (۳۰٪)', percentage: 30, dueDateDescription: '۱۵ مهر ۱۴۰۵' }
        ]
      },
      {
        id: 'plan_4stage_monthly',
        title: 'طرح ۴ قسطه ماهانه (۲۵٪ هر ماه)',
        installmentCount: 4,
        interestRatePercent: 3.5,
        descriptionFa: 'پرداخت در ۴ قسط مساوی ۲۵٪ طی ۴ ماه متوالی با ۳.۵٪ کارمزد کل',
        badgeText: '۴ ماهه',
        stages: [
          { stageNumber: 1, stageName: 'قسط اول (۲۵٪)', percentage: 25, dueDateDescription: 'امروز', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم (۲۵٪)', percentage: 25, dueDateDescription: '۳۰ روز بعد' },
          { stageNumber: 3, stageName: 'قسط سوم (۲۵٪)', percentage: 25, dueDateDescription: '۶۰ روز بعد' },
          { stageNumber: 4, stageName: 'قسط چهارم (۲۵٪)', percentage: 25, dueDateDescription: '۹۰ روز بعد' }
        ]
      }
    ],
    rating: 4.9,
    reviewsCount: 84,
    bggRank: 38,
    tags: ['پیش‌خرید ویژه', 'استراتژیک', 'مینیاتوری', 'درفتینگ', 'پیشنهاد ویژه']
  },
  {
    id: 'bg_scythe_fa',
    slug: 'scythe-collector-edition-fa',
    titleFa: 'سایث: نسخه کلکسیونی فارسی (Scythe)',
    titleEn: 'Scythe: Persian Collector Edition',
    bggId: 169786,
    yearPublished: 2023,
    priceToman: 4200000,
    originalPriceToman: 4900000,
    inStock: true,
    stockCount: 42,
    wpProductId: 1045,
    wpProductUrl: 'https://onito.ir/product/scythe-persian',
    minPlayers: 1,
    maxPlayers: 5,
    bestPlayerCount: '4 نفره',
    recommendedPlayerCount: '3 تا 5 نفره',
    minPlaytime: 90,
    maxPlaytime: 140,
    minAge: 14,
    complexityWeight: 3.44,
    boxDimensions: {
      lengthMm: 370,
      widthMm: 300,
      heightMm: 100,
      weightGrams: 3200
    },
    sleeves: [
      {
        id: 'slv_scythe_std',
        name: 'اسلیو کارت‌های مأموریت و نبرد (Euro Standard)',
        widthMm: 57.5,
        heightMm: 89,
        cardCount: 96,
        pricePerPackToman: 90000,
        packQuantity: 50,
        brand: 'مایفار پریمیوم'
      },
      {
        id: 'slv_scythe_encounters',
        name: 'اسلیو سایز بزرگ ماجراجویی (Large Encounter)',
        widthMm: 70,
        heightMm: 110,
        cardCount: 42,
        pricePerPackToman: 110000,
        packQuantity: 50,
        brand: 'مایفار دبل کلیر'
      }
    ],
    editions: [
      {
        id: 'ed_scythe_persian_full',
        name: 'نسخه کامل با سکه‌های فلزی و ربات‌های سه‌بعدی',
        publisher: 'رومیز گیمز',
        language: 'فارسی کامل',
        releaseYear: 1402,
        priceModifierToman: 0,
        inStock: true
      }
    ],
    mechanisms: ['Engine Building', 'Grid Movement', 'Variable Player Powers', 'Resource Management', 'Solo / Automa'],
    categories: ['Economic', 'Science Fiction', 'Alternate History', 'Miniatures', 'Territory Building'],
    descriptionFa: 'در تاریخ جایگزین دهه ۱۹۲۰ میلادی در اروپای شرقی پس از جنگ بزرگ، خاکسترها هنوز گرمند و دولت‌شهری به نام «کارخانه» توجه قدرت‌های همسایه را جلب کرده است. سایث یک بازی بی‌نظیر موتور سازی، کنترل منابع و فرماندهی ارتش‌های مکانیزه است.',
    shortDescriptionFa: 'بازی استراتژیک رتبه بالای BGG در اروپای دهه ۱۹۲۰ با روبات‌های غول‌پیکر و مدیریت منابع.',
    featuresFa: [
      'دارای مکانیزم سولو (تکنوازی اتوما) فوق‌العاده قوی',
      'صفحات بازیکن دولایه حرفه‌ای با فرورفتگی چوبی',
      'بیش از ۱۰۰ قطعه چوبی تراش‌خورده اختصاصی منابع'
    ],
    contentsListFa: [
      'صفحه عظیم نقشه اصلی اروپای شرقی',
      '۵ صفحه ماتریس بازیکنان دولایه',
      '۲۵ عدد مینیاتور ربات مکانیکی',
      'سکه‌های فلزی با طرح اختصاصی'
    ],
    images: {
      cover: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800&auto=format&fit=crop&q=80',
      gallery: [
        'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=800&auto=format&fit=crop&q=80'
      ]
    },
    vendorId: 'ven_roomiz',
    isKickstarter: false,
    installmentSupported: true,
    installmentPlans: [
      {
        id: 'plan_scythe_cash',
        title: 'پرداخت نقدی',
        installmentCount: 1,
        interestRatePercent: 0,
        descriptionFa: 'تسویه کامل نقدی',
        badgeText: 'نقدی',
        stages: [
          { stageNumber: 1, stageName: 'پرداخت نقدی', percentage: 100, dueDateDescription: 'هنگام ثبت سفارش', isCurrentStage: true }
        ]
      },
      {
        id: 'plan_scythe_2stage',
        title: 'اقساط ۲ مرحله‌ای',
        installmentCount: 2,
        interestRatePercent: 0,
        descriptionFa: 'پرداخت در ۲ قسط',
        badgeText: 'اقساط',
        stages: [
          { stageNumber: 1, stageName: 'قسط اول (۵۰٪)', percentage: 50, dueDateDescription: 'امروز', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم (۵۰٪)', percentage: 50, dueDateDescription: '۳۰ روز بعد' }
        ]
      },
      {
        id: 'plan_scythe_3stage',
        title: 'اقساط ۳ مرحله‌ای',
        installmentCount: 3,
        interestRatePercent: 0,
        descriptionFa: 'پرداخت در ۳ قسط',
        badgeText: 'اقساط',
        stages: [
          { stageNumber: 1, stageName: 'قسط اول (۳۵٪)', percentage: 35, dueDateDescription: 'امروز', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم (۳۵٪)', percentage: 35, dueDateDescription: '۳۰ روز بعد' },
          { stageNumber: 3, stageName: 'قسط سوم (۳۰٪)', percentage: 30, dueDateDescription: '۶۰ روز بعد' }
        ]
      },
      {
        id: 'plan_scythe_6stage',
        title: 'اقساط ۶ مرحله‌ای',
        installmentCount: 6,
        interestRatePercent: 0,
        descriptionFa: 'پرداخت در ۶ قسط',
        badgeText: 'اقساط',
        stages: [
          { stageNumber: 1, stageName: 'قسط اول (۲۰٪)', percentage: 20, dueDateDescription: 'امروز', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم (۱۶٪)', percentage: 16, dueDateDescription: '۳۰ روز بعد' },
          { stageNumber: 3, stageName: 'قسط سوم (۱۶٪)', percentage: 16, dueDateDescription: '۶۰ روز بعد' },
          { stageNumber: 4, stageName: 'قسط چهارم (۱۶٪)', percentage: 16, dueDateDescription: '۹۰ روز بعد' },
          { stageNumber: 5, stageName: 'قسط پنجم (۱۶٪)', percentage: 16, dueDateDescription: '۱۲۰ روز بعد' },
          { stageNumber: 6, stageName: 'قسط ششم (۱۶٪)', percentage: 16, dueDateDescription: '۱۵۰ روز بعد' }
        ]
      }
    ],
    rating: 4.95,
    reviewsCount: 112,
    bggRank: 16,
    tags: ['سنگین', 'استراتژیک', 'موتورسازی', 'تک‌نفره', 'پرفروش']
  },
  {
    id: 'bg_tahmasb_legend',
    slug: 'legend-of-tahmasb-crowdfund',
    titleFa: 'افسانه تهماسب: نبرد دژ دیوان (پروژه اصیل ایرانی)',
    titleEn: 'Legend of Tahmasb: Fortress of Demons',
    bggId: 394812,
    yearPublished: 2025,
    priceToman: 1950000,
    originalPriceToman: 2500000,
    inStock: true,
    stockCount: 500,
    wpProductId: 1088,
    wpProductUrl: 'https://onito.ir/product/legend-of-tahmasb',
    minPlayers: 1,
    maxPlayers: 4,
    bestPlayerCount: '3 نفره',
    recommendedPlayerCount: '1 تا 4 نفره (کوآپراتیو)',
    minPlaytime: 45,
    maxPlaytime: 75,
    minAge: 12,
    complexityWeight: 2.45,
    boxDimensions: {
      lengthMm: 295,
      widthMm: 295,
      heightMm: 75,
      weightGrams: 1650
    },
    sleeves: [
      {
        id: 'slv_tahmasb_cards',
        name: 'اسلیو سایز استاندارد کارت‌های پهلوانی',
        widthMm: 63.5,
        heightMm: 88,
        cardCount: 140,
        pricePerPackToman: 75000,
        packQuantity: 50,
        brand: 'مایفار مات گیمینگ'
      }
    ],
    editions: [
      {
        id: 'ed_tahmasb_backer',
        name: 'نسخه کیک‌استارتر با فیگورهای دیو سپید و رستم',
        publisher: 'بازیمن',
        language: 'فارسی اصیل',
        releaseYear: 1404,
        priceModifierToman: 0,
        inStock: true
      },
      {
        id: 'ed_tahmasb_deluxe_box',
        name: 'بسته شاهانه چوبی دست‌ساز با تاس‌های سنگ مرمر',
        publisher: 'بازیمن',
        language: 'فارسی و انگلیسی',
        releaseYear: 1404,
        priceModifierToman: 850000,
        inStock: true
      }
    ],
    mechanisms: ['Cooperative Game', 'Dice Rolling', 'Variable Player Powers', 'Scenario / Mission', 'Deck Construction'],
    categories: ['Mythology', 'Adventure', 'Cooperative', 'Persian Folklore', 'Card Game'],
    descriptionFa: 'پروژه مشترک طراحان مطرح ایرانی با الهام از طومارهای کهن نقالی و شاهنامه فردوسی. بازیکنان در نقش پهلوانان نامدار با کمک یکدیگر به مبارزه با لشکریان دیوان مازندران رفته و در ۸ سناریوی روایی به هم پیوسته، سرنوشت ایران‌زمین را رقم می‌زنند.',
    shortDescriptionFa: 'بازی رومیزی همکاری‌محور ۱۰۰٪ اصیل ایرانی بر اساس نبردهای اساطیری شاهنامه با سناریوهای داستانی.',
    featuresFa: [
      'طراحی هنری اختصاصی توسط مینیاتوریست‌های برجسته',
      'سیستم روایت صوتی از طریق وب‌اپلیکیشن اختصاصی',
      'قابلیت بازی به صورت تک‌نفره یا گروهی تا ۴ نفر'
    ],
    contentsListFa: [
      'کتابچه سناریوهای حماسی ۸ فصلی',
      '۱۴۰ عدد کارت مصور حماسی',
      '۴ مجسمه پهلوانان و ۱۲ مجسمه دیوان',
      '۸ عدد تاس کریستالی تراش‌خورده'
    ],
    images: {
      cover: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800&auto=format&fit=crop&q=80',
      box3D: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80',
      gallery: [
        'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80'
      ]
    },
    vendorId: 'ven_baziman',
    isKickstarter: true,
    campaignId: 'cmp_tahmasb_legend',
    rating: 4.85,
    reviewsCount: 47,
    bggRank: 420,
    tags: ['کیک‌استارتر', 'همکاری‌محور', 'ایرانی', 'شاهنامه', 'کمپین داستانی']
  },
  {
    id: 'bg_cascadia_fa',
    slug: 'cascadia-fa-hoopa',
    titleFa: 'کاسکادیا (Cascadia): برنده اشپیل دِس یارس',
    titleEn: 'Cascadia: Persian Edition',
    bggId: 295947,
    yearPublished: 2023,
    priceToman: 1250000,
    originalPriceToman: 1450000,
    inStock: true,
    stockCount: 95,
    wpProductId: 1012,
    wpProductUrl: 'https://onito.ir/product/cascadia-fa',
    minPlayers: 1,
    maxPlayers: 4,
    bestPlayerCount: '3 نفره',
    recommendedPlayerCount: '1 تا 4 نفره',
    minPlaytime: 30,
    maxPlaytime: 45,
    minAge: 10,
    complexityWeight: 1.84,
    boxDimensions: {
      lengthMm: 240,
      widthMm: 240,
      heightMm: 70,
      weightGrams: 980
    },
    sleeves: [
      {
        id: 'slv_cascadia_scoring',
        name: 'اسلیو کارت‌های امتیازشماری حیات وحش (Tarot Size)',
        widthMm: 70,
        heightMm: 120,
        cardCount: 25,
        pricePerPackToman: 70000,
        packQuantity: 30,
        brand: 'مایفار اولترا کلیر'
      }
    ],
    editions: [
      {
        id: 'ed_cascadia_std',
        name: 'نسخه استاندارد هوپا (همراه با کیسه پارچه‌ای گلدوزی‌شده)',
        publisher: 'هوپا گیمز',
        language: 'فارسی کامل',
        releaseYear: 1402,
        priceModifierToman: 0,
        inStock: true
      }
    ],
    mechanisms: ['Tile Placement', 'Pattern Building', 'Open Drafting', 'Set Collection', 'Solo Mode'],
    categories: ['Animals', 'Environmental', 'Puzzle', 'Family Game'],
    descriptionFa: 'برنده معتبرترین جایزه بازی سال جهان (Spiel des Jahres). کاسکادیا شما را به اکوسیستم بی‌نظیر شمال غربی اقیانوس آرام می‌برد تا زیستگاه‌های طبیعی را بسازید و الگوهای هماهنگ حیات‌وحش (خرس‌ها، گوزن‌ها، شاهین‌ها و روباه‌ها) را شکل دهید.',
    shortDescriptionFa: 'بازی آرامش‌بخش و خانوادگی جایزه‌برده در زمینه چیدمان تایل‌های طبیعت و کارت‌های حیات وحش.',
    featuresFa: [
      'تایل‌های چوبی و مقوایی ۳ لایه بدون بو و بدون لبه تیز',
      'کیسه حیات وحش با بافت کتان درجه یک',
      'دارای مود خانوادگی و چلنج‌های تک‌نفره متوالی'
    ],
    contentsListFa: [
      '۸۵ عدد تایل زیستگاه سه‌ضلعی',
      '۱۰۰ عدد توکن چوبی حیات وحش',
      '۲۵ عدد کارت امتیازدهی تاروت',
      'دفترچه امتیازشماری رنگی'
    ],
    images: {
      cover: 'https://images.unsplash.com/photo-1563089145-599997674d42?w=800&auto=format&fit=crop&q=80',
      gallery: [
        'https://images.unsplash.com/photo-1563089145-599997674d42?w=800&auto=format&fit=crop&q=80'
      ]
    },
    vendorId: 'ven_hoopa',
    isKickstarter: false,
    rating: 4.9,
    reviewsCount: 160,
    bggRank: 55,
    tags: ['خانوادگی', 'طبیعت', 'تایل‌گذاری', 'برنده جایزه', 'سریع']
  }
];

export const mockCampaigns: KickstarterCampaign[] = [
  {
    id: 'cmp_blood_rage_reprint',
    slug: 'blood-rage-deluxe-reprint-campaign',
    gameId: 'bg_blood_rage_fa',
    vendorId: 'ven_mastophil',
    titleFa: 'پروژه جذب سرمایه بازتولید نسخه کلکسیونی بلاد ریج (Blood Rage Deluxe)',
    titleEn: 'Blood Rage Persian Deluxe Collector Crowdfund',
    summaryFa: 'کمپین ویژه پیش‌خرید نسخه دیلاکس بلاد ریج با مینیاتورهای ارتقا یافته، استرچ‌گل‌های بازشونده شامل اکسپنشن خدایان آزگارد، توکن‌های فلزی و تخفیف ۳۵٪ نسبت به قیمت نهایی بازار.',
    storyFa: `### راگناروک نزدیک است؛ ما با شما تاریخ را دوباره می‌نویسیم!

پس از استقبال بی‌نظیر گیمرهای ایرانی از چاپ اول و اتمام تمام موجودی ظرف کمتر از دو هفته، مستفیل گیمز با همکاری کامیونیتی بردگیم ایران، کمپین رسمی پیش‌تولید نسخه **کالکتورز ادیشن** را استارت زد.

#### چرا کیک‌استارتر؟
۱. **کنترل قیمت و حذف واسطه‌ها:** با مشارکت مستقیم شما، قیمت تمام‌شده بازی بیش از ۳۵٪ پایین‌تر از قیمت خرده‌فروشی در پاییز خواهد بود.
۲. **قفل‌گشایی استرچ‌گل‌ها:** با هر ۵۰ میلیون تومان عبور از تارگت اولیه، افزونه‌های جدید و آپگریدهای فیزیکی به رایگان به همه حامیان اهدا می‌شود.
۳. **پشتیبانی از پرداخت اقساطی ۳ مرحله‌ای:** شما می‌توانید با پرداخت فقط ۴۰٪ پیش‌پرداخت، جایگاه خود را در کمپین رزرو کرده و مابقی را در زمان چاپ و ارسال پرداخت کنید.

#### زمان‌بندی تولید و تحویل:
- **مرداد ۱۴۰۵:** پایان کمپین و ثبت سفارش قطعات مینیاتوری اختصاصی
- **شهریور ۱۴۰۵:** فرآیند چاپ جعبه‌های متالایز و لمینت کارت‌ها در چاپخانه
- **مهر ۱۴۰۵:** بسته‌بندی، بررسی کیفی (QC) و ارسال امن با تیپاکس/پست پیشتاز`,
    productionTimelineFa: [
      { month: 'تیر ۱۴۰۵', title: 'آغاز کمپین و جذب حامیان', desc: 'افتتاح سطوح حمایت و دریافت پیشنهادات کاربران', done: true },
      { month: 'مرداد ۱۴۰۵', title: 'قالب‌ریزی مینیاتورها و استرچ‌گل‌ها', desc: 'شروع تزریق پلاستیک رزینی با جزییات مو و اسلحه وایکینگ‌ها', done: true },
      { month: 'شهریور ۱۴۰۵', title: 'چاپ جعبه و صفحات بازیکنان', desc: 'کنترل خطای رنگ و روکش کتان ۳۵۰ گرمی', done: false },
      { month: 'مهر ۱۴۰۵', title: 'ارسال برای تمام حامیان Onito', desc: 'بسته‌بندی حباب‌دار و ارسال با کد رهگیری لحظه‌ای', done: false }
    ],
    goalToman: 250000000,
    raisedToman: 387500000,
    backersCount: 118,
    startDate: '2026-07-01',
    endDate: '2026-09-01',
    status: 'active',
    
    // Fixed Base Game & Quota workflow
    basePriceToman: 2850000,
    targetQuotaCount: 150,
    currentPreordersCount: 118,
    minAdvanceDepositPercentage: 40,
    productionQuotaStatus: 'collecting_preorders',
    availableAddons: [
      {
        id: 'addon_cloth_board',
        titleFa: 'صفحه بازی اضافه صحافی‌شده دوبل لوکس (Board Extension)',
        priceToman: 500000,
        descriptionFa: 'صفحه بازی بزرگتر با روکش کتان ضخیم ۳ میلی‌متری و لبه‌های دوخته‌شده ضد سایش.',
        category: 'deluxe'
      },
      {
        id: 'addon_gods_miniatures',
        titleFa: 'پک مینیاتورهای اختصاصی خدایان آزگارد (Gods of Asgard)',
        priceToman: 650000,
        descriptionFa: 'شامل ۳ فیگور رزینی با جزییات بالا (ثور، اودین و لوکی) به همراه کارت‌های قوانین اختصاصی.',
        category: 'component'
      },
      {
        id: 'addon_metal_coins',
        titleFa: 'مجموعه سکه‌ها و توکن‌های فلزی سنگین + کیسه مخمل',
        priceToman: 320000,
        descriptionFa: 'جایگزین توکن‌های مقوایی با سکه‌های آلیاژ برنج سنگین و طرح برجسته وایکینگی.',
        category: 'component'
      },
      {
        id: 'addon_dice_tower',
        titleFa: 'برج تاس چوبی دست‌ساز و سینی تاس مغناطیسی راگناروک',
        priceToman: 240000,
        descriptionFa: 'برج پرتاب تاس تاشو با چوب راش و پوشش مخمل داخلی ضد صدا.',
        category: 'deluxe'
      },
      {
        id: 'addon_artbook',
        titleFa: 'کتابچه طومار مصور و آرت‌بوک صحافی سخت راگناروک',
        priceToman: 190000,
        descriptionFa: 'کتابچه ۶۰ صفحه‌ای گلاسه با طراحی‌های مفهومی کاراکترها و داستان اساطیری نورس.',
        category: 'art'
      }
    ],
    tiers: [
      {
        id: 'tier_warrior',
        titleFa: 'سطح ۱: حامی جنگجو (نسخه استاندارد)',
        titleEn: 'Warrior Pledge',
        priceToman: 2950000,
        originalPriceToman: 3850000,
        descriptionFa: 'شامل نسخه کامل بازی پایه بلاد ریج فارسی + دسترسی به تمام استرچ‌گل‌های دیجیتال و عمومی قفل‌گشایی شده.',
        includes: [
          'بازی اصلی بلاد ریج جعبه فارسی',
          'تمام ۴۹ عدد فیگور مینیاتوری استاندارد',
          'دسترسی به تمام استرچ‌گل‌های باز شده',
          'نام حامی در صفحه تقدیر دفترچه قوانین'
        ],
        estimatedDelivery: 'مهر ۱۴۰۵',
        backersCount: 52,
        isFeatured: false,
        includesSleeves: false
      },
      {
        id: 'tier_jarl_deluxe',
        titleFa: 'سطح ۲: یارل افتخار (نسخه دیلاکس + تمام افزونه‌ها)',
        titleEn: 'Jarl Deluxe All-In',
        priceToman: 3950000,
        originalPriceToman: 5400000,
        descriptionFa: 'محبوب‌ترین سطح حمایت! شامل بازی پایه دیلاکس + مینیاتورهای رنگ‌پذیری شده + افزونه خدایان آزگارد + پک کامل اسلیو محافظ کارت رایگان.',
        includes: [
          'نسخه دیلاکس بلاد ریج با جعبه فویل‌کوب متالایز',
          'افزونه خدایان آزگارد (Gods of Asgard)',
          'پک کامل ۱۲۶ عددی اسلیوهای محافظ کارت مایفار اولترا مات',
          'مجموعه توکن‌های فلزی خشم و قلمرو',
          'صفحه نئوپرن (مات) زیرانداز بازی با طرح اختصاصی راگناروک'
        ],
        estimatedDelivery: 'مهر ۱۴۰۵',
        backersCount: 54,
        isFeatured: true,
        includesSleeves: true,
        bonusItems: ['پک اسلیو پریمیوم ۱۰۰٪ رایگان', 'توکن‌های فلزی سفارشی']
      },
      {
        id: 'tier_odin_collector',
        titleFa: 'سطح ۳: ادین اعلا (نسخه کلکسیونی ویژه لیمیتد)',
        titleEn: 'Odin All-Father Supreme',
        priceToman: 5800000,
        originalPriceToman: 7500000,
        descriptionFa: 'تنها ۲۰ نسخه تولید می‌شود! جعبه چوبی دست‌ساز با حکاکی لیزری + رنگ‌آمیزی حرفه‌ای تمامی مینیاتورها توسط هنرمندان استودیو.',
        includes: [
          'جعبه فاخر چوب گردو با قفل برنجی سنتی',
          'رنگ‌آمیزی دستی و حرفه‌ای تمام ۴۹ مینیاتور',
          'تمام افزونه‌های ۵ نفره و هیولاهای کهن',
          'پک اسلیوهای طلایی ویژه',
          'گواهی اصالت با امضای مدیرعامل و شماره سریال اختصاصی'
        ],
        estimatedDelivery: 'آبان ۱۴۰۵',
        backersCount: 12,
        limitCount: 20,
        isFeatured: false,
        includesSleeves: true
      }
    ],
    stretchGoals: [
      {
        id: 'sg_1',
        amountToman: 150000000,
        titleFa: 'افزونه کارت‌های خشم تاریک (Dark Rage Cards)',
        descriptionFa: 'افزودن ۱۲ کارت قدرت ماورایی جدید به دسته کارت‌های دوران دوم و سوم برای همه حامیان.',
        isUnlocked: true,
        unlockDate: '۱۵ تیر ۱۴۰۵',
        icon: 'Sparkles'
      },
      {
        id: 'sg_2',
        amountToman: 250000000,
        titleFa: 'ارتقای ضخامت صفحات بازیکنان به ۳ میلی‌متر لمینت دوبل',
        descriptionFa: 'تغییر جنس مقوای ماتریس قبایل به ضخامت نشکن و ضد سایش.',
        isUnlocked: true,
        unlockDate: '۲۸ تیر ۱۴۰۵',
        icon: 'ShieldCheck'
      },
      {
        id: 'sg_3',
        amountToman: 350000000,
        titleFa: 'افزونه خدایان آزگارد (مینیاتور لوکی، ثور و اودین)',
        descriptionFa: 'افزودن مینیاتورهای خدایان با قابلیت تغییر قوانین هر منطقه برای حامیان سطح ۲ و ۳.',
        isUnlocked: true,
        unlockDate: '۱۰ مرداد ۱۴۰۵',
        icon: 'Trophy'
      },
      {
        id: 'sg_4',
        amountToman: 450000000,
        titleFa: 'مهره چوبی مار بزرگ جهان (یورمونگاند)',
        descriptionFa: 'مجسمه اختصاصی ۳۰ سانتی‌متری مار افسانه‌ای دور ایگدراسیل به عنوان توکن نوبت‌شمار اول.',
        isUnlocked: false,
        icon: 'Crown'
      }
    ],
    updates: [
      {
        id: 'upd_3',
        titleFa: '🎉 استرچ گل ۳۵۰ میلیونی باز شد! مینیاتورهای خدایان اضافه شدند',
        contentFa: 'با حمایت فوق‌العاده شما حامیان عزیز، هدف ۳۵۰ میلیون تومان فتح شد. هم‌اکنون مینیاتورهای رزینی ثور، اودین و لوکی به همراه کارت‌های اختصاصی قوانین آنها به صورت رایگان به تمام بسته‌های حامیان یارل و ادین اضافه شد!',
        date: '۱۰ مرداد ۱۴۰۵',
        authorName: 'تیم مستفیل گیمز',
        isBackersOnly: false,
        likesCount: 64,
        commentsCount: 19
      },
      {
        id: 'upd_2',
        titleFa: 'گزارش کنترل کیفیت مینیاتورها و نمونه قالب‌گیری رزین',
        contentFa: 'امروز اولین نمونه‌های خروجی خط تولید رزینی به دستمان رسید. جزییات سلاح‌های غول آتشین (Surtr) و تبرهای وایکینگ‌ها به مراتب دقیق‌تر از نسخه جهانی شده است. تصاویر با کیفیت در تب گالری بارگذاری شدند.',
        date: '۲۵ تیر ۱۴۰۵',
        authorName: 'مسئول فنی تولید',
        isBackersOnly: false,
        likesCount: 48,
        commentsCount: 11
      }
    ],
    faqs: [
      {
        id: 'faq_1',
        questionFa: 'پرداخت اقساطی برای این کمپین به چه صورت است؟',
        answerFa: 'شما می‌توانید هنگام تسویه حساب گزینه پرداخت اقساطی Onito را انتخاب کنید: ۴۰٪ پیش‌پرداخت امروز، ۳۰٪ در اواسط شهریور (زمان پایان چاپ) و ۳۰٪ باقیمانده در زمان آماده‌سازی ارسال در مهر ماه.'
      },
      {
        id: 'faq_2',
        questionFa: 'آیا برای پرداخت مستقیم کارت به کارت، رسید نیاز به بررسی دارد؟',
        answerFa: 'بله، پس از واریز به شماره کارت رسمی ناشر (مستفیل گیمز) در صفحه پرداخت، عکس یا شماره پیگیری فیش را بارگذاری می‌کنید. تیم مالی ظرف حداکثر ۲ ساعت وضعیت را تایید و پیامک تایید سفارش برای شما ارسال می‌شود.'
      },
      {
        id: 'faq_3',
        questionFa: 'آیا امکان تغییر آدرس قبل از ارسال وجود دارد؟',
        answerFa: 'بله! تا یک هفته قبل از آغاز ارسال نهایی (اوایل مهر)، می‌توانید از طریق پنل کاربری خود در Onito آدرس و اطلاعات پستی را ویرایش فرمایید.'
      }
    ],
    risksFa: 'تمام قالب‌ها و فایل‌های گرافیکی نسخه فارسی آماده بوده و مجوزهای رسمی اخذ گردیده است. ریسک احتمالی صرفاً تاخیرهای احتمالی واردات مواد اولیه مقوای کره‌ای به میزان حداکثر ۲ الی ۳ هفته کاری خواهد بود.',
    installmentSupported: true,
    installmentPlans: [
      {
        id: 'plan_3stage_kickstarter',
        title: 'اقساط ۳ مرحله‌ای',
        installmentCount: 3,
        interestRatePercent: 0,
        descriptionFa: 'پرداخت در ۳ قسط',
        stages: [
          { stageNumber: 1, stageName: 'قسط اول (۴۰٪)', percentage: 40, dueDateDescription: 'هنگام ثبت سفارش امروز', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم (۳۰٪)', percentage: 30, dueDateDescription: '۱۵ شهریور ۱۴۰۵' },
          { stageNumber: 3, stageName: 'قسط سوم (۳۰٪)', percentage: 30, dueDateDescription: '۱۵ مهر ۱۴۰۵' }
        ]
      },
      {
        id: 'plan_snappay_4month',
        title: 'اقساط ۴ مرحله‌ای',
        installmentCount: 4,
        interestRatePercent: 0,
        descriptionFa: 'پرداخت در ۴ قسط مساوی',
        stages: [
          { stageNumber: 1, stageName: 'قسط اول (۲۵٪)', percentage: 25, dueDateDescription: 'امروز', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم (۲۵٪)', percentage: 25, dueDateDescription: '۳۰ روز بعد' },
          { stageNumber: 3, stageName: 'قسط سوم (۲۵٪)', percentage: 25, dueDateDescription: '۶۰ روز بعد' },
          { stageNumber: 4, stageName: 'قسط چهارم (۲۵٪)', percentage: 25, dueDateDescription: '۹۰ روز بعد' }
        ]
      }
    ],
    heroBanner: 'https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=1600&auto=format&fit=crop&q=80',
    prototypeImages: [
      'https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1606167668584-78701c57f13d?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1511512578047-dfb367046420?w=800&auto=format&fit=crop&q=80'
    ]
  },
  {
    id: 'cmp_tahmasb_legend',
    slug: 'legend-of-tahmasb-campaign',
    gameId: 'bg_tahmasb_legend',
    vendorId: 'ven_baziman',
    titleFa: 'کمپین جذب سرمایه جمعی تولید بازی افسانه تهماسب (Baziman)',
    titleEn: 'Legend of Tahmasb Board Game Crowdfund',
    summaryFa: 'حمایت از اولین بردگیم کوآپراتیو شاهنامه‌ای ایران با قطعات مینیاتوری قهرمانان، مجسمه دیو سپید، صفحات مقوای ۳ میل و سناریوهای صوتی اختصاصی.',
    storyFa: `### بازگشت به دنیای اساطیری ایران؛ پهلوانان در برابر تاریکی!

بازی رومیزی **افسانه تهماسب** حاصل ۳ سال تحقیق تیم بازیمن بر روی ادبیات حماسی و تلفیق آن با مدرن‌ترین مکانیزم‌های روز بازی‌های رومیزی دنیا است.

با حمایت از این پروژه، شما نه تنها در انتشار یک اثر فاخر ملی سهیم می‌شوید، بلکه نسخه مخصوص حامیان (Backer Edition) را با قطعات ارتقا یافته چوبی و مینیاتوری دریافت خواهید کرد.`,
    productionTimelineFa: [
      { month: 'تیر ۱۴۰۵', title: 'شروع کمپین کیک‌استارتر', desc: 'معرفی سناریوها و تست گیم‌پلی با حامیان', done: true },
      { month: 'مرداد ۱۴۰۵', title: 'قالب‌سازی مجسمه‌های مینیاتوری', desc: 'ساخت قالب فولادی فیگورهای رستم و دیوان', done: false },
      { month: 'شهریور ۱۴۰۵', title: 'چاپ و صحافی کتابچه طومارها', desc: 'چاپ ۸۰ صفحه‌ای گلاسه با خط نستعلیق', done: false },
      { month: 'آبان ۱۴۰۵', title: 'تحویل درب منزل برای حامیان', desc: 'ارسال با بسته‌بندی ویژه چوبی برای حامیان طلایی', done: false }
    ],
    goalToman: 180000000,
    raisedToman: 215400000,
    backersCount: 92,
    startDate: '2026-07-10',
    endDate: '2026-09-15',
    status: 'active',
    
    // Fixed Base Game & Quota workflow
    basePriceToman: 1750000,
    targetQuotaCount: 100,
    currentPreordersCount: 92,
    minAdvanceDepositPercentage: 40,
    productionQuotaStatus: 'collecting_preorders',
    availableAddons: [
      {
        id: 'addon_div_mini',
        titleFa: 'مجسمه مینیاتور رزینی غول‌پیکر دیو سپید (ارتفاع ۱۵ سانت)',
        priceToman: 450000,
        descriptionFa: 'فیگور رزینی دست‌ساز دیو سپید با جزییات اساطیری بالا برای جذابیت مضاعف گیم‌پلی.',
        category: 'component'
      },
      {
        id: 'addon_audio_box',
        titleFa: 'اسپیکر و کیت سناریوهای صوتی استودیویی',
        priceToman: 280000,
        descriptionFa: 'شامل حافظه اختصاصی تمام ۸ فصل روایی با صدای گویندگان نام‌آشنا و افکت‌های صوتی جنگی.',
        category: 'deluxe'
      },
      {
        id: 'addon_wood_box',
        titleFa: 'جعبه چوبی سنتی دست‌ساز با طرح برجسته سیمرغ',
        priceToman: 390000,
        descriptionFa: 'جعبه لوکس چوب راش منبت‌کاری شده جایگزین جعبه مقوایی پایه.',
        category: 'deluxe'
      },
      {
        id: 'addon_sleeves_tahmasb',
        titleFa: 'پک اسلیوهای شفاف محافظ کارت مایفار (۱۴۰ عددی)',
        priceToman: 95000,
        descriptionFa: 'اسلیوهای استاندارد ضخیم برای محافظت دائمی از تمام کارت‌های سناریو و پهلوانان.',
        category: 'sleeves'
      }
    ],
    tiers: [
      {
        id: 'tier_tahmasb_pahlavan',
        titleFa: 'سطح پهلوان (بازی کامل + استرچ‌گل‌ها)',
        titleEn: 'Hero Pledge',
        priceToman: 1750000,
        originalPriceToman: 2200000,
        descriptionFa: 'شامل جعبه بازی اصلی + تمام مینیاتورهای پایه + اپلیکیشن راوی صوتی سناریوها.',
        includes: [
          'بازی کامل افسانه تهماسب',
          'کتابچه ۸ سناریوی روایی حماسی',
          'دسترسی VIP به راوی صوتی بازی',
          'کارت یادبود با نام حامی'
        ],
        estimatedDelivery: 'آبان ۱۴۰۵',
        backersCount: 68,
        isFeatured: true
      },
      {
        id: 'tier_tahmasb_king',
        titleFa: 'سطح پادشاهی (پک لوکس + جعبه چوبین)',
        titleEn: 'Royal Wooden Pledge',
        priceToman: 2700000,
        originalPriceToman: 3400000,
        descriptionFa: 'جعبه چوبی نفیس سنتی + تاس‌های سنگی + پک کامل اسلیوهای محافظ کارت.',
        includes: [
          'جعبه چوبی دست‌ساز با نشان سیمرغ',
          'تاس‌های سنگ مرمر دست‌تراش',
          'پک اسلیوهای باکیفیت برای تمامی ۱۴۰ کارت',
          'مجسمه بزرگ اختصاصی دیو سپید (ارتفاع ۱۵ سانت)'
        ],
        estimatedDelivery: 'آبان ۱۴۰۵',
        backersCount: 24,
        limitCount: 30,
        isFeatured: false,
        includesSleeves: true
      }
    ],
    stretchGoals: [
      {
        id: 'sg_t1',
        amountToman: 100000000,
        titleFa: 'صداگذاری استودیویی راوی سناریوها توسط گویندگان حرفه‌ای',
        descriptionFa: 'ضبط رسمی موسیقی فولکلور ارکسترال و روایت صوتی برای هر ۸ فصل.',
        isUnlocked: true,
        unlockDate: '۲۰ تیر ۱۴۰۵',
        icon: 'Music'
      },
      {
        id: 'sg_t2',
        amountToman: 200000000,
        titleFa: 'افزودن فصل نهم سناریو: راز دژ زال و سیمرغ',
        descriptionFa: 'یک سناریوی داستانی کاملاً جدید و هیجان‌انگیز همراه با کارت‌های پهلوان زال.',
        isUnlocked: true,
        unlockDate: '۲ مرداد ۱۴۰۵',
        icon: 'Sparkles'
      },
      {
        id: 'sg_t3',
        amountToman: 280000000,
        titleFa: 'مجسمه‌های برنزی توکن‌های نوبت و توان پهلوانی',
        descriptionFa: 'جایگزینی توکن‌های مقوایی با قطعات برنزی ریخته‌گری شده.',
        isUnlocked: false,
        icon: 'ShieldCheck'
      }
    ],
    updates: [
      {
        id: 'upd_t1',
        titleFa: 'استرچ گل ۲۰۰ میلیون تومان فتح شد! فصل راز دژ زال به بازی اضافه شد',
        contentFa: 'با همراهی حماسی شما، سناریوی نهم به طور کامل نگارش شد و در کتابچه نهایی همراه با آرت‌ورک جدید چاپ خواهد شد.',
        date: '۲ مرداد ۱۴۰۵',
        authorName: 'تیم طراحی بازیمن',
        isBackersOnly: false,
        likesCount: 51,
        commentsCount: 14
      }
    ],
    faqs: [
      {
        id: 'faq_t1',
        questionFa: 'آیا برای این بازی نیاز به اینترنت برای شنیدن راوی صوتی هست؟',
        answerFa: 'خیر، هم اپلیکیشن آفلاین رایگان ارائه می‌شود و هم سناریوها به صورت مکتوب و کامل در کتابچه مصور بازی موجود است.'
      }
    ],
    risksFa: 'تست‌های فنی بازی انجام شده و پروسه مجسمه‌سازی با دستگاه‌های SLA دقیق در مشهد کلید خورده است.',
    installmentSupported: true,
    installmentPlans: [
      {
        id: 'plan_tahmasb_3stage',
        title: 'اقساط ۳ مرحله‌ای',
        installmentCount: 3,
        interestRatePercent: 0,
        descriptionFa: 'پرداخت در ۳ قسط',
        stages: [
          { stageNumber: 1, stageName: 'قسط اول (۴۰٪)', percentage: 40, dueDateDescription: 'امروز هنگام ثبت سفارش', isCurrentStage: true },
          { stageNumber: 2, stageName: 'قسط دوم (۳۰٪)', percentage: 30, dueDateDescription: '۱ شهریور ۱۴۰۵' },
          { stageNumber: 3, stageName: 'قسط سوم (۳۰٪)', percentage: 30, dueDateDescription: '۱ آبان ۱۴۰۵' }
        ]
      }
    ],
    heroBanner: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=1600&auto=format&fit=crop&q=80',
    prototypeImages: [
      'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80'
    ]
  }
];

export const mockUser: User = {
  id: 'usr_arman_boardgamer',
  phone: '09123456789',
  displayName: 'آرمان نژادفلاح',
  username: 'arman_bg',
  role: 'admin',
  wordpressUserId: 4182,
  telegramUsername: 'arman_boardgame',
  createdAt: '1402/08/14',
  wallet: {
    balanceToman: 1850000,
    blockedBalanceToman: 541500,
    cashbackEarnedToman: 240000,
    totalSpentToman: 7800000,
    transactions: [
      {
        id: 'tx_101',
        type: 'deposit',
        amountToman: 2000000,
        titleFa: 'شارژ آنلاین کیف پول',
        descriptionFa: 'افزایش موجودی از طریق درگاه پرداخت بانکی سامان',
        dateFa: '۲۵ مرداد ۱۴۰۵',
        date: '2026-08-15T14:30:00Z',
        trackingCode: 'BNK-77491024',
        status: 'success'
      },
      {
        id: 'tx_102',
        type: 'installment_pay',
        amountToman: 722000,
        titleFa: 'پرداخت قسط اول پیش‌خرید',
        descriptionFa: 'قسط اول کمپین افسانه تهماسب (سفارش #ON-97304)',
        dateFa: '۱۰ مرداد ۱۴۰۵',
        date: '2026-08-10T11:20:00Z',
        trackingCode: 'WAL-992140',
        status: 'success',
        relatedOrderId: 'ord_10088'
      },
      {
        id: 'tx_103',
        type: 'cashback',
        amountToman: 120000,
        titleFa: 'پاداش نقدی کش‌بک خرید',
        descriptionFa: '۵٪ بازگشت وجه بابت پیش‌خرید نسخه دیلاکس',
        dateFa: '۱۰ مرداد ۱۴۰۵',
        date: '2026-08-10T11:25:00Z',
        trackingCode: 'CBK-40019',
        status: 'success'
      },
      {
        id: 'tx_104',
        type: 'deposit',
        amountToman: 500000,
        titleFa: 'واریز هدیه ثبت‌نام و عضویت باشگاه',
        descriptionFa: 'اعتبار هدیه ویژه حامیان کمپین‌های کیک‌استارتر',
        dateFa: '۱ مرداد ۱۴۰۵',
        date: '2026-08-01T09:00:00Z',
        trackingCode: 'GFT-10029',
        status: 'success'
      }
    ]
  },
  addresses: [
    {
      id: 'addr_1',
      title: 'منزل (تهران - پاسداران)',
      province: 'تهران',
      city: 'تهران',
      fullAddress: 'تهران، پاسداران، خیابان گلستان پنجم، پلاک ۲۴، زنگ ۳',
      postalCode: '1668745321',
      receiverName: 'آرمان نژادفلاح',
      receiverPhone: '09123456789'
    },
    {
      id: 'addr_2',
      title: 'دفتر کار (ولیعصر)',
      province: 'تهران',
      city: 'تهران',
      fullAddress: 'تهران، خیابان ولیعصر، بالاتر از پارک ساعی، برج سرو، طبقه ۵، واحد ۵۰۲',
      postalCode: '1511987654',
      receiverName: 'آرمان نژادفلاح (استودیو)',
      receiverPhone: '09123456789'
    }
  ]
};

export const mockInitialOrders: Order[] = [
  {
    id: 'ord_10091',
    orderNumber: 'ON-98421',
    userId: 'usr_arman_boardgamer',
    user: {
      name: 'آرمان نژادفلاح',
      phone: '09123456789',
      address: mockUser.addresses[0]
    },
    items: [
      {
        id: 'item_1',
        gameId: 'bg_blood_rage_fa',
        gameTitleFa: 'بلاد ریج: نسخه دیلاکس فارسی (Blood Rage)',
        gameTitleEn: 'Blood Rage: Deluxe Persian Edition',
        coverImage: 'https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=400&auto=format&fit=crop&q=80',
        vendorId: 'ven_mastophil',
        vendorName: 'مستفیل گیمز (Mastophil)',
        isKickstarter: true,
        campaignId: 'cmp_blood_rage_reprint',
        tierId: 'tier_jarl_deluxe',
        tierTitle: 'سطح ۲: یارل افتخار (نسخه دیلاکس + تمام افزونه‌ها)',
        quantity: 1,
        unitPriceToman: 3950000,
        selectedSleeves: [
          {
            sleeveId: 'slv_std_usa',
            name: 'اسلیو استاندارد امریکن (Standard USA)',
            packCount: 2,
            pricePerPackToman: 85000,
            sizeDescription: '۵۶ × ۸۷ میلی‌متر'
          }
        ]
      }
    ],
    totalItemsPriceToman: 3950000,
    sleevesTotalPriceToman: 170000,
    discountAmountToman: 200000,
    couponCode: 'KICKSTARTER_VIP',
    shippingFeeToman: 65000,
    finalPayableToman: 3985000,
    paymentMethod: 'card_to_card',
    paymentStatus: 'receipt_uploaded',
    orderStatus: 'in_review',
    cardToCardDetails: {
      vendorId: 'ven_mastophil',
      vendorName: 'مستفیل گیمز (Mastophil)',
      bankName: 'بانک ملت',
      cardNumber: '۶۱۰۴-۳۳۷۸-۹۸۲۰-۴۱۱۲',
      shebaNumber: 'IR720120000000003456789123',
      accountHolder: 'شرکت مستفیل اندیشه نو (مهندس رحمانی)',
      receiptImageUrl: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80',
      trackingNumber: 'TRK-99482103',
      senderCardLast4: '4112',
      depositTime: '14:25',
      depositDate: '1405/05/18'
    },
    createdAt: '2026-08-18T09:55:00Z',
    createdAtFa: '۱۸ مرداد ۱۴۰۵ - ساعت ۱۴:۲۵',
    notes: 'لطفا در صورت امکان بسته با فوم ضخیم محافظت شود.'
  },
  {
    id: 'ord_10088',
    orderNumber: 'ON-97304',
    userId: 'usr_arman_boardgamer',
    user: {
      name: 'آرمان نژادفلاح',
      phone: '09123456789',
      address: mockUser.addresses[0]
    },
    items: [
      {
        id: 'item_2',
        gameId: 'bg_tahmasb_legend',
        gameTitleFa: 'افسانه تهماسب: نبرد دژ دیوان',
        gameTitleEn: 'Legend of Tahmasb',
        coverImage: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400&auto=format&fit=crop&q=80',
        vendorId: 'ven_baziman',
        vendorName: 'بازیمن (Baziman)',
        isKickstarter: true,
        campaignId: 'cmp_tahmasb_legend',
        tierId: 'tier_tahmasb_pahlavan',
        tierTitle: 'سطح پهلوان (بازی کامل + استرچ‌گل‌ها)',
        quantity: 1,
        unitPriceToman: 1750000,
        selectedSleeves: []
      }
    ],
    totalItemsPriceToman: 1750000,
    sleevesTotalPriceToman: 0,
    discountAmountToman: 0,
    shippingFeeToman: 55000,
    finalPayableToman: 1805000,
    paymentMethod: 'installments',
    paymentStatus: 'installments_active',
    orderStatus: 'production',
    selectedInstallmentPlanId: 'plan_tahmasb_3stage',
    installmentSchedule: [
      {
        installmentNumber: 1,
        title: 'پیش‌پرداخت اولیه (۴۰٪)',
        amountToman: 722000,
        status: 'paid',
        dueDate: '2026-08-10',
        dueDateFa: '۱۰ مرداد ۱۴۰۵',
        paidDate: '۱۰ مرداد ۱۴۰۵',
        trackingCode: 'SNAPPAY-882194'
      },
      {
        installmentNumber: 2,
        title: 'قسط دوم: شروع قالب‌گیری (۳۰٪)',
        amountToman: 541500,
        status: 'pending',
        dueDate: '2026-09-01',
        dueDateFa: '۱ شهریور ۱۴۰۵'
      },
      {
        installmentNumber: 3,
        title: 'قسط سوم: آماده‌سازی ارسال (۳۰٪)',
        amountToman: 541500,
        status: 'pending',
        dueDate: '2026-10-01',
        dueDateFa: '۱ آبان ۱۴۰۵'
      }
    ],
    createdAt: '2026-08-10T11:20:00Z',
    createdAtFa: '۱۰ مرداد ۱۴۰۵ - ساعت ۱۱:۲۰',
    wpOrderId: 9021
  }
];
