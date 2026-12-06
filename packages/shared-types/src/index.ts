export { resolveProductEdition } from './editions';
export * from './product-ai';
export * from './seo';
export * from './torob';
import { z } from "zod";
import { normalizeTrackingNumber, safeTrackingUrl } from "./shipping";

// ─── Helpers ────────────────────────────────────────────────────────────

/** Iranian mobile number (09xx xxx xxxx). */
const mobileRegex = /^09\d{2}\s?\d{3}\s?\d{4}$/;

/**
 * OTP codes issued by the central sms-gateway are 5 digits. The gateway owns
 * generation and verification, so only its own 4–12 digit contract is enforced
 * on the API (see `otpCode`); this constant is the length the UI expects and
 * displays.
 */
export const OTP_LENGTH = 5;

/**
 * Normalize an Iranian mobile number typed by a human into the canonical
 * `09xxxxxxxxx` form the rest of the app stores and compares against:
 * Persian/Arabic-Indic digits become ASCII, separators are dropped, and the
 * `+98` / `0098` / `98` prefixes collapse to a leading zero.
 *
 * Customers type numbers every way imaginable (۰۹۱۲…, "0912 345 6789",
 * "+98 912 345 6789"). Failing those with a generic "invalid request" was the
 * storefront's most confusing error, so every auth body runs through this
 * before it is validated.
 */
export function normalizeIranianPhone(raw: string): string {
  const persian = "۰۱۲۳۴۵۶۷۸۹";
  const arabic = "٠١٢٣٤٥٦٧٨٩";
  let phone = raw
    .replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)))
    .replace(/[\s\-().+]/g, "");

  if (phone.startsWith("0098")) phone = phone.slice(4);
  else if (phone.startsWith("98") && phone.length === 12) phone = phone.slice(2);
  if (phone.length === 10 && phone.startsWith("9")) phone = `0${phone}`;

  return phone;
}

/**
 * A customer-typed mobile number: normalized first, then checked against the
 * Iranian mobile shape. The Persian message is what the customer sees —
 * ZodValidationPipe prefers messages that already read as Persian.
 */
const phoneField = () =>
  z
    .string()
    .transform(normalizeIranianPhone)
    .refine((value) => mobileRegex.test(value), {
      message: "شماره موبایل معتبر نیست (مثال: 09123456789)",
    });

/**
 * An OTP code the customer typed. The gateway accepts 4–12 digits and is the
 * only thing that can decide whether a code is correct, so pinning an exact
 * length here would reject codes the gateway would have accepted.
 *
 * Exported for authenticated backend diagnostics, so deployments can report
 * the validation rule they enforce.
 */
export const OTP_PATTERN = /^\d{4,12}$/;

const otpCode = () => z.string().regex(OTP_PATTERN, "کد تایید نامعتبر است.");

/** BIGINT tomans as a non-negative integer. */
const tomans = () => z.number().int().nonnegative();

const uuid = () => z.string().uuid();

const timestamptz = () => z.string().datetime();

const slug = () =>
  z
    .string()
    .min(1)
    .regex(/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u, "اسلاگ باید از حروف، عدد و خط تیره ساخته شود.");

// ─── Enums ──────────────────────────────────────────────────────────────

export const productTypeEnum = z.enum([
  "regular",
  "pre_order",
  "kickstarter",
  "coming_soon",
  "out_of_stock",
]);
export type ProductType = z.infer<typeof productTypeEnum>;

export const productStatusEnum = z.enum(["draft", "active", "archived"]);
export type ProductStatus = z.infer<typeof productStatusEnum>;

export const publisherStatusEnum = z.enum(["active", "suspended", "closed"]);
export type PublisherStatus = z.infer<typeof publisherStatusEnum>;

export const campaignStatusEnum = z.enum([
  "draft",
  "scheduled",
  "active",
  "successfully_funded",
  "ended",
  "failed",
  "cancelled",
  "fulfilled",
]);
export type CampaignStatus = z.infer<typeof campaignStatusEnum>;

export const paymentStatusEnum = z.enum([
  "refund_pending",
  "pending",
  "under_review",
  "succeeded",
  "failed",
  "refunded",
  "rejected",
  "partially_refunded",
]);
export type PaymentStatus = z.infer<typeof paymentStatusEnum>;

export const orderPaymentStatusEnum = z.enum([
  "refund_pending",
  "pending",
  "pending_receipt",
  "receipt_uploaded",
  "under_review",
  "verified_paid",
  "paid",
  "partially_paid",
  "rejected",
  "refunded",
  "partially_refunded",
  "cancelled",
]);
export type OrderPaymentStatus = z.infer<typeof orderPaymentStatusEnum>;

export const orderStatusEnum = z.enum([
  "pending_payment",
  "in_review",
  "processing",
  "preparing",
  "ready_to_ship",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "refunded",
  "partially_refunded",
]);
export type OrderStatus = z.infer<typeof orderStatusEnum>;

export const paymentMethodEnum = z.enum([
  "torob_pay",
  "digipay",
  "online_gateway",
  "card_to_card",
  "wallet",
  "manual",
]);
export type PaymentMethod = z.infer<typeof paymentMethodEnum>;

export const settlementStatusEnum = z.enum([
  "draft",
  "pending",
  "approved",
  "paid",
  "cancelled",
]);
export type SettlementStatus = z.infer<typeof settlementStatusEnum>;

export const approvalStatusEnum = z.enum([
  "pending",
  "approved",
  "rejected",
  "withdrawn",
]);
export type ApprovalStatus = z.infer<typeof approvalStatusEnum>;

export const installmentStatusEnum = z.enum([
  "pending",
  "under_review",
  "paid",
  "overdue",
  "cancelled",
  "rejected",
]);
export type InstallmentStatus = z.infer<typeof installmentStatusEnum>;

export const walletTxTypeEnum = z.enum([
  "deposit",
  "withdraw",
  "order_pay",
  "installment_pay",
  "cashback",
  "refund",
]);
export type WalletTxType = z.infer<typeof walletTxTypeEnum>;

export const couponKindEnum = z.enum(["percentage", "fixed_amount"]);
export type CouponKind = z.infer<typeof couponKindEnum>;

export const shipmentStatusEnum = z.enum([
  "pending",
  "shipped",
  "in_transit",
  "delivered",
  "returned",
]);
export const shippingPricingModeEnum = z.enum(["free", "fixed", "recipient_pays"]);
export type ShippingPricingMode = z.infer<typeof shippingPricingModeEnum>;
export type ShipmentStatus = z.infer<typeof shipmentStatusEnum>;

// ─── Shipping ────────────────────────────────────────────────────────────

export const shippingMethodSchema = z.object({
  id: uuid(),
  productId: uuid().nullish(),
  nameFa: z.string().min(1),
  carrier: z.string().optional(),
  pricingMode: shippingPricingModeEnum,
  baseCostToman: tomans(),
  isActive: z.boolean(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type ShippingMethod = z.infer<typeof shippingMethodSchema>;

export const createShippingMethodBodySchema = shippingMethodSchema
  .omit({ id: true, productId: true, createdAt: true, updatedAt: true })
  .extend({
    nameFa: z.string().min(1),
    pricingMode: shippingPricingModeEnum.default("fixed"),
    baseCostToman: tomans().default(0),
    isActive: z.boolean().default(true),
  });
export type CreateShippingMethodBody = z.infer<typeof createShippingMethodBodySchema>;

export const updateShippingMethodBodySchema = shippingMethodSchema
  .omit({ id: true, productId: true, createdAt: true, updatedAt: true })
  .partial();
export type UpdateShippingMethodBody = z.infer<typeof updateShippingMethodBodySchema>;

export const shipmentSchema = z.object({
  id: uuid(),
  orderId: uuid(),
  methodId: uuid().nullish(),
  carrier: z.string().nullish(),
  trackingUrl: z.string().nullish(),
  method: z.object({ nameFa: z.string(), carrier: z.string().nullish() }).nullish(),
  trackingNumber: z.string().nullish(),
  status: shipmentStatusEnum,
  shippedAt: timestamptz().nullish(),
  deliveredAt: timestamptz().nullish(),
  createdAt: timestamptz(),
});
export type Shipment = z.infer<typeof shipmentSchema>;

export const updateShipmentBodySchema = z.object({
  trackingNumber: z.string().transform(normalizeTrackingNumber).pipe(z.string().max(100)).optional(),
  carrier: z.string().trim().min(1).max(100).optional(),
  trackingUrl: z.string().trim().max(2048).refine((v) => !v || Boolean(safeTrackingUrl(v)), "لینک رهگیری باید یک نشانی معتبر https باشد.").optional(),
  status: shipmentStatusEnum.optional(),
});
export type UpdateShipmentBody = z.infer<typeof updateShipmentBodySchema>;

export const createShipmentBodySchema = updateShipmentBodySchema.omit({ status: true }).extend({
  orderId: uuid(),
  carrier: z.string().trim().min(1).max(100),
  trackingNumber: z.string().transform(normalizeTrackingNumber).pipe(z.string().min(1).max(100)),
});
export type CreateShipmentBody = z.infer<typeof createShipmentBodySchema>;

// ─── User / Auth ────────────────────────────────────────────────────────

export const userSchema = z.object({
  id: uuid(),
  phone: z.string().regex(mobileRegex).optional(),
  email: z.string().email().optional(),
  displayName: z.string().min(1),
  /** Real name (نام و نام خانوادگی) — separate from the display name. */
  fullName: z.string().optional(),
  username: z.string().optional(),
  status: z.enum(["active", "suspended", "deleted"]),
  wpUserId: z.number().int().positive().optional(),
  telegramId: z.string().optional(),
  lastLoginAt: timestamptz().optional(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type User = z.infer<typeof userSchema>;

export const loginBodySchema = z.object({
  phone: phoneField(),
  password: z.string().min(8, "رمز عبور حداقل ۸ کاراکتر باشد").optional(),
  otp: otpCode().optional(),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export const registerBodySchema = z
  .object({
    phone: phoneField(),
    password: z.string().min(8, "رمز عبور حداقل ۸ کاراکتر باشد").optional(),
    otp: otpCode().optional(),
    displayName: z.string().min(1).optional(),
  })
  .refine((d) => !!d.password || !!d.otp, {
    message: "رمز عبور یا کد تایید الزامی است.",
    path: ["password"],
  });
export type RegisterBody = z.infer<typeof registerBodySchema>;

export const requestOtpBodySchema = z.object({
  phone: phoneField(),
  purpose: z.enum(["login", "register"]).default("login"),
});
export type RequestOtpBody = z.infer<typeof requestOtpBodySchema>;

export const refreshBodySchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshBody = z.infer<typeof refreshBodySchema>;

export const authTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int().positive(),
});
export type AuthTokens = z.infer<typeof authTokensSchema>;

/**
 * Customer profile edit: display name, real name and email.
 *
 * The phone is deliberately absent — it is the login identity and the unique key
 * an account (and its imported orders) is found by, so changing it is a support
 * action, not a form field. The name printed on an invoice or a parcel is NOT
 * here either: it belongs to the address/order being shipped to.
 *
 * Every field is optional (the form sends only what changed) and an empty
 * string clears the optional ones.
 */
export const updateProfileBodySchema = z.object({
  displayName: z.string().min(1, "نام نمایشی نمی‌تواند خالی باشد").max(80).optional(),
  fullName: z.string().max(150, "نام و نام خانوادگی بیش از حد بلند است").optional(),
  // An empty string clears the address, anything else must look like an email.
  // Deliberately a single refined string rather than a union with z.literal(""):
  // Zod hides a union's field messages inside `unionErrors`, where the
  // validation pipe cannot find them and the customer would read the generic
  // «درخواست نامعتبر است» instead of the reason.
  email: z
    .string()
    .max(200, "ایمیل بیش از حد بلند است")
    .refine(
      (value) => value.trim() === "" || z.string().email().safeParse(value.trim()).success,
      "ایمیل معتبر نیست"
    )
    .optional(),
});
export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>;

// ─── RBAC ───────────────────────────────────────────────────────────────

export const roleSchema = z.object({
  id: uuid(),
  slug: z.string(),
  nameFa: z.string(),
  isSystem: z.boolean(),
  createdAt: timestamptz(),
});
export type Role = z.infer<typeof roleSchema>;

export const permissionSchema = z.object({
  id: uuid(),
  slug: z.string(),
  description: z.string(),
});
export type Permission = z.infer<typeof permissionSchema>;

// ─── Publisher ──────────────────────────────────────────────────────────

export const publisherSchema = z.object({
  id: uuid(),
  slug: slug(),
  nameFa: z.string().min(1),
  nameEn: z.string().optional(),
  logoUrl: z.string().url().optional(),
  bannerUrl: z.string().url().optional(),
  descriptionFa: z.string().optional(),
  website: z.string().optional(),
  city: z.string().optional(),
  foundedYear: z.number().int().optional(),
  isVerified: z.boolean(),
  status: publisherStatusEnum,
  sharePercent: z.number().min(0).max(100),
  bankCardNumber: z.string().optional(),
  bankSheba: z.string().optional(),
  bankAccountHolder: z.string().optional(),
  contactPerson: z.string().optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().optional(),
  permissions: z.array(z.string()).optional(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type Publisher = z.infer<typeof publisherSchema>;

export interface PublisherPermissionDefinition {
  slug: string;
  labelFa: string;
  descriptionFa?: string;
}

export interface PublisherPermissionGroup {
  id: string;
  nameFa: string;
  descriptionFa?: string;
  permissions: PublisherPermissionDefinition[];
}

export const PUBLISHER_PERMISSION_GROUPS: PublisherPermissionGroup[] = [
  {
    id: "products",
    nameFa: "مدیریت محصولات",
    descriptionFa: "دسترسی به محصولات و بازی‌های تولیدی ناشر",
    permissions: [
      { slug: "products.read", labelFa: "مشاهده محصولات", descriptionFa: "مشاهده لیست و جزئیات محصولات ناشر" },
      { slug: "products.create", labelFa: "ثبت محصول جدید", descriptionFa: "ایجاد پیش‌نویس محصول جدید جهت بررسی و تأیید ادمین" },
      { slug: "products.update", labelFa: "ویرایش محصولات", descriptionFa: "ویرایش مشخصات، تصاویر و توضیحات محصولات" },
      { slug: "products.delete", labelFa: "حذف محصولات", descriptionFa: "حذف یا آرشیو محصولات ناشر" },
    ],
  },
  {
    id: "campaigns",
    nameFa: "کمپین‌های پیش‌خرید",
    descriptionFa: "ایجاد و پیگیری کمپین‌های پیش‌فروش",
    permissions: [
      { slug: "campaigns.read", labelFa: "مشاهده کمپین‌ها", descriptionFa: "مشاهده کمپین‌های فعال و گذشته ناشر" },
      { slug: "campaigns.create", labelFa: "ایجاد کمپین جدید", descriptionFa: "ثبت کمپین پیش‌فروش جدید جهت بررسی و انتشار توسط ادمین" },
      { slug: "campaigns.update", labelFa: "ویرایش کمپین", descriptionFa: "ویرایش جزئیات، پاداش‌ها و اطلاعات کمپین" },
    ],
  },
  {
    id: "orders_shipping",
    nameFa: "سفارش‌ها و ارسال",
    descriptionFa: "مدیریت پردازش سفارش‌ها و مرسولات پستی",
    permissions: [
      { slug: "orders.read", labelFa: "مشاهده سفارش‌ها", descriptionFa: "مشاهده سفارش‌های شامل بازی‌های این ناشر" },
      { slug: "orders.create", labelFa: "ثبت سفارش جدید", descriptionFa: "ایجاد سفارش برای یک مشتری مشخص از میان بازی‌های خود" },
      { slug: "orders.update", labelFa: "به‌روزرسانی سفارش", descriptionFa: "تغییر وضعیت آماده‌سازی و ارسال سفارشات" },
      { slug: "shipping.read", labelFa: "مشاهده مرسوله‌ها", descriptionFa: "مشاهده وضعیت مرسوله‌ها و کدهای رهگیری پستی" },
    ],
  },
  {
    id: "payments",
    nameFa: "پرداخت‌ها و رسیدها",
    descriptionFa: "بررسی فیش‌ها و سوابق تراکنش‌ها",
    permissions: [
      { slug: "payments.read", labelFa: "مشاهده پرداخت‌ها", descriptionFa: "مشاهده تراکنش‌های مربوط به سفارشات ناشر" },
      { slug: "payments.verify", labelFa: "بررسی و تأیید فیش بانکی", descriptionFa: "بررسی رسیدهای کارت‌به‌کارت و تأیید آنها" },
    ],
  },
  {
    id: "inventory",
    nameFa: "انبار و موجودی",
    descriptionFa: "کنترل موجودی اقلام در انبار",
    permissions: [
      { slug: "inventory.read", labelFa: "مشاهده موجودی انبار", descriptionFa: "مشاهده تعداد موجودی فیزیکی و رزروشده" },
      { slug: "inventory.adjust", labelFa: "تغییر و ثبت موجودی", descriptionFa: "ثبت ورود/خروج و اصلاح موجودی کالا" },
    ],
  },
  {
    id: "coupons",
    nameFa: "کدهای تخفیف",
    descriptionFa: "تعریف و مدیریت بن‌ها و کوپن‌های اختصاصی",
    permissions: [
      { slug: "coupons.read", labelFa: "مشاهده کدهای تخفیف", descriptionFa: "مشاهده تخفیف‌های اختصاصی ناشر" },
      { slug: "coupons.create", labelFa: "ایجاد کد تخفیف", descriptionFa: "تعریف کد تخفیف جدید برای محصولات خود" },
      { slug: "coupons.update", labelFa: "ویرایش کد تخفیف", descriptionFa: "تغییر درصد یا سقف تخفیف" },
      { slug: "coupons.delete", labelFa: "حذف کد تخفیف", descriptionFa: "غیرفعال‌سازی یا حذف کدهای تخفیف" },
    ],
  },
  {
    id: "reports_approvals",
    nameFa: "گزارشات و پیگیری‌ها",
    descriptionFa: "آمار فروش و سابقه درخواست‌های تایید",
    permissions: [
      { slug: "dashboard.read", labelFa: "دسترسی به داشبورد", descriptionFa: "مشاهده خلاصه وضعیت و شاخص‌های کلیدی" },
      { slug: "reports.read", labelFa: "گزارش‌های فروش", descriptionFa: "دریافت آمار فروش و عملکرد بازی‌ها" },
      { slug: "approvals.read", labelFa: "پیگیری تاییدها", descriptionFa: "مشاهده وضعیت تایید محصولات و کمپین‌ها توسط ادمین" },
    ],
  },
];

export const DEFAULT_PUBLISHER_PERMISSIONS: string[] = PUBLISHER_PERMISSION_GROUPS.flatMap(
  (g) => g.permissions.map((p) => p.slug)
);

/**
 * Publisher create/update: the admin modal sends `null` for untouched fields
 * (cleared inputs), so every optional field must accept null too — then a
 * runtime transform strips the nulls so Prisma treats them as "leave unset".
 */
const stripNulls = <T extends Record<string, unknown>>(v: T): T => {
  const out = { ...v };
  for (const k of Object.keys(out)) if (out[k] === null) delete out[k];
  return out;
};

/**
 * Publisher columns that are NULLABLE in the database.
 *
 * On UPDATE an explicit `null` means "clear this value": the admin form is a
 * full-form save, so every input the user emptied arrives as null. Stripping
 * those nulls made it impossible to delete a wrong bank card number / city /
 * contact — the old value silently stayed in the database and reappeared in the
 * form, which is exactly the «شماره کارت ناشر گاهی درست ذخیره نمی‌شود» report.
 *
 * Every other field (slug, nameFa, status, sharePercent…) is NOT NULL, so a null
 * there is still treated as "not sent" and can never blank a required column.
 */
const NULLABLE_PUBLISHER_FIELDS = new Set<string>([
  "nameEn",
  "logoUrl",
  "bannerUrl",
  "descriptionFa",
  "website",
  "city",
  "foundedYear",
  "bankCardNumber",
  "bankSheba",
  "bankAccountHolder",
  "contactPerson",
  "contactEmail",
  "contactPhone",
]);

/** Like `stripNulls`, but an explicit null SURVIVES for nullable columns. */
const keepMeaningfulNulls = <T extends Record<string, unknown>>(v: T): T => {
  const out: Record<string, unknown> = {};
  for (const [k, value] of Object.entries(v)) {
    if (value === undefined) continue;
    if (value === null && !NULLABLE_PUBLISHER_FIELDS.has(k)) continue;
    out[k] = value;
  }
  return out as T;
};

const nullablePartialPublisher = publisherSchema
  .partial()
  .extend(
    Object.fromEntries(
      Object.keys(publisherSchema.shape)
        .filter((k) => k !== "id" && k !== "createdAt" && k !== "updatedAt")
        .map((k) => [k, publisherSchema.shape[k as keyof typeof publisherSchema.shape].nullish()])
    )
  );

export type CreatePublisherBody = Partial<
  Omit<z.infer<typeof publisherSchema>, "id" | "createdAt" | "updatedAt">
> & { nameFa: string; slug: string; permissions?: string[] };

export const createPublisherBodySchema = nullablePartialPublisher
  .extend({
    nameFa: z.string().min(1),
    slug: slug(),
    permissions: z.array(z.string()).optional(),
  })
  .transform((v) => stripNulls(v) as CreatePublisherBody);

export const publisherCredentialsSchema = z.object({
  publisherId: uuid(),
  publisherName: z.string(),
  phone: z.string().nullable().optional(),
  plainPassword: z.string().nullable().optional(),
  hasPassword: z.boolean(),
  user: z
    .object({
      id: uuid(),
      phone: z.string().nullable().optional(),
      displayName: z.string(),
      status: z.string(),
      lastLoginAt: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});
export type PublisherCredentials = z.infer<typeof publisherCredentialsSchema>;

export const updatePublisherCredentialsSchema = z.object({
  phone: z.string().optional(),
  password: z.string().min(4, "رمز عبور باید حداقل ۴ کاراکتر باشد").optional(),
});
export type UpdatePublisherCredentialsBody = z.infer<typeof updatePublisherCredentialsSchema>;

export type UpdatePublisherBody = Partial<
  Omit<z.infer<typeof publisherSchema>, "id" | "createdAt" | "updatedAt">
> & { panelPassword?: string; panelPhone?: string; permissions?: string[] };

/**
 * Result of DELETE /v1/publishers/:id.
 *
 * A publisher that owns products, campaigns or financial settlements cannot be
 * removed without destroying sales history, so the endpoint DEACTIVATES it
 * (`status: "closed"`) instead of returning a 500 — `deactivated` tells the
 * panel which of the two happened so it can say so.
 */
export interface PublisherRemoveResult {
  id: string;
  /** true: the publisher had no references and was really deleted. */
  deleted: boolean;
  /** true: it owns history and was only moved to «بسته / غیرفعال». */
  deactivated: boolean;
  /** Set when deactivated. */
  status?: PublisherStatus;
}

export const updatePublisherBodySchema = nullablePartialPublisher
  .extend({
    panelPassword: z.string().optional(),
    panelPhone: z.string().optional(),
    permissions: z.array(z.string()).optional(),
  })
  .transform((v) => keepMeaningfulNulls(v) as UpdatePublisherBody);

// ─── Product ────────────────────────────────────────────────────────────

export const productShippingMethodBodySchema = z.object({
  id: uuid().optional(),
  nameFa: z.string().trim().min(1).max(100),
  carrier: z.string().trim().max(100).nullable().optional(),
  pricingMode: shippingPricingModeEnum,
  baseCostToman: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});
export type ProductShippingMethodBody = z.infer<typeof productShippingMethodBodySchema>;

export const productSchema = z.object({
  id: uuid(),
  slug: slug(),
  publisherId: uuid(),
  titleFa: z.string().min(1),
  titleEn: z.string().optional(),
  sku: z.string().optional(),
  isbn: z.string().optional(),
  barcode: z.string().optional(),
  productType: productTypeEnum,
  status: productStatusEnum,
  priceToman: tomans(),
  originalPriceToman: tomans().optional(),
  minPlayers: z.number().int().optional(),
  maxPlayers: z.number().int().optional(),
  bestPlayerCount: z.string().optional(),
  minPlaytimeMin: z.number().int().optional(),
  maxPlaytimeMin: z.number().int().optional(),
  minAge: z.number().int().optional(),
  complexityWeight: z.number().min(1).max(5).optional(),
  boxLengthMm: z.number().int().optional(),
  boxWidthMm: z.number().int().optional(),
  boxHeightMm: z.number().int().optional(),
  weightGrams: z.number().int().optional(),
  designer: z.string().optional(),
  author: z.string().optional(),
  translator: z.string().optional(),
  language: z.string().optional(),
  releaseYear: z.number().int().optional(),
  bggId: z.number().int().optional(),
  bggRank: z.number().int().optional(),
  rating: z.number().min(0).max(5),
  reviewsCount: z.number().int().nonnegative(),
  shortDescriptionFa: z.string().optional(),
  descriptionFa: z.string().optional(),
  seoTitle: z.string().max(200).nullable().optional(),
  seoDescription: z.string().max(500).nullable().optional(),
  ogImageUrl: z.string().max(1000).nullable().optional(),
  /** Empty = index,follow. `noindex` keeps order-history products out of Google and the sitemap. */
  robots: z.string().max(100).nullable().optional(),
  categories: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  mechanisms: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  featuresFa: z.array(z.string()),
  contentsListFa: z.array(z.string()),
  // URL-ish but not validated as strict URLs — admin forms may paste
  // relative paths (/uploads/x.jpg) or images without a scheme.
  coverUrl: z.string().optional(),
  galleryUrls: z.array(z.string()),
  videoUrl: z.string().optional(),
  installmentSupported: z.boolean(),
  torobPayEnabled: z.boolean().optional(),
  torobPayFeePercent: z.number().min(0).max(100).multipleOf(0.01).nullable().optional(),
  digipayEnabled: z.boolean().optional(),
  digipayFeePercent: z.number().min(0).max(100).multipleOf(0.01).nullable().optional(),
  /**
   * Per-product installment schedule: the Jalaali start date from which a
   * buyer's monthly installments begin, as an ISO instant (00:00 Tehran of the
   * chosen day). null/absent = the default 30-day steps.
   */
  installmentStartAt: timestamptz().nullable().optional(),
  /** Spacing between installments, in Jalaali calendar months (default 1). */
  installmentIntervalMonths: z.number().int().min(1).max(12).optional(),
  paymentPlanIds: z.array(uuid()).optional(),
  targetQuotaCount: z.number().int().optional(),
  minAdvanceDepositPercent: z.number().int().optional(),
  /** Per-product cashback override; null = the global cashback policy rate. */
  cashbackPercent: z.number().int().min(0).max(100).nullable().optional(),
  /** Separate shipment and fee for this product; otherwise use shared order shipping. */
  useCustomShipping: z.boolean().optional(),
  shippingMethods: z.array(productShippingMethodBodySchema).max(20).optional(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type Product = z.infer<typeof productSchema>;

export const createProductBodySchema = productSchema
  .partial()
  .extend({ titleFa: z.string().min(1), publisherId: uuid() });
export type CreateProductBody = z.infer<typeof createProductBodySchema>;

export const updateProductBodySchema = productSchema.partial();
export type UpdateProductBody = z.infer<typeof updateProductBodySchema>;

// ─── Campaign ───────────────────────────────────────────────────────────

export const campaignSchema = z.object({
  id: uuid(),
  slug: slug(),
  publisherId: uuid(),
  productId: uuid(),
  titleFa: z.string().min(1),
  titleEn: z.string().optional(),
  summaryFa: z.string().optional(),
  storyFa: z.string().optional(),
  heroBannerUrl: z.string().url().optional(),
  prototypeUrls: z.array(z.string().url()),
  videoUrl: z.string().url().optional(),
  goalToman: tomans(),
  raisedToman: tomans(),
  basePriceToman: tomans(),
  earlyBirdPriceToman: tomans().optional(),
  earlyBirdLimit: z.number().int().optional(),
  minimumOrder: z.number().int().positive(),
  maximumCapacity: z.number().int().optional(),
  targetQuotaCount: z.number().int().optional(),
  quotaReachedManually: z.boolean().optional(),
  startDate: timestamptz().optional(),
  endDate: timestamptz().optional(),
  estimatedDelivery: timestamptz().optional(),
  status: campaignStatusEnum,
  installmentSupported: z.boolean(),
  minAdvanceDepositPercent: z.number().int().optional(),
  /** Mirror of the linked product's cashback override (read-only here). */
  cashbackPercent: z.number().int().min(0).max(100).nullable().optional(),
  risksFa: z.string().optional(),
  // Storefront copy for the pre-order page — editable from both panels.
  orderingGuideFa: z.string().optional(),
  productionProcessFa: z.string().optional(),
  /** Copy of the production-target card («روند حدنصاب تولید»). */
  productionTargetFa: z.string().optional(),
  termsFa: z.string().max(30000).optional(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type Campaign = z.infer<typeof campaignSchema>;

// ─── Campaign body schemas ──────────────────────────────────────────────

export const campaignTierBodySchema = z.object({
  id: uuid().optional(),
  titleFa: z.string().min(1),
  titleEn: z.string().optional(),
  priceToman: tomans(),
  pledgeAmountToman: tomans().optional(),
  originalPriceToman: tomans().optional(),
  descriptionFa: z.string().optional(),
  includesFa: z.array(z.string()).optional(),
  estimatedDelivery: timestamptz().optional(),
  limitCount: z.number().int().positive().optional(),
  isFeatured: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});
export type CampaignTierBody = z.infer<typeof campaignTierBodySchema>;

export const campaignStretchGoalBodySchema = z.object({
  id: uuid().optional(),
  amountToman: tomans(),
  titleFa: z.string().min(1),
  descriptionFa: z.string().optional(),
  sortOrder: z.number().int().optional(),
});
export type CampaignStretchGoalBody = z.infer<typeof campaignStretchGoalBodySchema>;

export const campaignUpdateBodySchema = z.object({
  id: uuid().optional(),
  titleFa: z.string().min(1),
  contentFa: z.string().optional(),
  imageUrls: z.array(z.string().url().regex(/^https?:\/\//i)).max(12).optional(),
  videoUrl: z.string().url().regex(/^https?:\/\//i).nullable().optional(),
  productionStage: z.enum(["preorders", "design", "production", "quality", "shipping"]).nullable().optional(),
  isBackersOnly: z.boolean().optional(),
  publishedAt: timestamptz().optional(),
});
export type CampaignUpdateBody = z.infer<typeof campaignUpdateBodySchema>;

export const campaignFaqBodySchema = z.object({
  id: uuid().optional(),
  questionFa: z.string().min(1),
  answerFa: z.string().min(1),
  sortOrder: z.number().int().optional(),
});
export type CampaignFaqBody = z.infer<typeof campaignFaqBodySchema>;

export const createCampaignBodySchema = campaignSchema
  .partial()
  .extend({
    titleFa: z.string().min(1),
    slug: slug(),
    publisherId: uuid(),
    productId: uuid(),
    tiers: z.array(campaignTierBodySchema).optional(),
    stretchGoals: z.array(campaignStretchGoalBodySchema).optional(),
    updates: z.array(campaignUpdateBodySchema).optional(),
    faqs: z.array(campaignFaqBodySchema).optional(),
  });
export type CreateCampaignBody = z.infer<typeof createCampaignBodySchema>;

export const updateCampaignBodySchema = campaignSchema
  .partial()
  .omit({ id: true, createdAt: true, updatedAt: true })
  .extend({
    tiers: z.array(campaignTierBodySchema).optional(),
    stretchGoals: z.array(campaignStretchGoalBodySchema).optional(),
    updates: z.array(campaignUpdateBodySchema).optional(),
    faqs: z.array(campaignFaqBodySchema).optional(),
  });
export type UpdateCampaignBody = z.infer<typeof updateCampaignBodySchema>;

// ─── Order ──────────────────────────────────────────────────────────────

export const orderItemAddonSchema = z.object({
  addonId: z.string(),
  titleFa: z.string(),
  priceToman: tomans(),
});
export type OrderItemAddon = z.infer<typeof orderItemAddonSchema>;

// ─── Product addons (افزونه‌ها) ─────────────────────────────────────────

export const productAddonSchema = z.object({
  id: uuid(),
  productId: uuid(),
  titleFa: z.string().min(1),
  description: z.string().optional(),
  priceToman: tomans(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type ProductAddon = z.infer<typeof productAddonSchema>;

export const saveProductAddonBodySchema = productAddonSchema
  .omit({ id: true, productId: true, createdAt: true, updatedAt: true })
  .extend({ titleFa: z.string().min(1, "عنوان افزونه الزامی است") });
export type SaveProductAddonBody = z.infer<typeof saveProductAddonBodySchema>;

/** Addon selector sent by clients: which product addon + how many. */
export const orderItemAddonInputSchema = z.object({
  addonId: uuid(),
  quantity: z.number().int().positive().default(1),
});
export type OrderItemAddonInput = z.infer<typeof orderItemAddonInputSchema>;

/** A purchased addon line stored on an order item. */
export const orderedItemAddonSchema = z.object({
  id: uuid(),
  orderItemId: uuid(),
  addonId: uuid().optional(),
  titleFa: z.string(),
  priceToman: tomans(),
  quantity: z.number().int().positive(),
});
export type OrderedItemAddon = z.infer<typeof orderedItemAddonSchema>;

export const orderItemSchema = z.object({
  id: uuid(),
  productId: uuid(),
  editionId: z.string().nullable().optional(),
  editionName: z.string().nullable().optional(),
  titleFa: z.string().min(1),
  unitPriceToman: tomans(),
  quantity: z.number().int().positive(),
  addonsTotalToman: tomans(),
  lineTotalToman: tomans(),
  installmentPlanId: uuid().optional(),
  /** Shipping method this line was sold with (per-game checkout selection). */
  shippingMethodId: uuid().optional(),
  hasAddons: z.boolean().optional(),
  /** Effective cashback rate (%) this line was sold with; null on legacy rows. */
  cashbackPercent: z.number().int().min(0).max(100).nullable().optional(),
  /**
   * Pre-discount unit price at sale, or null when the line carried no discount.
   * A snapshot: `products.originalPriceToman` stays editable, so a saving claim
   * must be read from here and never from the live product row.
   */
  originalUnitPriceToman: tomans().nullable().optional(),
  addons: z.array(orderItemAddonSchema),
});
export type OrderItem = z.infer<typeof orderItemSchema>;

export const orderSchema = z.object({
  id: uuid(),
  orderNumber: z.string(),
  customerId: uuid(),
  totalItemsToman: tomans(),
  sleevesTotalToman: tomans(),
  discountToman: tomans(),
  shippingFeeToman: tomans(),
  finalPayableToman: tomans(),
  paymentStatus: orderPaymentStatusEnum,
  orderStatus: orderStatusEnum,
  addressId: uuid().optional(),
  recipientName: z.string().optional(),
  recipientPhone: z.string().optional(),
  customerNotes: z.string().optional(),
  internalNotes: z.string().optional(),
  couponCode: z.string().optional(),
  items: z.array(orderItemSchema),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type Order = z.infer<typeof orderSchema>;

// The client never sends prices, titles or discounts — the server resolves
// unit prices from the product / campaign tier and computes any discount from
// the coupon code. Items only identify WHAT is bought (product + optional
// campaign tier / installment plan) and how many.
export const createOrderBodySchema = z.object({
  torobAttribution: z.string().max(1500).optional(),
  paymentMethod: z.enum(["card_to_card", "wallet", "torob_pay", "digipay"]).default("card_to_card"),
  expectedPayableToman: z.number().int().nonnegative().safe().optional(),
  /**
   * Settle the FIRST installment («پیش‌پرداخت») of every plan line from the
   * wallet balance instead of a card-to-card receipt. Later installments are
   * card-to-card only, and a cart with no installment plan must use
   * `paymentMethod: "wallet"` (which settles it in full) instead of this flag.
   */
  walletFirstInstallment: z.boolean().optional(),
  items: z
    .array(
      z.object({
        productId: uuid(),
        campaignId: uuid().optional(),
        campaignTierId: uuid().optional(),
        editionId: z.string().min(1).max(100).optional(),
        quantity: z.number().int().positive(),
        installmentPlanId: uuid().optional(),
        /**
         * Method selected for this product's shipping group. General products
         * share one choice and fee; custom-shipping products pay separately.
         * When omitted, use the order-level `shippingMethodId` fallback.
         */
        shippingMethodId: uuid().optional(),
        addons: z.array(orderItemAddonInputSchema).optional(),
      })
    )
    .min(1),
  addressId: uuid().optional(),
  recipientName: z.string().optional(),
  recipientPhone: z.string().optional(),
  couponCode: z.string().optional(),
  customerNotes: z.string().optional(),
  shippingMethodId: uuid().optional(),
  receiptImageUrl: z.string().optional(),
});
export type CreateOrderBody = z.infer<typeof createOrderBodySchema>;

export const customInstallmentTermsSchema = z.object({
  installmentCount: z.number().int().min(2).max(60),
  advancePercent: z.number().int().min(1).max(99).optional(),
  intervalMonths: z.number().int().min(1).max(12),
});
export type CustomInstallmentTerms = z.infer<typeof customInstallmentTermsSchema>;

/**
 * Panel-created order (admin / publisher) on behalf of a specific customer.
 * Same server-side pricing contract as the storefront checkout, plus the
 * customer the order belongs to and the delivery details the operator typed.
 */
export const createOrderOnBehalfBodySchema = createOrderBodySchema.extend({
  items: z.array(createOrderBodySchema.shape.items.element.extend({
    customInstallmentTerms: customInstallmentTermsSchema.optional(),
  }).refine(
    (item) => !(item.installmentPlanId && item.customInstallmentTerms),
    { path: ["customInstallmentTerms"], message: "برای هر قلم تنها یک طرح اقساطی انتخاب کنید." }
  )).min(1),
  customerId: uuid(),
  /**
   * Settle the order immediately (a counter/phone sale): a succeeded `manual`
   * payment is recorded instead of waiting for a card-to-card receipt. Cannot
   * be combined with per-line installment plans.
   */
  markAsPaid: z.boolean().optional(),
  /**
   * Manual override («ثبت دستی»): allow products that are normally not sellable
   * — out_of_stock and coming_soon («به‌زودی») — to be added to this order. The
   * order is flagged so stock is only moved for lines the warehouse can cover;
   * lines without stock are left untouched instead of failing the whole order.
   */
  allowUnavailable: z.boolean().optional(),
  /**
   * Inline delivery details. When no `addressId` is chosen these are saved as a
   * new address on the customer so the order has a real delivery record.
   */
  recipientName: z.string().max(150).optional(),
  recipientPhone: z.string().max(30).optional(),
  province: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  fullAddress: z.string().max(1000).optional(),
  postalCode: z.string().max(30).optional(),
});
export type CreateOrderOnBehalfBody = z.infer<typeof createOrderOnBehalfBodySchema>;

/**
 * Find (or lazily create) the customer an on-behalf order is for. A NEW
 * customer only needs a mobile number; the panel can also pass a name so the
 * order shows a human name from the start.
 */
export const createOrderCustomerBodySchema = z.object({
  phone: phoneField(),
  displayName: z.string().max(80).optional(),
  fullName: z.string().max(150).optional(),
});
export type CreateOrderCustomerBody = z.infer<typeof createOrderCustomerBodySchema>;

/** One saved address of a customer, as shown when picking a delivery address. */
export interface OrderCustomerAddressOption {
  id: string;
  title?: string | null;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  postalCode?: string | null;
  fullAddress: string;
  isDefault: boolean;
}

/** A customer match returned by the order-creation customer search. */
export interface OrderCustomerOption {
  customerId: string;
  userId: string;
  displayName: string;
  fullName?: string | null;
  phone?: string | null;
  addresses: OrderCustomerAddressOption[];
}

// Admin/publisher: add one line to a PENDING order. Same contract as an item
// of createOrderBodySchema — price/title are resolved server-side.
export const addOrderItemBodySchema = z.object({
  productId: uuid(),
  campaignId: uuid().optional(),
  campaignTierId: uuid().optional(),
  quantity: z.number().int().positive().max(99),
  installmentPlanId: uuid().optional(),
  customInstallmentTerms: customInstallmentTermsSchema.optional(),
  addons: z.array(orderItemAddonInputSchema).optional(),
  unitPriceToman: z.number().int().nonnegative().optional(),
}).refine(
  (item) => !(item.installmentPlanId && item.customInstallmentTerms),
  { path: ["customInstallmentTerms"], message: "برای هر قلم تنها یک طرح اقساطی انتخاب کنید." }
);
export type AddOrderItemBody = z.infer<typeof addOrderItemBodySchema>;

/**
 * Admin/publisher: add an extra line to ONE existing order line — either one of
 * that product's catalog addons (`addonId`) or a bespoke line the operator
 * defines manually (`titleFa` + `priceToman`). It is stored as an
 * `ordered_item_addons` row, so it never becomes a product line of its own, yet
 * still counts toward the line, the order and any pending installments.
 */
export const addOrderExtraBodySchema = z
  .object({
    addonId: uuid().optional(),
    titleFa: z.string().trim().min(1).max(200).optional(),
    priceToman: z.number().int().nonnegative().optional(),
    quantity: z.number().int().positive().max(99).default(1),
  })
  .refine(
    (value) =>
      Boolean(value.addonId) ||
      (Boolean(value.titleFa) && value.priceToman !== undefined),
    {
      message: "افزونه یا عنوان و مبلغ آیتم دستی الزامی است.",
      path: ["titleFa"],
    }
  );
export type AddOrderExtraBody = z.infer<typeof addOrderExtraBodySchema>;

/** Admin/publisher: record a note on the order timeline. */
export const addOrderNoteBodySchema = z.object({
  note: z.string().trim().min(1, "متن یادداشت الزامی است").max(1000),
});
export type AddOrderNoteBody = z.infer<typeof addOrderNoteBodySchema>;

/** Update an existing pending order line: quantity and/or addon selection. */
export const updateOrderItemBodySchema = z.object({
  quantity: z.number().int().positive().max(99).optional(),
  addons: z.array(orderItemAddonInputSchema).optional(),
  installmentPlanId: uuid().optional(),
});
export type UpdateOrderItemBody = z.infer<typeof updateOrderItemBodySchema>;

/** Panel action on an order: advance orderStatus, paymentStatus, or a note. */
export const updateOrderStatusBodySchema = z.object({
  orderStatus: orderStatusEnum.optional(),
  paymentStatus: orderPaymentStatusEnum.optional(),
  internalNote: z.string().max(500).optional(),
});
export type UpdateOrderStatusBody = z.infer<typeof updateOrderStatusBodySchema>;

export const updateOrderBodySchema = z.object({
  recipientName: z.string().optional(),
  recipientPhone: z.string().optional(),
  customerNotes: z.string().optional(),
  internalNotes: z.string().optional(),
  orderStatus: orderStatusEnum.optional(),
  paymentStatus: orderPaymentStatusEnum.optional(),
  province: z.string().optional(),
  city: z.string().optional(),
  fullAddress: z.string().optional(),
  postalCode: z.string().optional(),
  shippingFeeToman: tomans().optional(),
  discountToman: tomans().optional(),
});
export type UpdateOrderBody = z.infer<typeof updateOrderBodySchema>;

/** Admin/manager: adjust order cost (positive or negative) with explanation note */
export const adjustOrderCostBodySchema = z.object({
  amountToman: z.number().int(), // can be negative (discount/addon cancel) or positive (surcharge)
  reason: z.string().min(2, "درج یادداشت یا دلیل الزامی است").max(1000),
  orderItemId: uuid().optional(),
  addonLineId: uuid().optional(),
});
export type AdjustOrderCostBody = z.infer<typeof adjustOrderCostBodySchema>;

// ─── Payment ────────────────────────────────────────────────────────────

export const paymentSchema = z.object({
  id: uuid(),
  orderId: uuid(),
  customerId: uuid(),
  amountToman: tomans(),
  method: paymentMethodEnum,
  status: z.enum([
    "pending",
    "under_review",
    "succeeded",
    "failed",
    "refunded",
    "rejected",
  ]),
  receiptImageUrl: z.string().url().optional(),
  trackingCode: z.string().optional(),
  senderCardLast4: z.string().length(4).optional(),
  referenceId: z.string().optional(),
  reviewedBy: uuid().optional(),
  reviewedAt: timestamptz().optional(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type Payment = z.infer<typeof paymentSchema>;

export const uploadReceiptBodySchema = z.object({
  // Card-to-card requires ONLY a receipt image from the customer.
  receiptImageUrl: z.string().url().min(1, "تصویر رسید الزامی است"),
  // Amount this receipt covers. Defaults to the order's payable amount; a cart
  // that mixes cash and installment lines uploads only its CASH share here
  // (the installment advances are recorded by the installments module).
  amountToman: tomans().optional(),
});
export type UploadReceiptBody = z.infer<typeof uploadReceiptBodySchema>;

export const verifyReceiptBodySchema = z.object({
  action: z.enum(["approve", "reject"]),
  reason: z.string().max(500).optional(),
});
export type VerifyReceiptBody = z.infer<typeof verifyReceiptBodySchema>;

// ─── Installment ────────────────────────────────────────────────────────

export const paymentPlanSchema = z.object({
  cashbackEnabled: z.boolean().default(true),
  id: uuid(),
  slug: slug(),
  nameFa: z.string(),
  installmentCount: z.number().int().positive(),
  // Monthly interest rate (percent) — simple interest over the whole term:
  // total interest = principal × monthlyRate% × installmentCount.
  interestRatePercent: z.number().min(0).max(100),
  // Optional flat fee charged on every installment (tomans).
  fixedFeeToman: tomans().optional(),
  descriptionFa: z.string().optional(),
  isActive: z.boolean(),
});
export type PaymentPlan = z.infer<typeof paymentPlanSchema>;

export const savePaymentPlanBodySchema = z.object({
  cashbackEnabled: z.boolean().optional(),
  slug: slug().optional(),
  nameFa: z.string().min(1, "نام طرح الزامی است"),
  installmentCount: z.number().int().positive().max(60),
  interestRatePercent: z.number().min(0).max(100).default(0),
  fixedFeeToman: tomans().optional(),
  descriptionFa: z.string().optional(),
  isActive: z.boolean().default(true),
});
export type SavePaymentPlanBody = z.infer<typeof savePaymentPlanBodySchema>;

export const paymentInstallmentSchema = z.object({
  id: uuid(),
  paymentPlanId: uuid().optional(),
  orderId: uuid(),
  orderItemId: uuid().optional(),
  installmentNumber: z.number().int().positive(),
  amountToman: tomans(),
  dueAt: timestamptz().optional(),
  dueLabelFa: z.string().optional(),
  status: installmentStatusEnum,
  paidAt: timestamptz().optional(),
  paymentId: uuid().optional(),
});
export type PaymentInstallment = z.infer<typeof paymentInstallmentSchema>;

// ─── Installment body schemas ───────────────────────────────────────────

/** Customer pays an installment with a card-to-card receipt image. */
export const payInstallmentBodySchema = z.object({
  // Card-to-card requires ONLY a receipt image from the customer.
  receiptImageUrl: z.string().url().min(1, "تصویر رسید الزامی است"),
  // Declared ONLY so the service can REFUSE the wallet: an undeclared key is
  // stripped by the validator before the handler runs, which silently turned a
  // wallet attempt into a card-to-card one. Cashback lives in the wallet and
  // must never settle an installment, so the attempt has to fail loudly.
  paymentMethod: z.enum(["card_to_card", "wallet"]).optional(),
});
export type PayInstallmentBody = z.infer<typeof payInstallmentBodySchema>;

/** Panel edit of an installment: amount, due date, or manual paid marking. */
export const updateInstallmentBodySchema = z.object({
  amountToman: tomans().optional(),
  dueAt: z.string().datetime().optional(),
  markPaid: z.boolean().optional(),
});
export type UpdateInstallmentBody = z.infer<typeof updateInstallmentBodySchema>;

/**
 * Panel management of a product's installment timing.
 *
 * `startAt` is the Jalaali start date as an ISO instant (00:00 Tehran); null
 * clears it. Setting it re-anchors the unpaid installments of the product's
 * existing orders, and new orders follow it too.
 */
export const productInstallmentScheduleBodySchema = z.object({
  productId: uuid(),
  startAt: timestamptz().nullable(),
  intervalMonths: z.number().int().min(1).max(12).optional(),
});
export type ProductInstallmentScheduleBody = z.infer<
  typeof productInstallmentScheduleBodySchema
>;

/** Shift a product's unpaid installments by ±N days (spacing preserved). */
export const shiftProductInstallmentsBodySchema = z.object({
  productId: uuid(),
  days: z
    .number()
    .int()
    .min(-3650)
    .max(3650)
    .refine((days) => days !== 0, "تعداد روز باید غیرصفر باشد"),
});
export type ShiftProductInstallmentsBody = z.infer<
  typeof shiftProductInstallmentsBodySchema
>;

// ─── Wallet ─────────────────────────────────────────────────────────────

export const walletTransactionSchema = z.object({
  id: uuid(),
  customerId: uuid(),
  type: walletTxTypeEnum,
  amountToman: tomans(),
  status: z.enum(["pending", "under_review", "succeeded", "failed", "rejected"]),
  titleFa: z.string().optional(),
  receiptImageUrl: z.string().url().optional(),
  trackingCode: z.string().optional(),
  relatedOrderId: uuid().optional(),
  // System rows (cashback) carry the idempotency key of the money event they
  // pay for; admin credits and customer-facing rows leave it empty.
  sourceKey: z.string().optional(),
  createdAt: timestamptz(),
});
export type WalletTransaction = z.infer<typeof walletTransactionSchema>;

/**
 * System cashback policy (the `cashback` key in content settings).
 *
 * `ratePercent` is the DEFAULT rate: a product may override it per product
 * (`product.cashbackPercent`), and a campaign mirrors its product's rate. The
 * rate is applied to the order's GOODS — after any coupon, and deliberately NOT
 * counting the shipping fee or an installment plan's interest and
 * per-installment fees. It is credited to the wallet as the customer's money is
 * approved (per receipt, per installment, or at wallet settlement), so a
 * partially-paid or installment order earns proportionally.
 *
 * `isActive` gates only that DEFAULT: a product with its own
 * `cashbackPercent` is paid at that rate regardless, and the storefront
 * advertises exactly what will be paid.
 *
 * Cashback lands in the wallet, and a wallet balance can only settle a NEW
 * order in full: it can never pay an installment — not one of the order the
 * cashback came from, and not one of any other order.
 */
export const cashbackPolicySchema = z.object({
  ratePercent: z.number().min(0).max(100),
  isActive: z.boolean(),
});
export type CashbackPolicy = z.infer<typeof cashbackPolicySchema>;

/** Wallet balance + recent ledger, as returned by the wallet endpoints. */
export const walletSummarySchema = z.object({
  balanceToman: tomans(),
  blockedToman: tomans(),
  cashbackToman: tomans(),
  cashbackPolicy: cashbackPolicySchema,
  transactions: z.array(walletTransactionSchema),
});
export type WalletSummary = z.infer<typeof walletSummarySchema>;

/**
 * Wallet credit by an admin/finance user. Customers can never top up their own
 * wallet: the only ways money enters a wallet are this admin credit and system
 * cashback, and the balance can only be SPENT on new orders.
 */
export const walletCreditBodySchema = z.object({
  customerId: uuid(),
  amountToman: tomans().min(1, "مبلغ باید بزرگ‌تر از صفر باشد"),
  titleFa: z.string().max(200).optional(),
});
export type WalletCreditBody = z.infer<typeof walletCreditBodySchema>;

/**
 * Wallet DEBIT by an admin/finance user: money a customer should never have had
 * (a mistaken or duplicate credit, a manual correction, a cash settlement paid
 * outside the system). It can only ever REMOVE spendable balance — the service
 * refuses an amount above the current balance, so a wallet never goes negative.
 */
export const walletDebitBodySchema = z.object({
  customerId: uuid(),
  amountToman: tomans().min(1, "مبلغ باید بزرگ‌تر از صفر باشد"),
  titleFa: z.string().max(200).optional(),
});
export type WalletDebitBody = z.infer<typeof walletDebitBodySchema>;

// ─── Customer addresses ────────────────────────────────────────────────

export const customerAddressSchema = z.object({
  id: uuid(),
  customerId: uuid(),
  title: z.string().optional(),
  recipientName: z.string().min(1),
  phone: z.string().min(1),
  province: z.string().min(1),
  city: z.string().min(1),
  postalCode: z.string().min(1),
  fullAddress: z.string().min(1),
  isDefault: z.boolean(),
  createdAt: timestamptz(),
});
export type CustomerAddress = z.infer<typeof customerAddressSchema>;

export const createCustomerAddressBodySchema = z.object({
  title: z.string().max(100).optional(),
  recipientName: z.string().min(1).max(150),
  phone: z.string().min(1).max(30),
  province: z.string().min(1).max(100),
  city: z.string().min(1).max(100),
  postalCode: z.string().min(1).max(30),
  fullAddress: z.string().min(1).max(1000),
  isDefault: z.boolean().optional(),
});
export type CreateCustomerAddressBody = z.infer<typeof createCustomerAddressBodySchema>;

export const updateCustomerAddressBodySchema = createCustomerAddressBodySchema.partial();
export type UpdateCustomerAddressBody = z.infer<typeof updateCustomerAddressBodySchema>;

// ─── CRM ────────────────────────────────────────────────────────────────

export const updateCustomerBodySchema = z.object({
  fullName: z.string().trim().min(1).max(150).optional(),
  displayName: z.string().trim().min(1).max(150).optional(),
  phone: phoneField().optional(),
  email: z.string().trim().email().max(254).nullable().optional(),
  internalNotes: z.string().optional(),
  tags: z.array(z.string()).optional(),
});
export type UpdateCustomerBody = z.infer<typeof updateCustomerBodySchema>;

export const customerSchema = z.object({
  id: uuid(),
  userId: uuid(),
  totalOrders: z.number().int().nonnegative(),
  totalSpentToman: tomans(),
  firstOrderAt: timestamptz().optional(),
  lastOrderAt: timestamptz().optional(),
  outstandingToman: tomans(),
  internalNotes: z.string().optional(),
  tags: z.array(z.string()), // tag slugs
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type Customer = z.infer<typeof customerSchema>;

// ─── Settlement ─────────────────────────────────────────────────────────

export const settlementSchema = z.object({
  id: uuid(),
  publisherId: uuid(),
  periodStart: timestamptz(),
  periodEnd: timestamptz(),
  grossSalesToman: tomans(),
  discountsToman: tomans(),
  refundsToman: tomans(),
  netSalesToman: tomans(),
  publisherShareToman: tomans(),
  storeShareToman: tomans(),
  finalAmountToman: tomans(),
  status: settlementStatusEnum,
  paidAt: timestamptz().optional(),
  transactionId: z.string().optional(),
  notes: z.string().optional(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type Settlement = z.infer<typeof settlementSchema>;

// NOTE: there is deliberately NO create/approve body schema here. Onito has no
// publisher payout flow — the customer transfers card-to-card into the
// publisher's own card and the publisher confirms the receipt — so settlements
// are read-only historical rows (`GET /v1/settlements`).

// ─── Coupon ─────────────────────────────────────────────────────────────

export const couponRestrictionScopeEnum = z.enum([
  "product",
  "category",
  "customer",
  "campaign",
]);
export type CouponRestrictionScope = z.infer<typeof couponRestrictionScopeEnum>;

/**
 * What a coupon may be spent on.
 *
 * A cart line has two independent properties: its KIND — `preorder` for a
 * campaign line, `product` for a ready one — and its PAYMENT — `installment`
 * when a payment plan is attached. A line is eligible when the coupon lists its
 * kind, or when the line pays through a plan and the coupon lists `installment`.
 *
 * The two kinds are exclusive on purpose: `["product"]` is a ready-products
 * code and does NOT cover pre-orders, `["preorder"]` is a pre-order code, and
 * `["installment"]` alone covers every line paid in installments (ready or
 * pre-order). All three (the stored default) means «any line».
 */
export const couponAppliesToEnum = z.enum(["product", "preorder", "installment"]);
export type CouponAppliesTo = z.infer<typeof couponAppliesToEnum>;
export const DEFAULT_COUPON_APPLIES_TO: CouponAppliesTo[] = [
  "product",
  "preorder",
  "installment",
];

export const couponSchema = z.object({
  id: uuid(),
  code: z.string().min(1),
  kind: couponKindEnum,
  value: z.number().positive(),
  minPurchaseToman: tomans().optional(),
  maxDiscountToman: tomans().optional(),
  usageLimit: z.number().int().positive().optional(),
  usageCount: z.number().int().nonnegative(),
  /**
   * Per-buyer cap, independent of the global `usageLimit`: a coupon can be
   * unlimited overall and still allow only N uses per customer.
   */
  perCustomerLimit: z.number().int().positive().optional(),
  /** Which cart lines the coupon may discount (defaults to all three). */
  appliesTo: z.array(couponAppliesToEnum).min(1).optional(),
  startsAt: timestamptz().optional(),
  expiresAt: timestamptz().optional(),
  isActive: z.boolean(),
  createdAt: timestamptz(),
  /**
   * Owning publisher. `null` marks a PUBLIC coupon: only an admin-level caller
   * can create one, and it applies to every publisher's lines. A publisher's
   * own coupons are locked to that publisher's products and campaigns.
   */
  publisherId: uuid().optional(),
  publisher: z
    .object({ id: uuid(), nameFa: z.string() })
    .optional(),
  restrictions: z
    .array(
      z.object({
        scope: couponRestrictionScopeEnum,
        entityId: uuid(),
      })
    )
    .optional(),
});
export type Coupon = z.infer<typeof couponSchema>;

export const couponRestrictionBodySchema = z.object({
  scope: couponRestrictionScopeEnum,
  entityId: uuid(),
});
export type CouponRestrictionBody = z.infer<typeof couponRestrictionBodySchema>;

export const createCouponBodySchema = couponSchema
  .omit({
    id: true,
    usageCount: true,
    isActive: true,
    createdAt: true,
    restrictions: true,
    publisher: true,
  })
  .extend({
    isActive: z.boolean().optional(),
    restrictions: z.array(couponRestrictionBodySchema).optional(),
  });
export type CreateCouponBody = z.infer<typeof createCouponBodySchema>;

export const updateCouponBodySchema = couponSchema
  .omit({ id: true, usageCount: true, createdAt: true, publisher: true })
  .partial()
  .extend({ restrictions: z.array(couponRestrictionBodySchema).optional() });
export type UpdateCouponBody = z.infer<typeof updateCouponBodySchema>;

// Customer-facing pre-check: the store validates a code against its cart and
// shows the server-computed discount before checkout. This is the SAME
// validation the order transaction runs (see CouponsService.applyToOrder) but
// WITHOUT incrementing the usage counter.
export const validateCouponBodySchema = z.object({
  code: z.string().min(1),
  items: z
    .array(
      z.object({
        productId: uuid(),
        campaignId: uuid().optional(),
        // Tier + add-ons travel too: the pre-check prices the cart with the SAME
        // rules as the order transaction (tier price overrides the product
        // price, add-ons are charged once per line), otherwise the shown
        // discount would not be the discount the order applies.
        campaignTierId: uuid().optional(),
        editionId: z.string().min(1).max(100).optional(),
        // The plan does not change the price, but it makes the line an
        // INSTALLMENT line — which decides whether a coupon scoped to
        // installments (or to ready products only) applies to it.
        installmentPlanId: uuid().optional(),
        quantity: z.number().int().positive(),
        addons: z.array(orderItemAddonInputSchema).optional(),
      })
    )
    .min(1),
});
export type ValidateCouponBody = z.infer<typeof validateCouponBodySchema>;

export const validateCouponResultSchema = z.object({
  valid: z.literal(true),
  code: z.string(),
  discountToman: z.number().nonnegative(),
});
export type ValidateCouponResult = z.infer<typeof validateCouponResultSchema>;

// ─── Inventory ──────────────────────────────────────────────────────────

export const inventoryTxKindEnum = z.enum([
  "added",
  "removed",
  "reserved",
  "released",
  "manual",
]);
export type InventoryTxKind = z.infer<typeof inventoryTxKindEnum>;

/** Stock snapshot for a product; availableStock is computed (current − reserved). */
export const inventorySchema = z.object({
  productId: uuid(),
  currentStock: z.number().int().nonnegative(),
  reservedStock: z.number().int().nonnegative(),
  minimumStock: z.number().int().nonnegative(),
  availableStock: z.number().int().nonnegative(),
  updatedAt: timestamptz().optional(),
});
export type Inventory = z.infer<typeof inventorySchema>;

export const inventoryTransactionSchema = z.object({
  id: uuid(),
  productId: uuid(),
  actorId: uuid().optional(),
  kind: inventoryTxKindEnum,
  quantity: z.number().int(),
  reason: z.string().optional(),
  orderId: uuid().optional(),
  createdAt: timestamptz(),
});
export type InventoryTransaction = z.infer<typeof inventoryTransactionSchema>;

/**
 * How `quantity` is interpreted.
 *  - `delta` — a signed change (positive adds stock, negative removes it)
 *  - `set`   — the ABSOLUTE counted stock (انبارگردانی / stocktake), 0 allowed
 */
export const inventoryAdjustModeEnum = z.enum(["delta", "set"]);
export type InventoryAdjustMode = z.infer<typeof inventoryAdjustModeEnum>;

/** Shared validation for one adjustment (single and bulk use the same rules). */
function refineInventoryAdjustment(
  value: {
    quantity?: number;
    mode?: InventoryAdjustMode;
    minimumStock?: number;
  },
  ctx: z.RefinementCtx
) {
  if (value.quantity === undefined && value.minimumStock === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["quantity"],
      message: "مقدار موجودی را وارد کنید.",
    });
  }
  if (value.quantity !== undefined) {
    if (value.mode !== "set" && value.quantity === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantity"],
        message: "مقدار باید غیرصفر باشد",
      });
    }
    if (value.mode === "set" && value.quantity < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantity"],
        message: "موجودی نمی‌تواند منفی باشد",
      });
    }
  }
}

export const adjustInventoryBodySchema = z
  .object({
    // Optional so a panel can update ONLY `minimumStock`. When sent with
    // `mode: "set"` it is the absolute stock, otherwise a signed delta.
    quantity: z.number().int().optional(),
    // Optional (not `.default`) so the inferred type stays optional and a
    // caller that omits it is not forced to pass the default explicitly; the
    // service treats a missing mode as `"delta"`.
    mode: inventoryAdjustModeEnum.optional(),
    reason: z.string().max(500).optional(),
    kind: inventoryTxKindEnum.optional(),
    minimumStock: z.number().int().nonnegative().optional(),
  })
  .superRefine(refineInventoryAdjustment);
export type AdjustInventoryBody = z.infer<typeof adjustInventoryBodySchema>;

/** One line of a bulk inventory edit (several products in one request). */
export const bulkAdjustInventoryItemSchema = z
  .object({
    productId: uuid(),
    quantity: z.number().int().optional(),
    mode: inventoryAdjustModeEnum.optional(),
    minimumStock: z.number().int().nonnegative().optional(),
    reason: z.string().max(500).optional(),
  })
  .superRefine(refineInventoryAdjustment);
export type BulkAdjustInventoryItem = z.infer<typeof bulkAdjustInventoryItemSchema>;

export const bulkAdjustInventoryBodySchema = z.object({
  items: z
    .array(bulkAdjustInventoryItemSchema)
    .min(1, "حداقل یک محصول را انتخاب کنید.")
    .max(200, "حداکثر ۲۰۰ محصول در هر عملیات گروهی قابل ویرایش است."),
});
export type BulkAdjustInventoryBody = z.infer<typeof bulkAdjustInventoryBodySchema>;

// ─── Reports ────────────────────────────────────────────────────────────

export const dateRangeSchema = z.object({
  from: timestamptz(),
  to: timestamptz(),
});
export type DateRange = z.infer<typeof dateRangeSchema>;

export const monthlySalesPointSchema = z.object({
  /** Month key as YYYY-MM (Gregorian), e.g. "2026-09". */
  month: z.string(),
  /** Total sales for the month in tomans. */
  salesToman: tomans(),
  /** Number of paid orders in the month. */
  ordersCount: z.number().int().nonnegative(),
});
export type MonthlySalesPoint = z.infer<typeof monthlySalesPointSchema>;

/** Aggregated installment/collection figures for the dashboards. */
export const installmentStatsSchema = z.object({
  /** Sum of all scheduled installment amounts (paid + outstanding). */
  scheduledToman: tomans(),
  /** Sum of installments marked paid. */
  paidToman: tomans(),
  /** scheduled − paid: what customers still owe. */
  outstandingToman: tomans(),
  /** Outstanding amount whose due date has passed (unpaid + overdue). */
  overdueToman: tomans(),
  paidCount: z.number().int().nonnegative(),
  pendingCount: z.number().int().nonnegative(),
  overdueCount: z.number().int().nonnegative(),
  /** paid / scheduled as a percentage 0..100 (0 when nothing scheduled). */
  collectionRatePercent: z.number().min(0).max(100),
});
export type InstallmentStats = z.infer<typeof installmentStatsSchema>;

/** Cancelled/refunded orders overview (سفارش‌های لغوشده و مرجوعی). */
export const cancelledStatsSchema = z.object({
  /** Orders with orderStatus cancelled or refunded. */
  count: z.number().int().nonnegative(),
  /** Their final payable total — money that did NOT turn into sales. */
  valueToman: tomans(),
  /** Breakdown by order status. */
  cancelledCount: z.number().int().nonnegative(),
  refundedCount: z.number().int().nonnegative(),
});
export type CancelledStats = z.infer<typeof cancelledStatsSchema>;

export const dashboardStatsSchema = z.object({
  salesTodayToman: tomans(),
  salesMonthToman: tomans(),
  salesTotalToman: tomans(),
  /** Sum of every non-cancelled order's total (regardless of payment status). */
  grossOrderTotalToman: tomans(),
  ordersCount: z.number().int().nonnegative(),
  newOrdersCount: z.number().int().nonnegative(),
  paidOrdersCount: z.number().int().nonnegative(),
  /** Non-cancelled orders whose payment has not been received yet
   *  (e.g. installment orders awaiting their first receipt). */
  pendingPaymentOrdersCount: z.number().int().nonnegative(),
  /** Orders with an active installment plan (partially paid). */
  installmentOrdersCount: z.number().int().nonnegative(),
  paymentsSucceeded: z.number().int().nonnegative(),
  paymentsFailed: z.number().int().nonnegative(),
  customersCount: z.number().int().nonnegative(),
  activeProducts: z.number().int().nonnegative(),
  outOfStockProducts: z.number().int().nonnegative(),
  lowStockProducts: z.number().int().nonnegative(),
  activeCampaigns: z.number().int().nonnegative(),
  kickstarterSalesToman: tomans(),
  publishersCount: z.number().int().nonnegative(),
  /** Installment collection overview (اقساط: پرداخت‌شده / باقی‌مانده). */
  installments: installmentStatsSchema,
  /** Cancelled & refunded orders — kept separate so they never inflate sales. */
  cancelled: cancelledStatsSchema,
  /** Last 6 months sales trend (oldest → newest). */
  monthlySales: z.array(monthlySalesPointSchema),
});
export type DashboardStats = z.infer<typeof dashboardStatsSchema>;

// ─── Product sales report (مجموع خرید هر محصول) ────────────────────────

/** Aggregated sales of one product across REAL (non-cancelled) orders.
 *  Every installment order awaiting payment is a real order and counts as a
 *  sale; paid vs pending-payment are broken out so the received money stays
 *  clear. Cancelled/refunded orders are reported separately. */
export const productSalesRowSchema = z.object({
  productId: uuid(),
  titleFa: z.string(),
  titleEn: z.string().optional(),
  coverUrl: z.string().optional(),
  publisherId: uuid().optional(),
  publisherName: z.string().optional(),
  /** Units sold (quantity summed over non-cancelled order items). */
  totalQuantity: z.number().int().nonnegative(),
  /** Units in orders whose payment was received (paid/verified/partially). */
  paidQuantity: z.number().int().nonnegative(),
  /** Units in non-cancelled orders still awaiting payment (اقساطی). */
  pendingQuantity: z.number().int().nonnegative(),
  /** Number of non-cancelled orders containing the product. */
  ordersCount: z.number().int().nonnegative(),
  /** Of those, how many have received payment. */
  paidOrdersCount: z.number().int().nonnegative(),
  /** Of those, how many are still awaiting payment. */
  pendingOrdersCount: z.number().int().nonnegative(),
  /** Distinct orders where at least one unit was bought WITH addons. */
  ordersWithAddons: z.number().int().nonnegative(),
  /** Total addon units sold across all orders (e.g. expansions bought). */
  addonsQuantity: z.number().int().nonnegative(),
  /** Money actually received for this product (paid order lines). */
  salesToman: tomans(),
  /** Money for this product in non-cancelled orders still awaiting payment. */
  pendingToman: tomans(),
  addonsSalesToman: tomans(),
  /** Per-product installment collection stats (paid vs outstanding installments). */
  installments: installmentStatsSchema,
  /** Units ordered of this product that ended in cancelled/refunded orders. */
  cancelledQuantity: z.number().int().nonnegative(),
  /** Distinct cancelled/refunded orders containing the product. */
  cancelledOrdersCount: z.number().int().nonnegative(),
  addonsBreakdown: z
    .array(
      z.object({
        titleFa: z.string(),
        quantity: z.number().int().nonnegative(),
        totalSalesToman: tomans(),
      })
    )
    .optional(),
  customerOrders: z
    .array(
      z.object({
        orderId: uuid(),
        orderNumber: z.string(),
        customerName: z.string(),
        customerPhone: z.string().optional(),
        recipientName: z.string().nullable().optional(),
        recipientPhone: z.string().nullable().optional(),
        province: z.string().nullable().optional(),
        city: z.string().nullable().optional(),
        postalCode: z.string().nullable().optional(),
        fullAddress: z.string().nullable().optional(),
        customerNotes: z.string().nullable().optional(),
        createdAt: timestamptz(),
        quantity: z.number().int(),
        /** Purchased contents for packing labels; scoped to the caller's publisher. */
        orderContents: z.array(z.object({
          titleFa: z.string(),
          quantity: z.number().int(),
          addons: z.array(z.object({ titleFa: z.string(), quantity: z.number().int() })),
        })).optional(),
        lineTotalToman: tomans(),
        orderStatus: z.string(),
        paymentStatus: z.string(),
        addons: z.array(
          z.object({
            titleFa: z.string(),
            quantity: z.number().int(),
            priceToman: tomans(),
          })
        ),
      })
    )
    .optional(),
});
export type ProductSalesRow = z.infer<typeof productSalesRowSchema>;

export const productSalesReportSchema = z.object({
  rows: z.array(productSalesRowSchema),
  totals: z.object({
    totalQuantity: z.number().int().nonnegative(),
    paidQuantity: z.number().int().nonnegative(),
    pendingQuantity: z.number().int().nonnegative(),
    ordersCount: z.number().int().nonnegative(),
    paidOrdersCount: z.number().int().nonnegative(),
    pendingOrdersCount: z.number().int().nonnegative(),
    salesToman: tomans(),
    pendingToman: tomans(),
    addonsQuantity: z.number().int().nonnegative(),
    addonsSalesToman: tomans(),
    /** Sum of every product's installment stats across the whole report. */
    installments: installmentStatsSchema,
    /** Units in cancelled/refunded orders across the whole report (kept out of sales). */
    cancelledQuantity: z.number().int().nonnegative(),
    cancelledOrdersCount: z.number().int().nonnegative(),
  }),
});
export type ProductSalesReport = z.infer<typeof productSalesReportSchema>;

// ─── Cashback report (گزارش کشبک) ─────────────────────────────────────

/**
 * One order's cashback: what was credited as its payments were approved and
 * what was taken back when a payment was refunded or an installment un-settled.
 * `netToman` (granted − reversed) is what the order actually paid out.
 */
export const cashbackOrderRowSchema = z.object({
  orderId: uuid(),
  orderNumber: z.string(),
  customerName: z.string(),
  customerPhone: z.string().optional(),
  /** Σ cashback EVER credited to this order, including grants later taken back. */
  grantedToman: tomans(),
  /** Of the above, the part taken back (the rows now flipped to `rejected`). */
  reversedToman: tomans(),
  /** granted − reversed — what this order's cashback actually cost. */
  netToman: tomans(),
  /** Distinct money events (approved payments / installments) that granted
   *  cashback here, including any that were later revoked. */
  grantsCount: z.number().int().nonnegative(),
  /** The most recent ledger write (grant or reversal) on this order. */
  lastAt: timestamptz(),
  /** active = nothing taken back; partially/fully reversed otherwise. */
  status: z.enum(["active", "partially_reversed", "fully_reversed"]),
});
export type CashbackOrderRow = z.infer<typeof cashbackOrderRowSchema>;

export const cashbackReportSchema = z.object({
  policy: cashbackPolicySchema,
  totals: z.object({
    grantedToman: tomans(),
    /** Every cashback grant ever written (revoked ones included). */
    grantedCount: z.number().int().nonnegative(),
    reversedToman: tomans(),
    /** How many of those grants were taken back. */
    reversedCount: z.number().int().nonnegative(),
    /** granted − reversed: the net cashback the system has handed out. */
    netToman: tomans(),
    /** Distinct orders that ever granted (or reversed) cashback. */
    ordersCount: z.number().int().nonnegative(),
    /**
     * Σ wallets.cashback_toman — the lifetime cashback recorded against
     * customers; must equal `netToman` (a mismatch means the wallet totals and
     * the ledger have drifted apart). Wallets are per-customer, not
     * per-publisher, so this is present only on an unscoped (admin) report.
     */
    creditedToman: tomans().optional(),
    /** Σ wallets.balance_toman — spendable credit, which also holds admin
     *  top-ups, so it is CONTEXT for cashback, not a cashback figure. Also
     *  unscoped-only, for the same reason. */
    walletBalanceToman: tomans().optional(),
  }),
  rows: z.array(cashbackOrderRowSchema),
});
export type CashbackReport = z.infer<typeof cashbackReportSchema>;

// ─── Product reviews (نظرات محصول) ─────────────────────────────────────

/** Moderation state of a review. Only `approved` moves the product rating. */
export const reviewStatusEnum = z.enum(["pending", "approved", "rejected"]);
export type ReviewStatus = z.infer<typeof reviewStatusEnum>;

/** A reply inside a review's thread can be hidden without deleting the thread. */
export const reviewCommentStatusEnum = z.enum(["visible", "hidden"]);
export type ReviewCommentStatus = z.infer<typeof reviewCommentStatusEnum>;

/**
 * Who wrote a review or a reply. `name` is ALWAYS a display name (or a masked
 * phone) — reviews are public, so a raw phone number must never be rendered.
 */
export const reviewAuthorSchema = z.object({
  id: uuid(),
  name: z.string(),
  /** True when the author is staff/moderation (their replies carry a badge). */
  isStaff: z.boolean(),
});
export type ReviewAuthor = z.infer<typeof reviewAuthorSchema>;

/**
 * A reply in a review's discussion. `replies` is nested, so a customer can
 * answer another customer's reply and the storefront can render the whole
 * thread from one payload (the backend caps the depth).
 */
export interface ReviewComment {
  id: string;
  reviewId: string;
  parentId?: string;
  body: string;
  status: ReviewCommentStatus;
  /** The caller wrote it — drives the edit/delete affordances. */
  isMine: boolean;
  author: ReviewAuthor;
  createdAt: string;
  replies: ReviewComment[];
}

export const reviewCommentSchema: z.ZodType<ReviewComment> = z.lazy(() =>
  z.object({
    id: uuid(),
    reviewId: uuid(),
    parentId: uuid().optional(),
    body: z.string(),
    status: reviewCommentStatusEnum,
    isMine: z.boolean(),
    author: reviewAuthorSchema,
    createdAt: timestamptz(),
    replies: z.array(reviewCommentSchema),
  })
);

export const productReviewSchema = z.object({
  id: uuid(),
  productId: uuid(),
  productTitleFa: z.string().optional(),
  productSlug: z.string().optional(),
  rating: z.number().int().min(1).max(5),
  titleFa: z.string().optional(),
  body: z.string(),
  /** What the author liked — rendered as «نقاط قوت» chips. */
  pros: z.array(z.string()),
  /** What the author disliked — rendered as «نقاط ضعف» chips. */
  cons: z.array(z.string()),
  status: reviewStatusEnum,
  rejectionReason: z.string().optional(),
  /** Has a PAID order containing this product (computed by the backend). */
  isVerifiedPurchase: z.boolean(),
  helpfulCount: z.number().int().nonnegative(),
  /** The CALLER already marked it helpful — drives the toggle's state. */
  hasVotedHelpful: z.boolean(),
  isMine: z.boolean(),
  canModerate: z.boolean(),
  author: reviewAuthorSchema,
  comments: z.array(reviewCommentSchema),
  /** Every reply in the thread, nested or not. */
  commentsCount: z.number().int().nonnegative(),
  createdAt: timestamptz(),
  updatedAt: timestamptz(),
});
export type ProductReview = z.infer<typeof productReviewSchema>;

/** The headline numbers above the review list. */
export const reviewSummarySchema = z.object({
  productId: uuid(),
  averageRating: z.number(),
  reviewsCount: z.number().int().nonnegative(),
  /** How many of those are verified purchases (drives the trust line). */
  verifiedCount: z.number().int().nonnegative(),
  /** count[0] = 1 star … count[4] = 5 stars. */
  breakdown: z.array(z.number().int().nonnegative()).length(5),
  /** The caller's own review, if they have one — pre-fills the form. */
  myReview: productReviewSchema.optional(),
});
export type ReviewSummary = z.infer<typeof reviewSummarySchema>;

/** How new reviews are treated; stored in content settings under `reviews`. */
export const reviewPolicySchema = z.object({
  /** false = every new review waits for moderation before it is visible. */
  autoApprove: z.boolean(),
  /** true = only customers with a paid order for the product may review it. */
  requireVerifiedPurchase: z.boolean(),
  /** Max reply levels below a review (1 = replies only, no reply-to-reply). */
  maxReplyDepth: z.number().int().min(1).max(5),
});
export type ReviewPolicy = z.infer<typeof reviewPolicySchema>;

// ─── Review body schemas ────────────────────────────────────────────────

/**
 * A pros/cons chip. Blank entries are ALLOWED on purpose: the review form keeps
 * an empty input row while the user types, so rejecting the whole review because
 * one row is still empty is a terrible trade. The service trims, drops blanks
 * and de-duplicates — see `cleanList` in the reviews service.
 */
const reviewPoint = () => z.string().trim().max(120);

export const createReviewBodySchema = z.object({
  productId: uuid(),
  rating: z.number().int().min(1).max(5),
  titleFa: z.string().trim().max(120).optional(),
  body: z.string().trim().min(10).max(4000),
  pros: z.array(reviewPoint()).max(10).optional(),
  cons: z.array(reviewPoint()).max(10).optional(),
});
export type CreateReviewBody = z.infer<typeof createReviewBodySchema>;

export const updateReviewBodySchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  titleFa: z.string().trim().max(120).optional(),
  body: z.string().trim().min(10).max(4000).optional(),
  pros: z.array(reviewPoint()).max(10).optional(),
  cons: z.array(reviewPoint()).max(10).optional(),
});
export type UpdateReviewBody = z.infer<typeof updateReviewBodySchema>;

export const createReviewCommentBodySchema = z.object({
  body: z.string().trim().min(2).max(2000),
  /** Set to reply to another REPLY; omit to reply to the review itself. */
  parentId: uuid().optional(),
});
export type CreateReviewCommentBody = z.infer<typeof createReviewCommentBodySchema>;

export const moderateReviewBodySchema = z.object({
  status: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(300).optional(),
});
export type ModerateReviewBody = z.infer<typeof moderateReviewBodySchema>;

export const updateReviewCommentStatusBodySchema = z.object({
  status: reviewCommentStatusEnum,
});
export type UpdateReviewCommentStatusBody = z.infer<
  typeof updateReviewCommentStatusBodySchema
>;

// ─── Product installments report (گزارش اقساط یک محصول) ────────────────

export const productInstallmentReportSchema = z.object({
  product: z.object({
    id: uuid(),
    titleFa: z.string(),
    titleEn: z.string().optional(),
    coverUrl: z.string().optional(),
    priceToman: tomans(),
    publisherName: z.string().optional(),
  }),
  /** One row per buyer (real, non-cancelled order line with a plan). */
  rows: z.array(
    z.object({
      orderItemId: uuid(),
      orderId: uuid(),
      orderNumber: z.string(),
      paymentStatus: z.string(),
      orderStatus: z.string(),
      createdAt: timestamptz(),
      customerName: z.string(),
      customerPhone: z.string().optional(),
      // Optional detail columns (address / notes) — hidden by default.
      province: z.string().nullable().optional(),
      city: z.string().nullable().optional(),
      fullAddress: z.string().nullable().optional(),
      postalCode: z.string().nullable().optional(),
      customerNotes: z.string().nullable().optional(),
      quantity: z.number().int().nonnegative(),
      unitPriceToman: tomans(),
      grossToman: tomans(),
      discountToman: tomans(),
      finalToman: tomans(),
      paidToman: tomans(),
      remainingToman: tomans(),
      installmentCount: z.number().int().nonnegative(),
      installmentPlanTitle: z.string().optional(),
      paidInstallmentCount: z.number().int().nonnegative(),
      /** «اقساطی» = the line has a schedule; «نقدی» = bought in full with none. */
      paymentMode: z.enum(["installment", "cash"]),
      /** Per-stage chips: green = paid, white = not paid. */
      stages: z.array(
        z.object({
          id: uuid(),
          installmentNumber: z.number().int(),
          amountToman: tomans(),
          status: z.string(),
          dueAt: timestamptz().nullable().optional(),
          paidAt: timestamptz().nullable().optional(),
          receiptImageUrl: z.string().nullable().optional(),
        })
      ),
      addons: z
        .array(
          z.object({
            titleFa: z.string(),
            quantity: z.number().int(),
            priceToman: tomans(),
          })
        )
        .optional(),
    })
  ),
  totals: z.object({
    buyers: z.number().int().nonnegative(),
    grossToman: tomans(),
    discountToman: tomans(),
    finalToman: tomans(),
    paidToman: tomans(),
    remainingToman: tomans(),
    stagesTotal: z.number().int().nonnegative(),
    stagesPaid: z.number().int().nonnegative(),
    /** Buyers who paid in full with no installment schedule (نقدی). */
    cashBuyers: z.number().int().nonnegative(),
    /** Money received on those cash lines (read from the payment ledger). */
    cashPaidToman: tomans(),
  }),
});
export type ProductInstallmentReport = z.infer<typeof productInstallmentReportSchema>;
export type ProductInstallmentReportRow = ProductInstallmentReport["rows"][number];

// ─── System health ─────────────────────────────────────────────────────

export const systemHealthSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  version: z.string(),
  nodeVersion: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.string(),
  database: z.object({
    status: z.enum(["ok", "unreachable"]),
    latencyMs: z.number().nonnegative(),
    error: z.string().nullable(),
  }),
});
export type SystemHealth = z.infer<typeof systemHealthSchema>;

// ─── Pagination ─────────────────────────────────────────────────────────

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  sort: z.string().default("-createdAt"),
  search: z.string().optional(),
});

export const paginatedResponseSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    data: z.array(item),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  });

// ─── API Envelope ───────────────────────────────────────────────────────

export const successEnvelopeSchema = <T extends z.ZodTypeAny>(data: T) =>
  z.object({
    success: z.literal(true),
    data,
  });

export const errorEnvelopeSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.any().optional(),
  }),
});

// ─── Notifications ──────────────────────────────────────────────────────

export const notificationSchema = z.object({
  id: uuid(),
  userId: uuid(),
  type: z.string(),
  titleFa: z.string().min(1),
  bodyFa: z.string().optional(),
  entityKind: z.string().optional(),
  entityId: uuid().optional(),
  isRead: z.boolean(),
  createdAt: timestamptz(),
});
export type Notification = z.infer<typeof notificationSchema>;

// ─── Audit Log ──────────────────────────────────────────────────────────

export const auditLogEntrySchema = z.object({
  id: uuid(),
  userId: uuid().optional(),
  roleSlug: z.string().optional(),
  action: z.string(),
  entityKind: z.string(),
  entityId: uuid().optional(),
  previousValue: z.any().optional(),
  newValue: z.any().optional(),
  ip: z.string().optional(),
  createdAt: timestamptz(),
});
export type AuditLogEntry = z.infer<typeof auditLogEntrySchema>;

// ─── Content (محتوا: وبلاگ / صفحات / پرسش‌ها / بنرها / تنظیمات) ─────────

export const contentStatusEnum = z.enum(["draft", "published", "archived"]);
export type ContentStatus = z.infer<typeof contentStatusEnum>;

/** Rows exactly as the API returns them (Prisma columns; nullable stays null). */
export const blogPostSchema = z.object({
  id: uuid(),
  slug: z.string(),
  titleFa: z.string(),
  bodyFa: z.string().nullable(),
  coverUrl: z.string().nullable(),
  status: z.string(),
  authorId: uuid().nullable(),
  publishedAt: timestamptz().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  canonicalUrl: z.string().nullable(),
  ogImageUrl: z.string().nullable(),
  robots: z.string().nullable(),
  createdAt: timestamptz(),
});
export type BlogPost = z.infer<typeof blogPostSchema>;

export const pageSchema = z.object({
  id: uuid(),
  slug: z.string(),
  titleFa: z.string(),
  bodyFa: z.string().nullable(),
  status: z.string(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  canonicalUrl: z.string().nullable(),
  ogImageUrl: z.string().nullable(),
  robots: z.string().nullable(),
  updatedAt: timestamptz(),
});
export type Page = z.infer<typeof pageSchema>;

export const faqSchema = z.object({
  id: uuid(),
  questionFa: z.string(),
  answerFa: z.string(),
  sortOrder: z.number().int(),
  isPublished: z.boolean(),
});
export type Faq = z.infer<typeof faqSchema>;

export const bannerSchema = z.object({
  id: uuid(),
  placement: z.string(),
  titleFa: z.string().nullable(),
  imageUrl: z.string().nullable(),
  linkUrl: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
});
export type Banner = z.infer<typeof bannerSchema>;

export const settingSchema = z.object({
  key: z.string(),
  value: z.any(),
  updatedAt: timestamptz(),
});
export type Setting = z.infer<typeof settingSchema>;

/** SEO columns every public page carries (nullable in the DB → optional here). */
const seoFields = {
  seoTitle: z.string().max(200).optional(),
  seoDescription: z.string().max(500).optional(),
  canonicalUrl: z.string().max(500).optional(),
  ogImageUrl: z.string().max(500).optional(),
  robots: z.string().max(100).optional(),
};

export const blogPostBodySchema = z.object({
  slug: slug(),
  titleFa: z.string().min(1).max(300),
  bodyFa: z.string().max(200_000).optional(),
  coverUrl: z.string().max(500).optional(),
  status: contentStatusEnum.default("draft"),
  ...seoFields,
});
export type BlogPostBody = z.infer<typeof blogPostBodySchema>;

export const blogPostUpdateBodySchema = blogPostBodySchema.partial();
export type BlogPostUpdateBody = z.infer<typeof blogPostUpdateBodySchema>;

export const pageBodySchema = z.object({
  slug: slug(),
  titleFa: z.string().min(1).max(300),
  bodyFa: z.string().max(200_000).optional(),
  status: contentStatusEnum.default("draft"),
  ...seoFields,
});
export type PageBody = z.infer<typeof pageBodySchema>;

export const pageUpdateBodySchema = pageBodySchema.partial();

export const faqBodySchema = z.object({
  questionFa: z.string().min(1).max(500),
  answerFa: z.string().min(1).max(20_000),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  isPublished: z.boolean().default(true),
});
export type FaqBody = z.infer<typeof faqBodySchema>;

export const faqUpdateBodySchema = faqBodySchema.partial();

export const bannerBodySchema = z.object({
  placement: z.string().min(1).max(100),
  titleFa: z.string().max(300).optional(),
  imageUrl: z.string().max(500).optional(),
  linkUrl: z.string().max(500).optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export type BannerBody = z.infer<typeof bannerBodySchema>;

export const bannerUpdateBodySchema = bannerBodySchema.partial();

/** `PUT /v1/content/settings/:key` — the whole value is replaced (JSON). */
export const settingValueBodySchema = z.object({
  value: z.any(),
});
export type SettingValueBody = z.infer<typeof settingValueBodySchema>;

export const STOREFRONT_MAINTENANCE_KEY = "storefront_maintenance";
export const STOREFRONT_MAINTENANCE_REASON_MAX_LENGTH = 360;
export const storefrontMaintenanceSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().trim()
    .max(STOREFRONT_MAINTENANCE_REASON_MAX_LENGTH, "دلیل به‌روزرسانی حداکثر ۳۶۰ نویسه باشد.")
    .default(""),
  allowedPhones: z.array(phoneField()).max(100, "حداکثر ۱۰۰ شمارهٔ موبایل وارد کنید.")
    .transform((phones) => [...new Set(phones)]),
});
export type StorefrontMaintenanceSettings = z.infer<typeof storefrontMaintenanceSchema>;

// ─── Approvals (تأیید تغییرات حساس ناشران) ───────────────────────────────

export const approvalRequestSchema = z.object({
  id: uuid(),
  publisherId: uuid(),
  requesterId: uuid(),
  entityKind: z.string(),
  entityId: uuid(),
  proposedChanges: z.record(z.any()),
  status: approvalStatusEnum,
  reviewerId: uuid().optional(),
  reviewNote: z.string().optional(),
  reviewedAt: timestamptz().optional(),
  createdAt: timestamptz(),
});
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>;

/** Publishers may only ask for changes to entities they own; the service checks it. */
export const createApprovalBodySchema = z.object({
  entityKind: z.enum(["Product", "Campaign", "Publisher"]),
  entityId: uuid(),
  proposedChanges: z.record(z.any()),
});
export type CreateApprovalBody = z.infer<typeof createApprovalBodySchema>;

// Approval needs `approvals.review`; approving APPLIES the stored changes.
// Withdrawing is the requester's own move (no staff permission), so it is a
// separate endpoint and a separate shape.
export const reviewApprovalBodySchema = z.object({
  status: z.enum(["approved", "rejected"]),
  reviewNote: z.string().max(2000).optional(),
});
export type ReviewApprovalBody = z.infer<typeof reviewApprovalBodySchema>;

// ─── Board game music: identity and moderation belong to the shared backend ───
const musicHttpsUrl = z.string().trim().max(2048).url().refine(value => {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && url.href.length <= 2048; } catch { return false; }
}, "یک پیوند HTTPS معتبر وارد کنید.").transform(value => { const url = new URL(value); url.hash = ""; return url.href; });
export const suggestMusicBodySchema = z.object({
  gameSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  title: z.string().trim().min(2).max(160),
  audioUrl: musicHttpsUrl,
  credit: z.string().trim().max(160).optional(),
  note: z.string().trim().max(1000).optional(),
}).strict();
export const musicUploadBodySchema = suggestMusicBodySchema.omit({ audioUrl: true }).extend({ id: z.string().uuid() }).strict();
export const voteMusicBodySchema = z.object({ value: z.union([z.literal(-1), z.literal(0), z.literal(1)]) }).strict();
export const moderateMusicBodySchema = z.object({
  status: z.enum(["approved", "rejected"]),
  duration: z.number().int().min(1).max(86400).optional(),
  reason: z.string().trim().min(3).max(500).optional(),
}).strict().superRefine((body, ctx) => {
  if (body.status === "approved" && !body.duration) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["duration"], message: "پیش از تأیید، مدت واقعی فایل را وارد کنید." });
  if (body.status === "rejected" && !body.reason) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "دلیل رد پیشنهاد را بنویسید." });
});
export type SuggestMusicBody = z.infer<typeof suggestMusicBodySchema>;
export type VoteMusicBody = z.infer<typeof voteMusicBodySchema>;
export type ModerateMusicBody = z.infer<typeof moderateMusicBodySchema>;

export * from "./rewards";
