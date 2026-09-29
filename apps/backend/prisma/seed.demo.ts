/**
 * Demo seed — realistic sample data for the admin panel / dashboard.
 *
 * Run AFTER the base seed (prisma/seed.ts) which creates roles, permissions
 * and the super admin. This script is idempotent: it wipes only the demo
 * scope and recreates it, so it is safe to run repeatedly.
 *
 *   npm run db:seed:demo
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/auth/crypto.util";

const prisma = new PrismaClient();

/** BigInt helper — Prisma BigInt columns need bigint values. */
const T = (n: number) => BigInt(n);

/** Demo users identified by phone so re-runs can clean up after themselves. */
const DEMO_PHONES = [
  "09121111111",
  "09122222222",
  "09123333333",
  "09124444444",
  "09125555555",
  "09130000000", // publisher demo account
];

const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000);

async function wipeDemoScope() {
  // User-scoped rows first (users are identified by phone).
  const demoUsers = await prisma.user.findMany({
    where: { phone: { in: DEMO_PHONES } },
    select: { id: true },
  });
  const ids = demoUsers.map((u) => u.id);

  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
  await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } });
  await prisma.approvalRequest.deleteMany({ where: { requesterId: { in: ids } } });
  await prisma.otp.deleteMany({ where: { phone: { in: DEMO_PHONES } } });

  // Commerce (orders reference customers/users — delete before them).
  await prisma.settlementItem.deleteMany();
  await prisma.settlement.deleteMany();
  await prisma.paymentInstallment.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.orderEvent.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.walletTransaction.deleteMany();
  await prisma.wallet.deleteMany();

  // Campaigns (tiers/stretch goals/updates/faqs cascade).
  await prisma.campaign.deleteMany();

  // Catalog (inventory + relations cascade from product).
  // Reviews and their comment threads hang off products AND users, so they go
  // first: a review written by the admin account would otherwise survive its
  // product's deletion (its author is not a demo user).
  await prisma.reviewComment.deleteMany({
    where: { review: { OR: [{ user: { phone: { in: DEMO_PHONES } } }, { user: { phone: "09120000000" } }] } },
  });
  await prisma.productReview.deleteMany({
    where: { OR: [{ user: { phone: { in: DEMO_PHONES } } }, { user: { phone: "09120000000" } }] },
  });
  await prisma.product.deleteMany();
  await prisma.publisherMember.deleteMany();
  await prisma.publisher.deleteMany();
  await prisma.category.deleteMany();
  await prisma.tag.deleteMany();

  // CRM.
  await prisma.customer.deleteMany();
  await prisma.customerTag.deleteMany();

  // Plans / coupons / shipping.
  await prisma.paymentPlan.deleteMany();
  await prisma.coupon.deleteMany();
  await prisma.shippingMethod.deleteMany();

  // Demo users (customers cascade from users, already empty).
  await prisma.user.deleteMany({ where: { phone: { in: DEMO_PHONES } } });
}

async function main() {
  await wipeDemoScope();

  // ── Publishers ────────────────────────────────────────────────────────
  const p1 = await prisma.publisher.create({
    data: {
      slug: "board-game-hub",
      nameFa: "بوردگیم هاب",
      nameEn: "Board Game Hub",
      descriptionFa:
        "واردکننده و ناشر بازی‌های رومیزی کلاسیک — نماینده رسمی برندهای بین‌المللی در ایران.",
      website: "https://boardgamehub.ir",
      city: "تهران",
      foundedYear: 2015,
      isVerified: true,
      status: "active",
      sharePercent: 30,
      bankCardNumber: "6104331000000001",
      bankAccountHolder: "مهدی نوری",
      contactPerson: "مهدی نوری",
      contactEmail: "info@boardgamehub.ir",
      contactPhone: "09121112233",
    },
  });
  const p2 = await prisma.publisher.create({
    data: {
      slug: "iran-games",
      nameFa: "ایران گیمز",
      nameEn: "Iran Games",
      descriptionFa:
        "تولیدکننده بازی‌های رومیزی ایرانی با طراحی بومی و محتوای فارسی.",
      website: "https://irangames.ir",
      city: "اصفهان",
      foundedYear: 2018,
      isVerified: true,
      status: "active",
      sharePercent: 25,
      bankCardNumber: "6037991000000002",
      bankAccountHolder: "نگار صادقی",
      contactPerson: "نگار صادقی",
      contactEmail: "hello@irangames.ir",
      contactPhone: "09132224455",
    },
  });
  const p3 = await prisma.publisher.create({
    data: {
      slug: "spiel",
      nameFa: "اسپیل",
      nameEn: "Spiel",
      descriptionFa:
        "استودیو مستقل طراحی بازی — تمرکز بر بازی‌های کارتی و روایی.",
      city: "شیراز",
      foundedYear: 2020,
      isVerified: false,
      status: "active",
      sharePercent: 20,
      bankCardNumber: "6219861000000003",
      bankAccountHolder: "کاوه رستمی",
      contactPerson: "کاوه رستمی",
      contactEmail: "studio@spiel.games",
      contactPhone: "09173335566",
    },
  });

  // ── Categories & tags ─────────────────────────────────────────────────
  const catBoard = await prisma.category.create({
    data: { slug: "board-game", nameFa: "بازی رومیزی", sortOrder: 1 },
  });
  const catCard = await prisma.category.create({
    data: { slug: "card-game", nameFa: "بازی کارتی", sortOrder: 2 },
  });
  const catStrategy = await prisma.category.create({
    data: { slug: "strategy", nameFa: "بازی استراتژیک", sortOrder: 3 },
  });
  const catPuzzle = await prisma.category.create({
    data: { slug: "puzzle", nameFa: "پازل", sortOrder: 4 },
  });

  const tagBest = await prisma.tag.create({ data: { slug: "best-seller", nameFa: "پرفروش" } });
  const tagNew = await prisma.tag.create({ data: { slug: "new", nameFa: "جدید" } });
  const tagFamily = await prisma.tag.create({ data: { slug: "family", nameFa: "خانوادگی" } });

  // ── Products ──────────────────────────────────────────────────────────
  // [slug, titleFa, titleEn, publisher, type, status, price, originalPrice,
  //  minP, maxP, age, playtimeMin, playtimeMax, weight, stock, minStock, designer]
  const productSpecs: Array<{
    slug: string;
    titleFa: string;
    titleEn: string;
    publisherId: string;
    productType: string;
    status: string;
    price: number;
    originalPrice?: number;
    minPlayers?: number;
    maxPlayers?: number;
    minAge?: number;
    playtime: [number, number];
    weight?: number;
    stock?: number;
    minStock?: number;
    designer?: string;
    rating?: number;
    reviews?: number;
    categories: string[];
    tags?: string[];
  }> = [
    {
      slug: "kingdomino", titleFa: "قلمروها", titleEn: "Kingdomino", publisherId: p1.id,
      productType: "regular", status: "active", price: 590000, originalPrice: 750000,
      minPlayers: 2, maxPlayers: 4, minAge: 8, playtime: [15, 15], weight: 1.2,
      stock: 25, minStock: 5, designer: "Bruno Cathala", rating: 4.6, reviews: 412,
      categories: [catBoard.id, catStrategy.id], tags: [tagFamily.id, tagBest.id],
    },
    {
      slug: "catan", titleFa: "کاتان", titleEn: "Catan", publisherId: p1.id,
      productType: "regular", status: "active", price: 1850000, originalPrice: 2100000,
      minPlayers: 3, maxPlayers: 4, minAge: 10, playtime: [60, 120], weight: 2.4,
      stock: 8, minStock: 5, designer: "Klaus Teuber", rating: 4.8, reviews: 1205,
      categories: [catBoard.id, catStrategy.id], tags: [tagBest.id],
    },
    {
      slug: "carcassonne", titleFa: "کارکاسون", titleEn: "Carcassonne", publisherId: p1.id,
      productType: "regular", status: "active", price: 990000,
      minPlayers: 2, maxPlayers: 5, minAge: 7, playtime: [35, 45], weight: 1.8,
      stock: 3, minStock: 5, designer: "Klaus-Jürgen Wrede", rating: 4.7, reviews: 890,
      categories: [catBoard.id], tags: [tagFamily.id],
    },
    {
      slug: "rummikub", titleFa: "رمیکوب", titleEn: "Rummikub", publisherId: p2.id,
      productType: "regular", status: "active", price: 790000,
      minPlayers: 2, maxPlayers: 4, minAge: 8, playtime: [60, 90], weight: 1.5,
      stock: 0, minStock: 4, designer: "Ephraim Hertzano", rating: 4.5, reviews: 301,
      categories: [catBoard.id, catPuzzle.id],
    },
    {
      slug: "dixit", titleFa: "دیکسیت", titleEn: "Dixit", publisherId: p2.id,
      productType: "regular", status: "active", price: 890000,
      minPlayers: 3, maxPlayers: 6, minAge: 8, playtime: [30, 30], weight: 1.1,
      stock: 15, minStock: 5, designer: "Jean-Louis Roubira", rating: 4.6, reviews: 620,
      categories: [catCard.id, catBoard.id], tags: [tagFamily.id],
    },
    {
      slug: "persian-premier", titleFa: "پرشین پرایمر", titleEn: "Persian Premier", publisherId: p2.id,
      productType: "kickstarter", status: "active", price: 1500000,
      minPlayers: 2, maxPlayers: 4, minAge: 12, playtime: [45, 75], weight: 2.0,
      stock: 40, minStock: 10, designer: "آرش نیک‌نام", rating: 4.9, reviews: 58,
      categories: [catBoard.id, catStrategy.id], tags: [tagNew.id],
    },
    {
      slug: "shahrzad", titleFa: "شهرزاد", titleEn: "Shahrzad", publisherId: p3.id,
      productType: "pre_order", status: "active", price: 1200000,
      minPlayers: 2, maxPlayers: 5, minAge: 10, playtime: [40, 60], weight: 1.7,
      stock: 0, minStock: 3, designer: "کاوه رستمی", rating: 4.4, reviews: 12,
      categories: [catCard.id], tags: [tagNew.id],
    },
    {
      slug: "rostams-battle", titleFa: "نبرد رستم", titleEn: "Rostam's Battle", publisherId: p3.id,
      productType: "coming_soon", status: "draft", price: 950000,
      minPlayers: 2, maxPlayers: 4, minAge: 14, playtime: [90, 150], weight: 2.6,
      designer: "سپهر جوان", rating: 0, reviews: 0,
      categories: [catBoard.id, catStrategy.id],
    },
    {
      slug: "golden-birds", titleFa: "پرندگان طلایی", titleEn: "Golden Birds", publisherId: p1.id,
      productType: "regular", status: "archived", price: 450000,
      minPlayers: 1, maxPlayers: 2, minAge: 6, playtime: [20, 30], weight: 0.9,
      rating: 4.1, reviews: 74,
      categories: [catPuzzle.id],
    },
  ];

  // Demo covers — stock board-game imagery so the storefront order tracker
  // (and admin panels) render real images. Real products get coverUrl from
  // the admin panel; this only fills the demo fixtures.
  const demoCovers: Record<string, string> = {
    kingdomino: "https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=800&auto=format&fit=crop&q=80",
    catan: "https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800&auto=format&fit=crop&q=80",
    carcassonne: "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800&auto=format&fit=crop&q=80",
    rummikub: "https://images.unsplash.com/photo-1563089145-599997674d42?w=800&auto=format&fit=crop&q=80",
    dixit: "https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=800&auto=format&fit=crop&q=80",
    "persian-premier": "https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800&auto=format&fit=crop&q=80",
    shahrzad: "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800&auto=format&fit=crop&q=80",
    "rostams-battle": "https://images.unsplash.com/photo-1563089145-599997674d42?w=800&auto=format&fit=crop&q=80",
    "golden-birds": "https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=800&auto=format&fit=crop&q=80",
  };

  const productIds: Record<string, string> = {};
  for (const s of productSpecs) {
    const product = await prisma.product.create({
      data: {
        slug: s.slug,
        publisherId: s.publisherId,
        titleFa: s.titleFa,
        titleEn: s.titleEn,
        productType: s.productType,
        status: s.status,
        coverUrl: demoCovers[s.slug] ?? null,
        priceToman: T(s.price),
        originalPriceToman: s.originalPrice ? T(s.originalPrice) : null,
        minPlayers: s.minPlayers,
        maxPlayers: s.maxPlayers,
        minAge: s.minAge,
        minPlaytimeMin: s.playtime[0],
        maxPlaytimeMin: s.playtime[1],
        weightGrams: s.weight ? s.weight * 1000 : null,
        designer: s.designer,
        language: "فارسی",
        rating: s.rating ?? 0,
        reviewsCount: s.reviews ?? 0,
        shortDescriptionFa: `${s.titleFa} — بازی رومیزی با کیفیت مناسب برای دورهمی‌های خانوادگی.`,
        descriptionFa: `${s.titleFa} (${s.titleEn}) یک بازی رومیزی محبوب است که در ایران توسط ${s.publisherId === p1.id ? "بوردگیم هاب" : s.publisherId === p2.id ? "ایران گیمز" : "اسپیل"} عرضه شده است.`,
        featuresFa: ["جعبه مقاوم", "دفترچه راهنمای فارسی", "تضمین اصالت کالا"],
        contentsListFa: ["صفحه بازی", "کارت‌ها", "قطعات", "قوانین فارسی"],
        galleryUrls: [],
        installmentSupported: s.productType === "kickstarter" || s.productType === "pre_order",
        categories: { create: s.categories.map((id) => ({ categoryId: id })) },
        tags: s.tags ? { create: s.tags.map((id) => ({ tagId: id })) } : undefined,
      },
    });
    productIds[s.slug] = product.id;

    if (s.stock !== undefined && s.minStock !== undefined) {
      await prisma.inventory.create({
        data: {
          productId: product.id,
          currentStock: s.stock,
          reservedStock: 0,
          minimumStock: s.minStock,
        },
      });
      if (s.stock > 0) {
        await prisma.inventoryTransaction.create({
          data: {
            productId: product.id,
            kind: "initial",
            quantity: s.stock,
            reason: "seed.demo — موجودی اولیه",
          },
        });
      }
    }
  }

  // ── Product addons (افزونه‌ها) ─────────────────────────────────────
  const addonDefs: Array<{ productSlug: string; titleFa: string; price: number; description?: string }> = [
    { productSlug: "catan", titleFa: "افزونه ۵–۶ نفره کاتان", price: 690000, description: "امکان بازی کاتان تا ۶ نفر" },
    { productSlug: "catan", titleFa: "دسته کارت اکسترا", price: 150000, description: "حافظ کارت منابع" },
    { productSlug: "kingdomino", titleFa: "کیف چوبی نگهداری", price: 320000 },
    { productSlug: "persian-premier", titleFa: "پک تیم‌های لیگ آزادگان", price: 450000, description: "۱۸ تیم اضافه" },
  ];
  const addonsByProduct: Record<string, { id: string; titleFa: string; price: number }[]> = {};
  for (const a of addonDefs) {
    const created = await prisma.productAddon.create({
      data: {
        productId: productIds[a.productSlug],
        titleFa: a.titleFa,
        description: a.description ?? null,
        priceToman: T(a.price),
        isActive: true,
        sortOrder: 0,
      },
    });
    (addonsByProduct[a.productSlug] ??= []).push({
      id: created.id,
      titleFa: created.titleFa,
      price: a.price,
    });
  }

  // ── Customers ─────────────────────────────────────────────────────────
  const customerSpecs: Array<{
    phone: string;
    name: string;
    city: string;
    address: string;
    tags?: string[];
  }> = [
    { phone: "09121111111", name: "علی محمدی", city: "تهران", address: "تهران، سعادت‌آباد، خیابان سرو، پلاک ۱۲", tags: ["vip"] },
    { phone: "09122222222", name: "سارا احمدی", city: "تهران", address: "تهران، ونک، خیابان گاندی، پلاک ۳۴", tags: [] },
    { phone: "09123333333", name: "رضا کریمی", city: "اصفهان", address: "اصفهان، خیابان چهارباغ بالا، کوچه ۸", tags: ["new"] },
    { phone: "09124444444", name: "مریم حسینی", city: "شیراز", address: "شیراز، بلوار زند، ساختمان ۲۲", tags: [] },
    { phone: "09125555555", name: "امیر رضایی", city: "مشهد", address: "مشهد، احمدآباد، خیابان امام رضا ۴", tags: ["best-customer"] },
  ];

  const tagVip = await prisma.customerTag.create({ data: { slug: "vip", nameFa: "ویژه" } });
  const tagNewC = await prisma.customerTag.create({ data: { slug: "new", nameFa: "مشتری جدید" } });
  const tagBestC = await prisma.customerTag.create({ data: { slug: "best-customer", nameFa: "مشتری وفادار" } });
  const tagMap: Record<string, string> = { vip: tagVip.id, new: tagNewC.id, "best-customer": tagBestC.id };

  const customers: Record<string, string> = {};
  const customerNames: Record<string, string> = {};
  for (const c of customerSpecs) {
    customerNames[c.phone] = c.name;
    const user = await prisma.user.create({
      data: {
        phone: c.phone,
        displayName: c.name,
        passwordHash: hashPassword("Demo-1234"),
        status: "active",
      },
    });
    const customer = await prisma.customer.create({
      data: {
        userId: user.id,
        totalOrders: 0,
        totalSpentToman: T(0),
        tagLinks: c.tags?.length
          ? { create: c.tags.map((t) => ({ tagId: tagMap[t] })) }
          : undefined,
      },
    });
    await prisma.customerAddress.create({
      data: {
        customerId: customer.id,
        recipientName: c.name,
        phone: c.phone,
        province: c.city === "تهران" ? "تهران" : c.city === "اصفهان" ? "اصفهان" : c.city === "شیراز" ? "فارس" : "خراسان رضوی",
        city: c.city,
        fullAddress: c.address,
        isDefault: true,
      },
    });
    customers[c.phone] = customer.id;
  }

  // ── Payment plans / coupons / shipping ────────────────────────────────
  const plan3 = await prisma.paymentPlan.create({
    data: { slug: "3-installments", nameFa: "پرداخت ۳ قسطی", installmentCount: 3, interestRatePercent: 0, fixedFeeToman: null, descriptionFa: "بدون سود — پیش‌پرداخت ۳۰٪", isActive: true },
  });
  const plan6 = await prisma.paymentPlan.create({
    data: { slug: "6-installments", nameFa: "پرداخت ۶ قسطی", installmentCount: 6, interestRatePercent: 4, fixedFeeToman: null, descriptionFa: "سود ۴٪ ماهانه", isActive: true },
  });
  await prisma.paymentPlan.create({
    data: { slug: "12-installments", nameFa: "پرداخت ۱۲ قسطی", installmentCount: 12, interestRatePercent: 2, fixedFeeToman: T(30000), descriptionFa: "سود ۲٪ ماهانه + کارمزد ثابت ۳۰٬۰۰۰ تومان هر قسط", isActive: true },
  });

  await prisma.coupon.create({
    data: { code: "WELCOME10", kind: "percentage", value: 10, minPurchaseToman: T(500000), maxDiscountToman: T(200000), usageLimit: 500, isActive: true },
  });
  await prisma.coupon.create({
    data: { code: "FREE100", kind: "fixed_amount", value: 100000, minPurchaseToman: T(1000000), usageLimit: 200, isActive: true },
  });

  const postMethod = await prisma.shippingMethod.create({
    data: { nameFa: "پست پیشتاز — مبلغ ثابت", carrier: "پست ایران", pricingMode: "fixed", baseCostToman: T(80000), isActive: true },
  });
  await prisma.shippingMethod.create({
    data: { nameFa: "ارسال کمپین — رایگان", carrier: "تولیدکننده", pricingMode: "free", baseCostToman: T(0), isActive: true },
  });
  await prisma.shippingMethod.create({
    data: { nameFa: "ارسال تولیدکننده — پس‌کرایه", carrier: "تولیدکننده", pricingMode: "recipient_pays", baseCostToman: T(0), isActive: true },
  });

  // ── Orders ────────────────────────────────────────────────────────────
  // (orderNumber, customerPhone, createdAt offset days, items: [slug, qty],
  //  paymentStatus, orderStatus, shipping, discount, paymentStatus(payment), coupon)
  type OrderSpec = {
    number: string;
    customer: string;
    createdDaysAgo: number;
    items: Array<[string, number]>;
    paymentStatus: string;
    orderStatus: string;
    shipping?: number;
    coupon?: string;
    payment?: { method: string; status: string; receiptImageUrl?: string; trackingCode?: string; senderCardLast4?: string };
    installments?: { plan: string; count: number; amounts: number[] };
    addons?: boolean;
  };

  const orderSpecs: OrderSpec[] = [
    {
      number: "ON-1001", customer: "09121111111", createdDaysAgo: 0,
      items: [["kingdomino", 1], ["catan", 1]],
      paymentStatus: "paid", orderStatus: "delivered", shipping: 80000,
      addons: true, // Catan با افزونهٔ ۵-۶ نفره
      payment: { method: "card_to_card", status: "succeeded", receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
    },
    {
      number: "ON-1002", customer: "09122222222", createdDaysAgo: 0,
      items: [["dixit", 1], ["carcassonne", 1]],
      paymentStatus: "receipt_uploaded", orderStatus: "in_review", shipping: 80000,
      payment: { method: "card_to_card", status: "under_review", receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
    },
    {
      number: "ON-1003", customer: "09123333333", createdDaysAgo: 0,
      items: [["rummikub", 1]],
      paymentStatus: "pending", orderStatus: "pending_payment", shipping: 80000,
    },
    {
      number: "ON-1004", customer: "09124444444", createdDaysAgo: 6,
      items: [["persian-premier", 1]],
      paymentStatus: "verified_paid", orderStatus: "shipped", shipping: 80000,
      payment: { method: "online_gateway", status: "succeeded", trackingCode: "GW-3355" },
    },
    {
      number: "ON-1005", customer: "09121111111", createdDaysAgo: 10,
      items: [["kingdomino", 2], ["rummikub", 1]],
      paymentStatus: "paid", orderStatus: "completed", shipping: 80000, coupon: "WELCOME10",
      payment: { method: "card_to_card", status: "succeeded", receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
    },
    {
      number: "ON-1006", customer: "09125555555", createdDaysAgo: 15,
      items: [["shahrzad", 1]],
      paymentStatus: "partially_paid", orderStatus: "processing", shipping: 80000,
      payment: { method: "online_gateway", status: "succeeded", trackingCode: "GW-3322" },
      installments: { plan: "3-installments", count: 3, amounts: [430000, 430000, 420000] },
    },
    {
      number: "ON-1007", customer: "09122222222", createdDaysAgo: 25,
      items: [["catan", 1]],
      paymentStatus: "paid", orderStatus: "delivered", shipping: 80000,
      addons: true, // کاتان با افزونه و دستهٔ کارت
      payment: { method: "card_to_card", status: "succeeded", receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
    },
    {
      number: "ON-1008", customer: "09123333333", createdDaysAgo: 40,
      items: [["dixit", 1]],
      paymentStatus: "rejected", orderStatus: "cancelled", shipping: 80000,
      payment: { method: "card_to_card", status: "rejected", receiptImageUrl: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80" },
    },
    {
      number: "ON-1009", customer: "09124444444", createdDaysAgo: 55,
      items: [["kingdomino", 1], ["carcassonne", 1]],
      paymentStatus: "paid", orderStatus: "delivered", shipping: 80000,
      payment: { method: "online_gateway", status: "succeeded", trackingCode: "GW-3111" },
    },
    {
      number: "ON-1010", customer: "09125555555", createdDaysAgo: 70,
      items: [["rummikub", 1], ["dixit", 1]],
      paymentStatus: "refunded", orderStatus: "refunded", shipping: 80000,
      payment: { method: "online_gateway", status: "refunded", trackingCode: "GW-2999" },
    },
  ];

  // Helper: item totals per order
  function itemTotals(spec: OrderSpec) {
    let total = 0;
    for (const [slug, qty] of spec.items) {
      const p = productSpecs.find((x) => x.slug === slug)!;
      total += p.price * qty;
    }
    const discount =
      spec.coupon === "WELCOME10" ? Math.min(Math.round(total * 0.1), 200000) : 0;
    const shipping = spec.shipping ?? 80000;
    return { total, discount, shipping, final: total - discount + shipping };
  }

  for (const spec of orderSpecs) {
    const t = itemTotals(spec);
    const customerId = customers[spec.customer];
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId }, include: { addresses: { where: { isDefault: true }, take: 1 } } });
    const addressId = customer.addresses[0]?.id ?? null;

    const order = await prisma.order.create({
      data: {
        orderNumber: spec.number,
        customerId,
        addressId,
        recipientName: customerNames[spec.customer],
        recipientPhone: spec.customer,
        totalItemsToman: T(t.total),
        sleevesTotalToman: T(0),
        discountToman: T(t.discount),
        shippingFeeToman: T(t.shipping),
        finalPayableToman: T(t.final),
        paymentStatus: spec.paymentStatus,
        orderStatus: spec.orderStatus,
        couponCode: spec.coupon,
        createdAt: daysAgo(spec.createdDaysAgo),
        items: {
          create: spec.items.map(([slug, qty]) => {
            const p = productSpecs.find((x) => x.slug === slug)!;
            return {
              productId: productIds[slug],
              titleFa: p.titleFa,
              unitPriceToman: T(p.price),
              quantity: qty,
              addonsTotalToman: T(0),
              lineTotalToman: T(p.price * qty),
              installmentPlanId:
                spec.installments && spec.items.length === 1
                  ? spec.installments.plan === "3-installments"
                    ? plan3.id
                    : plan6.id
                  : null,
            };
          }),
        },
        events: {
          create: [
            {
              fromStatus: null,
              toStatus: spec.orderStatus,
              note: "ایجاد سفارش (seed.demo)",
            },
          ],
        },
        payments: spec.payment
          ? {
              create: [
                {
                  customerId,
                  amountToman: T(t.final),
                  method: spec.payment.method,
                  status: spec.payment.status,
                  receiptImageUrl: spec.payment.receiptImageUrl,
                  trackingCode: spec.payment.trackingCode,
                  senderCardLast4: spec.payment.senderCardLast4,
                  reviewedAt:
                    spec.payment.status === "succeeded" || spec.payment.status === "rejected" || spec.payment.status === "refunded"
                      ? daysAgo(spec.createdDaysAgo - 1)
                      : null,
                },
              ],
            }
          : undefined,
      },
    });

    // Attach demo addons to the marked line (کاتان) and roll totals up.
    if (spec.addons) {
      const item = await prisma.orderItem.findFirst({
        where: { orderId: order.id, productId: productIds["catan"] },
      });
      const lines = addonsByProduct["catan"] ?? [];
      if (item && lines.length) {
        const addonsTotal = lines.reduce((s, a) => s + a.price, 0);
        await prisma.orderedItemAddon.createMany({
          data: lines.map((a) => ({
            orderItemId: item.id,
            addonId: a.id,
            titleFa: a.titleFa,
            priceToman: T(a.price),
            quantity: 1,
          })),
        });
        await prisma.orderItem.update({
          where: { id: item.id },
          data: {
            addonsTotalToman: T(addonsTotal),
            lineTotalToman: item.lineTotalToman + T(addonsTotal),
            hasAddons: true,
          },
        });
        await prisma.order.update({
          where: { id: order.id },
          data: {
            totalItemsToman: order.totalItemsToman + T(addonsTotal),
            finalPayableToman: order.finalPayableToman + T(addonsTotal),
          },
        });
        await prisma.payment.updateMany({
          where: { orderId: order.id },
          data: { amountToman: { increment: T(addonsTotal) } },
        });
      }
    }

    // Installments for the partially-paid order
    if (spec.installments) {
      const orderItems = await prisma.orderItem.findMany({
        where: { orderId: order.id },
        select: { id: true },
      });
      await prisma.paymentInstallment.createMany({
        data: spec.installments.amounts.map((amount, i) => ({
          orderId: order.id,
          orderItemId: orderItems[0]?.id ?? null,
          paymentPlanId: spec.installments!.plan === "3-installments" ? plan3.id : plan6.id,
          installmentNumber: i + 1,
          amountToman: T(amount),
          dueAt: daysAgo(spec.createdDaysAgo - (i + 1) * 10),
          dueLabelFa: i === 0 ? "پیش‌پرداخت" : `قسط ${i + 1}`,
          status: i === 0 ? "paid" : "pending",
          paidAt: i === 0 ? daysAgo(spec.createdDaysAgo - 1) : null,
        })),
      });
    }

    // Shipping record for shipped/delivered orders
    if (["shipped", "delivered", "completed"].includes(spec.orderStatus)) {
      await prisma.shipment.create({
        data: {
          orderId: order.id,
          methodId: postMethod.id,
          trackingNumber: `TRK-${spec.number.slice(3)}`,
          status: spec.orderStatus === "shipped" ? "in_transit" : "delivered",
          shippedAt: daysAgo(Math.max(0, spec.createdDaysAgo - 2)),
          deliveredAt:
            spec.orderStatus === "delivered" || spec.orderStatus === "completed"
              ? daysAgo(Math.max(0, spec.createdDaysAgo - 1))
              : null,
        },
      });
    }
  }

  // ── Customer rollups (totals per dashboard/CRM) ───────────────────────
  const paidStatuses = ["paid", "verified_paid", "partially_paid"];
  const orders = await prisma.order.findMany({
    where: { customerId: { in: Object.values(customers) } },
    select: { customerId: true, finalPayableToman: true, paymentStatus: true, createdAt: true },
  });
  const rollup = new Map<string, { orders: number; spent: bigint; first?: Date; last?: Date }>();
  for (const o of orders) {
    const r = rollup.get(o.customerId) ?? { orders: 0, spent: 0n };
    r.orders += 1;
    if (paidStatuses.includes(o.paymentStatus)) r.spent += o.finalPayableToman;
    r.first = r.first ? (o.createdAt < r.first ? o.createdAt : r.first) : o.createdAt;
    r.last = r.last ? (o.createdAt > r.last ? o.createdAt : r.last) : o.createdAt;
    rollup.set(o.customerId, r);
  }
  for (const [customerId, r] of rollup) {
    await prisma.customer.update({
      where: { id: customerId },
      data: {
        totalOrders: r.orders,
        totalSpentToman: r.spent,
        firstOrderAt: r.first,
        lastOrderAt: r.last,
      },
    });
  }

  // ── Wallet for a couple of customers ──────────────────────────────────
  const walletCustomer = await prisma.customer.findUniqueOrThrow({
    where: { id: customers["09121111111"] },
  });
  await prisma.wallet.create({
    data: { customerId: walletCustomer.id, balanceToman: T(250000), cashbackToman: T(15000) },
  });
  await prisma.walletTransaction.create({
    data: {
      customerId: walletCustomer.id,
      type: "deposit",
      amountToman: T(250000),
      status: "succeeded",
      titleFa: "شارژ کیف پول",
      createdAt: daysAgo(12),
    },
  });

  // ── Cashback policy (system setting) ──────────────────────────────────
  // The demo runs with cashback ENABLED so the storefront offer, the wallet
  // ledger and the panels all show the real thing: 3% of an order's goods —
  // after the coupon, excluding the shipping fee and any installment interest
  // or per-installment fees — credited as each payment is approved. Cashback is
  // spendable only on a NEW order settled in full from the wallet; it can never
  // pay an installment.
  await prisma.setting.upsert({
    where: { key: "cashback" },
    update: { value: { ratePercent: 3, isActive: true } },
    create: { key: "cashback", value: { ratePercent: 3, isActive: true } },
  });

  // ── Product reviews (نظرات محصول) ──────────────────────────────────────
  //
  // Real rows, not decoration. The per-product `rating`/`reviews` in the spec
  // list above are only what a product carries BEFORE it has any review; right
  // after this block the aggregates are RECOMPUTED from exactly these approved
  // reviews, so the score on a product card can never disagree with the reviews
  // tab. "Helpful" counts come from real vote rows too, because the API
  // recounts them from the rows (a hand-written counter would be reset by the
  // first real vote).
  const demoUsers = await prisma.user.findMany({
    where: { phone: { in: DEMO_PHONES } },
    select: { id: true, phone: true },
  });
  const userIdByPhone = new Map(demoUsers.map((u) => [u.phone ?? "", u.id]));
  const adminUser = await prisma.user.findFirst({
    where: { phone: "09120000000" },
    select: { id: true },
  });

  const reviewSpecs: Array<{
    phone: string;
    slug: string;
    rating: number;
    titleFa: string;
    body: string;
    pros: string[];
    cons: string[];
    daysAgo: number;
    /** Phones of the demo customers who found it helpful. */
    votedBy: string[];
  }> = [
    {
      phone: "09121111111",
      slug: "catan",
      rating: 5,
      titleFa: "بهترین شروع برای بردگیم",
      body: "قوانین ساده‌ای دارد ولی هر بار که بازی می‌کنیم معامله‌های تازه‌ای شکل می‌گیرد. برای شروع بردگیم‌بازی حتماً پیشنهاد می‌کنم؛ قطعات هم کیفیت خیلی خوبی دارند.",
      pros: ["قوانین ساده و قابل یادگیری", "تعامل بالا بین بازیکنان", "کیفیت قطعات"],
      cons: ["تعداد بازیکن کمتر از ۳ نفر بازی را خراب می‌کند"],
      daysAgo: 21,
      votedBy: ["09122222222", "09124444444", "09125555555"],
    },
    {
      phone: "09122222222",
      slug: "catan",
      rating: 4,
      titleFa: "خوب اما گران",
      body: "گیم‌پلی واقعاً جذاب است و بچه‌ها هم دوستش دارند. فقط قیمت نسخهٔ فارسی نسبت به نسخهٔ خارجی بالاست و جعبه هم بزرگ است.",
      pros: ["گیم‌پلی جذاب", "مناسب دورهمی خانوادگی"],
      cons: ["قیمت بالا", "حجم بزرگ جعبه"],
      daysAgo: 15,
      votedBy: ["09123333333"],
    },
    {
      phone: "09123333333",
      slug: "kingdomino",
      rating: 5,
      titleFa: "۱۵ دقیقه سرگرمی واقعی",
      body: "برای وقتی که وقت کم است عالی است؛ سریع یاد می‌گیرید و بدون حس خستگی چند دست پشت سر هم می‌زنید. تعادل بین ساده بودن و تصمیم‌گیری خوب، نقطهٔ قوتش است.",
      pros: ["کوتاه و سریع", "قابل بازی با کودکان", "قیمت مناسب"],
      cons: ["عمق استراتژیک کم است"],
      daysAgo: 9,
      votedBy: ["09121111111", "09125555555"],
    },
    {
      phone: "09124444444",
      slug: "dixit",
      rating: 5,
      titleFa: "بازی مهمانی بی‌نظیر",
      body: "کارت‌های تصویری فوق‌العاده‌اند و هر مهمانی‌ای که برده‌ایم همه درگیر شده‌اند. کسانی که اهل بازی‌های سنگین نیستند هم از آن لذت می‌برند.",
      pros: ["طراحی هنری کارت‌ها", "مناسب مهمانی", "زبان‌محور و خلاقانه"],
      cons: ["بعد از چند بازی تکراری می‌شود"],
      daysAgo: 6,
      votedBy: ["09122222222", "09123333333"],
    },
    {
      phone: "09125555555",
      slug: "carcassonne",
      rating: 4,
      titleFa: "کلاسیک و آرام",
      body: "یک بازی کلاسیک که هرچه بیشتر بازی کنی بهتر می‌شود. ماژول‌های اضافی ارزش بازی را بالاتر می‌برند.",
      pros: ["عمق در بلندمدت", "مناسب ۲ نفر"],
      cons: ["راهنمای فارسی مختصر است"],
      daysAgo: 3,
      votedBy: ["09121111111"],
    },
  ];

  const reviewedProducts = new Set<string>();
  const createdReviews: Array<{ id: string; productId: string; phone: string }> = [];

  for (const spec of reviewSpecs) {
    const userId = userIdByPhone.get(spec.phone);
    const productId = productIds[spec.slug];
    const customerId = customers[spec.phone];
    if (!userId || !productId) continue;

    // Verified purchase is COMPUTED (a paid order containing the product), the
    // same way the API decides it — never claimed by the seed.
    const paidItem = customerId
      ? await prisma.orderItem.findFirst({
          where: { productId, order: { customerId, paymentStatus: "paid" } },
          select: { id: true },
        })
      : null;

    const review = await prisma.productReview.create({
      data: {
        productId,
        userId,
        rating: spec.rating,
        titleFa: spec.titleFa,
        body: spec.body,
        pros: spec.pros,
        cons: spec.cons,
        status: "approved",
        isVerifiedPurchase: Boolean(paidItem),
        helpfulCount: 0,
        createdAt: daysAgo(spec.daysAgo),
      },
    });

    const voters = spec.votedBy
      .map((phone) => userIdByPhone.get(phone))
      .filter((id): id is string => Boolean(id) && id !== userId);
    if (voters.length) {
      await prisma.reviewHelpfulVote.createMany({
        data: voters.map((voterId) => ({ reviewId: review.id, userId: voterId })),
        skipDuplicates: true,
      });
      const count = await prisma.reviewHelpfulVote.count({ where: { reviewId: review.id } });
      await prisma.productReview.update({ where: { id: review.id }, data: { helpfulCount: count } });
    }

    createdReviews.push({ id: review.id, productId, phone: spec.phone });
    reviewedProducts.add(productId);
  }

  // ── A couple of replies, so the discussion thread is real in the demo ──
  const catanReview = createdReviews.find(
    (r) => r.productId === productIds["catan"] && r.phone === "09121111111"
  );
  if (catanReview) {
    const customerReply = await prisma.reviewComment.create({
      data: {
        reviewId: catanReview.id,
        userId: userIdByPhone.get("09122222222") ?? catanReview.id,
        body: "دقیقاً همین تجربه را داشتیم؛ ما هم با ۴ نفر بازی می‌کنیم و خیلی خوب جواب می‌دهد.",
        createdAt: daysAgo(18),
      },
    });
    await prisma.reviewComment.create({
      data: {
        reviewId: catanReview.id,
        parentId: customerReply.id,
        userId: userIdByPhone.get("09121111111") ?? catanReview.id,
        body: "ممنون از بازخوردت! اگر ماژول دریانوردی را هم امتحان کردی بگو چطور بود.",
        createdAt: daysAgo(17),
      },
    });
    // A staff reply demonstrates the «تیم اونیتو» badge in the thread.
    if (adminUser) {
      await prisma.reviewComment.create({
        data: {
          reviewId: catanReview.id,
          userId: adminUser.id,
          body: "ممنون از وقتی که برای نوشتن نظر گذاشتید. نسخهٔ جدید با راهنمای فارسی کامل‌تر به‌زودی موجود می‌شود.",
          createdAt: daysAgo(16),
        },
      });
    }
  }

  // Recompute the public aggregates for EVERY product, not just the reviewed
  // ones. The per-product `rating`/`reviews` in the spec list are placeholders
  // inherited from the imported catalog; leaving them on a product with no
  // reviews would print «۴٫۵ از ۳۰۱ نظر» on its card while its reviews tab says
  // there are none. A product with no approved review honestly has 0.
  const allProducts = await prisma.product.findMany({ select: { id: true } });
  for (const { id: productId } of allProducts) {
    const ratings = await prisma.productReview.findMany({
      where: { productId, status: "approved" },
      select: { rating: true },
    });
    const average = ratings.length
      ? Math.round((ratings.reduce((sum, r) => sum + r.rating, 0) / ratings.length) * 100) / 100
      : 0;
    await prisma.product.update({
      where: { id: productId },
      data: { rating: average, reviewsCount: ratings.length },
    });
  }

  // ── Kickstarter campaign (پرشین پرایمر) ──────────────────────────────
  const ksProduct = await prisma.product.findUniqueOrThrow({ where: { id: productIds["persian-premier"] } });
  await prisma.campaign.create({
    data: {
      slug: "persian-premier",
      publisherId: p2.id,
      productId: ksProduct.id,
      titleFa: "پرشین پرایمر — اولین فوتبال رومیزی ایرانی",
      titleEn: "Persian Premier",
      summaryFa: "بازی رومیزی استراتژیک با تم لیگ برتر ایران؛ ۴۰ تیم، ۸۰ بازیکن کارت‌شده.",
      storyFa: "پرشین پرایمر یک بازی رومیزی استراتژیک است که لیگ برتر ایران را به خانه شما می‌آورد…",
      goalToman: T(80000000),
      raisedToman: T(52000000),
      basePriceToman: T(1500000),
      earlyBirdPriceToman: T(1350000),
      earlyBirdLimit: 100,
      minimumOrder: 1,
      maximumCapacity: 500,
      targetQuotaCount: 500,
      startDate: daysAgo(25),
      endDate: daysAgo(-35),
      estimatedDelivery: daysAgo(-80),
      status: "active",
      installmentSupported: true,
      minAdvanceDepositPercent: 30,
      risksFa: "تاخیر احتمالی در تولید به دلیل واردات قطعات.",
      tiers: {
        create: [
          { titleFa: "نسخه استاندارد", priceToman: T(1500000), backersCount: 120, sortOrder: 1, isFeatured: true },
          { titleFa: "نسخه کلکسیونی", priceToman: T(2200000), backersCount: 45, sortOrder: 2 },
        ],
      },
      stretchGoals: {
        create: [
          { amountToman: T(100000000), titleFa: "افزودن ۱۰ کارت ویژه", sortOrder: 1 },
          { amountToman: T(150000000), titleFa: "جعبه فلزی مخصوص", sortOrder: 2 },
        ],
      },
      updates: {
        create: [
          { titleFa: "طراحی کارت‌ها نهایی شد", contentFa: "کارت‌های ۸۰ بازیکن تایید و برای چاپ ارسال شد.", isBackersOnly: false, publishedAt: daysAgo(10) },
        ],
      },
      faqs: {
        create: [
          { questionFa: "تاریخ تحویل چه زمانی است؟", answerFa: "تحویل حدود ۳ ماه پس از پایان کمپین انجام می‌شود.", sortOrder: 1 },
          { questionFa: "آیا پرداخت اقساطی دارید؟", answerFa: "بله، پیش‌پرداخت ۳۰٪ و مابقی در ۳ قسط.", sortOrder: 2 },
        ],
      },
    },
  });

  // ── No settlement rows ────────────────────────────────────────────────
  // Onito does not pay publishers out: the customer transfers card-to-card
  // into the publisher's own card and the publisher confirms the receipt, so a
  // demo "pending/paid settlement" would advertise a process nobody performs.
  // The cleanup above still clears the table on a re-seed.

  // ── Publisher demo account (نگار صادقی — ایران گیمز) ────────────────
  const publisherRole = await prisma.role.findUniqueOrThrow({ where: { slug: "publisher" } });
  const publisherUser = await prisma.user.upsert({
    where: { phone: "09130000000" },
    update: { status: "active" },
    create: {
      phone: "09130000000",
      displayName: "نگار صادقی",
      username: "publisher_iran_games",
      passwordHash: hashPassword("Demo-1234"),
      status: "active",
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: publisherUser.id, roleId: publisherRole.id } },
    update: {},
    create: { userId: publisherUser.id, roleId: publisherRole.id },
  });
  await prisma.publisherMember.upsert({
    where: { publisherId_userId: { publisherId: p2.id, userId: publisherUser.id } },
    update: {},
    create: { publisherId: p2.id, userId: publisherUser.id },
  });

  console.log("✅ Demo seed complete.");
  console.log(`   Addons: ${addonDefs.length} افزونه روی محصولات دمو`);
  console.log(`   Publishers: 3 · Products: ${productSpecs.length} · Customers: ${customerSpecs.length} · Orders: ${orderSpecs.length}`);
  console.log(
    `   Reviews: ${createdReviews.length} (approved, with real votes) · product ratings recomputed from them`
  );
  console.log(`   Sample customer login: phone=09121111111 password=Demo-1234`);
  console.log(`   Sample publisher login: phone=09130000000 password=Demo-1234 (ایران گیمز)`);
}

main()
  .catch((err) => {
    console.error("❌ Demo seed failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
