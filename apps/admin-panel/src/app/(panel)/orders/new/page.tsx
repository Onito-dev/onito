"use client";

import { groupShippingLines } from "@onito/shared-types/shipping";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Plus,
  Trash2,
  Search,
  UserPlus,
  CheckCircle2,
  ShoppingCart,
} from "lucide-react";
import type {
  CreateOrderOnBehalfBody,
  OrderCustomerOption,
  PaymentPlan,
  Product,
  ShippingMethod,
} from "@onito/shared-types";
import { customInstallmentTermsSchema } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatNumberFa, PRODUCT_TYPE } from "@/lib/format";
import {
  Spinner,
  ErrorBox,
  Field,
  inputCls,
  primaryBtn,
  ghostBtn,
  EmptyState,
} from "@/components/ui";

interface Line {
  key: string;
  productId: string;
  titleFa: string;
  /** Storefront availability — used to flag a manual (unavailable) line. */
  productType: string;
  unitPriceToman: number;
  quantity: number;
  installmentSupported: boolean;
  allowedPlanIds: string[];
  installmentPlanId: string;
  customInstallments?: {
    count: string;
    advancePercent: string;
    intervalMonths: string;
  };
}

const CUSTOM_INSTALLMENTS = "custom";
const DEFAULT_CUSTOM_INSTALLMENTS = { count: "3", advancePercent: "", intervalMonths: "1" };

/** True when a product cannot be sold through the normal storefront checkout. */
function isUnavailable(productType: string): boolean {
  return productType === "out_of_stock" || productType === "coming_soon";
}

const EMPTY_ADDRESS = {
  recipientName: "",
  phone: "",
  province: "",
  city: "",
  postalCode: "",
  fullAddress: "",
};

/**
 * Create an order FOR a specific customer (ثبت سفارش جدید برای مشتری).
 *
 * An administrator can choose active products from every publisher, create or
 * select the customer, and record a cash sale or an installment order.
 */
export default function NewOrderPage() {
  const { api, me } = useAuth();
  const router = useRouter();

  const canCreate = Boolean(me?.roles.some(role => ["admin", "super_admin"].includes(role)) ||
    me?.permissions?.includes("orders.create"));

  // ── Customer ────────────────────────────────────────────────────────
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerResults, setCustomerResults] = useState<OrderCustomerOption[]>([]);
  const [customerSearching, setCustomerSearching] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<OrderCustomerOption | null>(null);

  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [newName, setNewName] = useState("");
  const [newCustomerBusy, setNewCustomerBusy] = useState(false);
  const [newCustomerError, setNewCustomerError] = useState<string | null>(null);

  // ── Catalog ─────────────────────────────────────────────────────────
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [addProductId, setAddProductId] = useState("");
  const [addQty, setAddQty] = useState("1");
  const [lines, setLines] = useState<Line[]>([]);

  const [plans, setPlans] = useState<PaymentPlan[]>([]);

  // ── Delivery ────────────────────────────────────────────────────────
  const [addressChoice, setAddressChoice] = useState<string>("new");
  const [newAddress, setNewAddress] = useState({ ...EMPTY_ADDRESS });
  const [shippingMethods, setShippingMethods] = useState<Record<string, ShippingMethod[]>>({});
  const [shippingMethodByGroup, setShippingMethodByGroup] = useState<Record<string, string>>({});
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingError, setShippingError] = useState<string | null>(null);
  const [shippingRetry, setShippingRetry] = useState(0);

  // ── Payment / extras ────────────────────────────────────────────────
  const [payMode, setPayMode] = useState<"receipt" | "paid">("receipt");
  const [coupon, setCoupon] = useState("");
  const [notes, setNotes] = useState("");

  // ── Submit ──────────────────────────────────────────────────────────
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const hasInstallmentLine = lines.some((line) => line.installmentPlanId || line.customInstallments);
  const selectedPayMode = hasInstallmentLine ? "receipt" : payMode;
  const hasUnavailableLine = lines.some((l) => isUnavailable(l.productType));

  // Include every publisher and every catalog page, not only the first 100.
  useEffect(() => {
    let cancelled = false;
    setProductsLoading(true);
    const loadProducts = async () => {
      const all: Product[] = [];
      for (let page = 1; !cancelled; page++) {
        const pag = await api.products.list({ page, pageSize: 100, status: "active" }) as unknown as Paginated<Product>;
        all.push(...(pag.data ?? []));
        if (page >= (pag.totalPages ?? 1)) break;
      }
      // Unavailable products («ناموجود» / «به‌زودی») are kept in the list so an
      // operator can register a manual order for them; submitting such a line
      // sets `allowUnavailable` on the order.
      if (!cancelled) setProducts(all);
    };
    loadProducts()
      .catch((err: unknown) => {
        if (!cancelled)
          setLoadError(err instanceof Error ? err.message : "خطا در دریافت محصولات");
      })
      .finally(() => {
        if (!cancelled) setProductsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  // Load installment plans once.
  useEffect(() => {
    let cancelled = false;
    api.paymentPlans
      .list()
      .then((res) => {
        if (!cancelled) setPlans((res as unknown as PaymentPlan[]).filter((p) => p.isActive));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api]);

  const shippingProductIds = JSON.stringify([...new Set(lines.map(line => line.productId))].sort());
  useEffect(() => {
    let cancelled = false;
    setShippingLoading(true);
    setShippingError(null);
    const ids: string[] = JSON.parse(shippingProductIds);
    Promise.all(ids.map(async id => [id, await api.shipping.methods.public(id)] as const))
      .then(entries => { if (!cancelled) setShippingMethods(Object.fromEntries(entries)); })
      .catch(error => { if (!cancelled) setShippingError(error instanceof Error ? error.message : "خطا در دریافت روش‌های ارسال"); })
      .finally(() => { if (!cancelled) setShippingLoading(false); });
    return () => { cancelled = true; };
  }, [api, shippingProductIds, shippingRetry]);

  const shippingGroups = useMemo(() => groupShippingLines(lines, line => line.productId,
    line => shippingMethods[line.productId] ?? []), [lines, shippingMethods]);
  const shippingKey = (line: Line) => shippingGroups.find(group => group.lines.some(member => member.key === line.key))!.key;
  useEffect(() => {
    setShippingMethodByGroup(previous => {
      const next: Record<string, string> = {};
      for (const group of shippingGroups) {
        const chosen = group.methods.find(method => method.id === previous[group.key]) ?? group.methods[0];
        if (chosen) next[group.key] = chosen.id;
      }
      return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
    });
  }, [shippingGroups]);

  const selectedShipping = (line: Line) => (shippingMethods[line.productId] ?? []).find(method => method.id === shippingMethodByGroup[shippingKey(line)]);

  // Debounced customer search.
  useEffect(() => {
    const q = customerQuery.trim();
    if (q.length < 2) {
      setCustomerResults([]);
      setCustomerSearching(false);
      return;
    }
    let cancelled = false;
    setCustomerSearching(true);
    const t = setTimeout(() => {
      api.orders
        .searchCustomers(q)
        .then((res) => {
          if (!cancelled) setCustomerResults(res.data ?? []);
        })
        .catch(() => {
          if (!cancelled) setCustomerResults([]);
        })
        .finally(() => {
          if (!cancelled) setCustomerSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [api, customerQuery]);

  // Reset the address choice whenever the customer changes.
  useEffect(() => {
    if (!selectedCustomer) {
      setAddressChoice("new");
      return;
    }
    const preferred =
      selectedCustomer.addresses.find((a) => a.isDefault) ?? selectedCustomer.addresses[0];
    setAddressChoice(preferred ? preferred.id : "new");
  }, [selectedCustomer]);

  const pickCustomer = (c: OrderCustomerOption) => {
    setSelectedCustomer(c);
    setCustomerQuery("");
    setCustomerResults([]);
  };

  async function createCustomer() {
    setNewCustomerError(null);
    const phone = newPhone.trim();
    if (!phone) {
      setNewCustomerError("شماره موبایل مشتری را وارد کنید.");
      return;
    }
    setNewCustomerBusy(true);
    try {
      const created = await api.orders.createCustomer({
        phone,
        displayName: newName.trim() || undefined,
        fullName: newName.trim() || undefined,
      });
      pickCustomer(created);
      setShowNewCustomer(false);
      setNewPhone("");
      setNewName("");
    } catch (err) {
      setNewCustomerError(err instanceof Error ? err.message : "خطا در ثبت مشتری");
    } finally {
      setNewCustomerBusy(false);
    }
  }

  function addLine() {
    if (!addProductId) return;
    const product = products.find((p) => p.id === addProductId);
    if (!product) return;
    const qty = Math.max(1, Number(addQty) || 1);
    setLines((prev) => {
      const existing = prev.find((l) => l.productId === product.id && !l.installmentPlanId && !l.customInstallments);
      if (existing) {
        return prev.map((l) =>
          l === existing ? { ...l, quantity: Math.min(99, l.quantity + qty) } : l
        );
      }
      return [
        ...prev,
        {
          key: `${product.id}-${Date.now()}`,
          productId: product.id,
          titleFa: product.titleFa,
          productType: product.productType,
          unitPriceToman: Number(product.priceToman) || 0,
          quantity: qty,
          installmentSupported: Boolean(product.installmentSupported),
          allowedPlanIds: product.paymentPlanIds ?? [],
          installmentPlanId: "",
        },
      ];
    });
    setAddProductId("");
    setAddQty("1");
  }

  const plansForLine = (line: Line) =>
    line.allowedPlanIds.length > 0
      ? plans.filter((p) => line.allowedPlanIds.includes(p.id))
      : plans;

  function chooseInstallmentPlan(lineKey: string, value: string) {
    const isCustom = value === CUSTOM_INSTALLMENTS;
    if (value) setPayMode("receipt");
    setLines((previous) => previous.map((line) => line.key === lineKey ? {
      ...line,
      installmentPlanId: isCustom ? "" : value,
      customInstallments: isCustom ? DEFAULT_CUSTOM_INSTALLMENTS : undefined,
    } : line));
  }

  function updateCustomInstallments(lineKey: string, field: keyof typeof DEFAULT_CUSTOM_INSTALLMENTS, value: string) {
    setLines((previous) => previous.map((line) => line.key === lineKey && line.customInstallments ? {
      ...line,
      customInstallments: { ...line.customInstallments, [field]: value },
    } : line));
  }

  const estimatedTotal = useMemo(() => {
    const items = lines.reduce((sum, l) => sum + l.unitPriceToman * l.quantity, 0);
    const fee = shippingGroups.reduce((sum, group) => {
      const method = group.methods.find(candidate => candidate.id === shippingMethodByGroup[group.key]);
      return sum + (method?.pricingMode === "fixed" ? Number(method.baseCostToman) || 0 : 0);
    }, 0);
    return items + fee;
  }, [lines, shippingGroups, shippingMethodByGroup]);

  async function submit() {
    if (submitting || !canCreate) return;
    setSubmitError(null);
    if (!selectedCustomer) {
      setSubmitError("ابتدا مشتری را انتخاب کنید.");
      return;
    }
    if (lines.length === 0) {
      setSubmitError("حداقل یک محصول به سفارش اضافه کنید.");
      return;
    }
    if (shippingLoading || shippingError || lines.some(line => !selectedShipping(line))) {
      setSubmitError(shippingError || "برای هر محصول روش ارسال را انتخاب کنید.");
      return;
    }
    if (addressChoice === "new") {
      if (
        !newAddress.recipientName.trim() ||
        !newAddress.phone.trim() ||
        !newAddress.province.trim() ||
        !newAddress.city.trim() ||
        !newAddress.postalCode.trim() ||
        !newAddress.fullAddress.trim()
      ) {
        setSubmitError("اطلاعات کامل آدرس تحویل (نام گیرنده، تلفن، استان، شهر، کدپستی و نشانی) را وارد کنید.");
        return;
      }
    }

    const items: CreateOrderOnBehalfBody["items"] = [];
    for (const line of lines) {
      const item: CreateOrderOnBehalfBody["items"][number] = {
        productId: line.productId,
        quantity: line.quantity,
        shippingMethodId: shippingMethodByGroup[shippingKey(line)],
      };
      if (line.installmentPlanId) item.installmentPlanId = line.installmentPlanId;
      if (line.customInstallments) {
        const { count, advancePercent, intervalMonths } = line.customInstallments;
        const terms = customInstallmentTermsSchema.safeParse({
          installmentCount: Number(count),
          advancePercent: advancePercent === "" ? undefined : Number(advancePercent),
          intervalMonths: Number(intervalMonths),
        });
        if (!terms.success) {
          setSubmitError(`شرایط اقساط «${line.titleFa}» را بررسی کنید. تعداد پرداخت‌ها ۲ تا ۶۰، درصد پیش‌پرداخت ۱ تا ۹۹ و فاصلهٔ سررسیدها ۱ تا ۱۲ ماه است.`);
          return;
        }
        item.customInstallmentTerms = terms.data;
      }
      items.push(item);
    }

    const body: CreateOrderOnBehalfBody = {
      customerId: selectedCustomer.customerId,
      items,
      // Manual override: let the backend accept lines the storefront cannot sell.
      ...(hasUnavailableLine ? { allowUnavailable: true } : {}),
      paymentMethod: "card_to_card",
      ...(selectedPayMode === "paid" ? { markAsPaid: true } : {}),
      ...(addressChoice !== "new"
        ? { addressId: addressChoice }
        : {
            recipientName: newAddress.recipientName.trim(),
            recipientPhone: newAddress.phone.trim(),
            province: newAddress.province.trim(),
            city: newAddress.city.trim(),
            postalCode: newAddress.postalCode.trim(),
            fullAddress: newAddress.fullAddress.trim(),
          }),
      ...(coupon.trim() ? { couponCode: coupon.trim() } : {}),
      ...(notes.trim() ? { customerNotes: notes.trim() } : {}),
    };

    setSubmitting(true);
    try {
      const created = await api.orders.createOnBehalf(body);
      router.push(`/orders/${created.id}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "خطا در ثبت سفارش");
    } finally {
      setSubmitting(false);
    }
  }

  if (me && !canCreate) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorBox message="شما دسترسی «ثبت سفارش جدید» را ندارید." />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-6">
        <Link
          href="/orders"
          className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          بازگشت به سفارش‌ها
        </Link>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <ShoppingCart className="h-5 w-5 text-sky-600" />
          ثبت سفارش جدید
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          مشتری، محصولات ناشران، نحوه پرداخت و نشانی تحویل را انتخاب کنید.
        </p>
      </header>

      {loadError ? (
        <div className="mb-4">
          <ErrorBox message={loadError} />
        </div>
      ) : null}

      {/* ── Customer ── */}
      <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">۱. مشتری</h2>

        {selectedCustomer ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5">
            <div className="flex items-center gap-2 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              <span className="font-medium">
                {selectedCustomer.displayName || selectedCustomer.fullName || "مشتری"}
              </span>
              {selectedCustomer.phone ? (
                <span dir="ltr" className="text-xs text-emerald-700">
                  {selectedCustomer.phone}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setSelectedCustomer(null)}
              className="text-xs font-medium text-emerald-700 hover:underline"
            >
              تغییر مشتری
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                placeholder="جستجوی مشتری با نام یا شماره موبایل…"
                className={`${inputCls} pe-9`}
              />
            </div>

            {customerSearching ? (
              <div className="flex justify-center py-4">
                <Spinner className="h-5 w-5" />
              </div>
            ) : customerResults.length > 0 ? (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                {customerResults.map((c) => (
                  <li key={c.customerId}>
                    <button
                      type="button"
                      onClick={() => pickCustomer(c)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-start text-sm transition-colors hover:bg-slate-50"
                    >
                      <span className="font-medium text-slate-800">
                        {c.displayName || c.fullName || "بدون نام"}
                      </span>
                      {c.phone ? (
                        <span dir="ltr" className="text-xs text-slate-400">
                          {c.phone}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : customerQuery.trim().length >= 2 ? (
              <p className="text-xs text-slate-400">مشتری‌ای یافت نشد.</p>
            ) : null}

            <div className="border-t border-slate-100 pt-3">
              {!showNewCustomer ? (
                <button
                  type="button"
                  onClick={() => setShowNewCustomer(true)}
                  className={ghostBtn}
                >
                  <UserPlus className="me-1 h-4 w-4" />
                  افزودن مشتری جدید
                </button>
              ) : (
                <div className="space-y-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="شماره موبایل *">
                      <input
                        dir="ltr"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder="09123456789"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="نام و نام خانوادگی">
                      <input
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="اختیاری"
                        className={inputCls}
                      />
                    </Field>
                  </div>
                  {newCustomerError ? <ErrorBox message={newCustomerError} /> : null}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewCustomer(false)}
                      className={ghostBtn}
                    >
                      انصراف
                    </button>
                    <button
                      type="button"
                      disabled={newCustomerBusy}
                      onClick={createCustomer}
                      className={primaryBtn}
                    >
                      {newCustomerBusy ? "در حال ثبت…" : "ثبت مشتری"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ── Items ── */}
      <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">۲. اقلام سفارش</h2>
        <p className="mb-3 text-[11px] text-slate-500">
          می‌توانید بازی‌های «ناموجود» یا «به‌زودی» را هم برای ثبت سفارش دستی انتخاب کنید. برای
          این اقلام موجودی انبار تغییر نمی‌کند.
        </p>

        {productsLoading ? (
          <div className="flex justify-center py-6">
            <Spinner className="h-6 w-6" />
          </div>
        ) : products.length === 0 ? (
          <EmptyState title="محصول فعالی ندارید" description="برای ثبت سفارش ابتدا یک محصول فعال بسازید." />
        ) : (
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-3">
            <div className="min-w-56 flex-1">
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                انتخاب محصول
              </label>
              <select
                aria-label="انتخاب محصول"
                value={addProductId}
                onChange={(e) => setAddProductId(e.target.value)}
                className={inputCls}
              >
                <option value="">انتخاب محصول…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.titleFa} — {formatToman(Number(p.priceToman))}
                    {isUnavailable(p.productType)
                      ? ` (${PRODUCT_TYPE[p.productType]?.label ?? "ناموجود"})`
                      : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-20">
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">تعداد</label>
              <input
                type="number"
                min={1}
                max={99}
                value={addQty}
                onChange={(e) => setAddQty(e.target.value)}
                aria-label="تعداد"
                className={`${inputCls} text-center tabular-nums`}
              />
            </div>
            <button
              type="button"
              disabled={!addProductId}
              onClick={addLine}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              افزودن
            </button>
          </div>
        )}

        {lines.length > 0 ? (
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-3 py-2.5 text-start">محصول</th>
                  <th className="px-3 py-2.5 text-start">قیمت واحد</th>
                  <th className="px-3 py-2.5 text-start">تعداد</th>
                  <th className="px-3 py-2.5 text-start">طرح اقساطی</th>
                  <th className="px-3 py-2.5 text-start">جمع</th>
                  <th className="px-3 py-2.5 text-start"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line) => (
                  <tr key={line.key}>
                    <td className="px-3 py-2.5 font-medium text-slate-800">
                      {line.titleFa}
                      {isUnavailable(line.productType) ? (
                        <span className="ms-2 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          {PRODUCT_TYPE[line.productType]?.label ?? "ناموجود"}
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600">
                      {formatToman(line.unitPriceToman)}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={line.quantity}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.key === line.key
                                ? { ...l, quantity: Math.max(1, Math.min(99, Number(e.target.value) || 1)) }
                                : l
                            )
                          )
                        }
                        aria-label="تعداد"
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-center text-xs tabular-nums outline-none focus:border-sky-500"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        aria-label={`طرح اقساطی ${line.titleFa}`}
                        value={line.customInstallments ? CUSTOM_INSTALLMENTS : line.installmentPlanId}
                        onChange={(event) => chooseInstallmentPlan(line.key, event.target.value)}
                        className={`${inputCls} min-w-36`}
                      >
                        <option value="">پرداخت یکجا</option>
                        {line.installmentSupported && plansForLine(line).map((plan) => (
                          <option key={plan.id} value={plan.id}>
                            {plan.nameFa} ({formatNumberFa(plan.installmentCount)} قسط)
                          </option>
                        ))}
                        <option value={CUSTOM_INSTALLMENTS}>اقساط سفارشی</option>
                      </select>
                      {line.customInstallments && (
                        <div className="mt-2 space-y-2">
                          <Field label="تعداد پرداخت‌ها (با پیش‌پرداخت)">
                            <input type="number" min={2} max={60} step={1} className={inputCls}
                              aria-label={`تعداد پرداخت‌های ${line.titleFa}`}
                              value={line.customInstallments.count}
                              onChange={(event) => updateCustomInstallments(line.key, "count", event.target.value)} />
                          </Field>
                          <Field label="پیش‌پرداخت (درصد)">
                            <input type="number" min={1} max={99} step={1} className={inputCls}
                              aria-label={`درصد پیش‌پرداخت ${line.titleFa}`}
                              placeholder="سهم برابر"
                              value={line.customInstallments.advancePercent}
                              onChange={(event) => updateCustomInstallments(line.key, "advancePercent", event.target.value)} />
                          </Field>
                          <Field label="فاصلهٔ سررسیدها (ماه شمسی)">
                            <input type="number" min={1} max={12} step={1} className={inputCls}
                              aria-label={`فاصلهٔ سررسیدهای ${line.titleFa}`}
                              value={line.customInstallments.intervalMonths}
                              onChange={(event) => updateCustomInstallments(line.key, "intervalMonths", event.target.value)} />
                          </Field>
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums font-medium text-slate-900">
                      {formatToman(line.unitPriceToman * line.quantity)}
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                        className="rounded-lg p-1.5 text-rose-500 transition-colors hover:bg-rose-50"
                        aria-label="حذف قلم"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {/* ── Delivery ── */}
      <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">۳. آدرس تحویل و ارسال</h2>

        {selectedCustomer && selectedCustomer.addresses.length > 0 ? (
          <div className="mb-3 space-y-2">
            {selectedCustomer.addresses.map((a) => (
              <label
                key={a.id}
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                  addressChoice === a.id
                    ? "border-sky-500 bg-sky-50"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="address"
                  checked={addressChoice === a.id}
                  onChange={() => setAddressChoice(a.id)}
                  className="mt-1 accent-sky-600"
                />
                <span className="text-slate-700">
                  <span className="font-medium">{a.recipientName}</span>
                  {a.isDefault ? (
                    <span className="ms-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                      پیش‌فرض
                    </span>
                  ) : null}
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {a.province}، {a.city} — {a.fullAddress}
                  </span>
                </span>
              </label>
            ))}
            <label
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                addressChoice === "new"
                  ? "border-sky-500 bg-sky-50"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="address"
                checked={addressChoice === "new"}
                onChange={() => setAddressChoice("new")}
                className="accent-sky-600"
              />
              آدرس جدید
            </label>
          </div>
        ) : null}

        {addressChoice === "new" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="نام گیرنده *">
              <input
                value={newAddress.recipientName}
                onChange={(e) => setNewAddress((s) => ({ ...s, recipientName: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="تلفن گیرنده *">
              <input
                dir="ltr"
                value={newAddress.phone}
                onChange={(e) => setNewAddress((s) => ({ ...s, phone: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="استان *">
              <input
                value={newAddress.province}
                onChange={(e) => setNewAddress((s) => ({ ...s, province: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="شهر *">
              <input
                value={newAddress.city}
                onChange={(e) => setNewAddress((s) => ({ ...s, city: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="کدپستی *">
              <input
                dir="ltr"
                value={newAddress.postalCode}
                onChange={(e) => setNewAddress((s) => ({ ...s, postalCode: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="نشانی کامل *">
                <textarea
                  rows={2}
                  value={newAddress.fullAddress}
                  onChange={(e) => setNewAddress((s) => ({ ...s, fullAddress: e.target.value }))}
                  className={inputCls}
                />
              </Field>
            </div>
          </div>
        ) : null}

        <div className="mt-3 space-y-3">
          <p className="text-xs leading-6 text-slate-500">محصولات عادی یک روش و یک هزینه ارسال مشترک دارند. فقط محصولات با تیک ارسال جداگانه، هزینه مستقل دارند.</p>
          {shippingLoading && <p className="text-xs text-slate-500">در حال دریافت روش‌های ارسال…</p>}
          {shippingError && <div role="alert" className="text-sm text-red-600">
            <p>{shippingError}</p>
            <button type="button" className="mt-1 underline" onClick={() => setShippingRetry(value => value + 1)}>تلاش دوباره</button>
          </div>}
          {shippingGroups.map(group => <Field key={group.key} label={group.separate ? `ارسال جداگانه — ${group.lines[0].titleFa} *` : "ارسال مشترک محصولات *"}>
            <select aria-label={group.separate ? `ارسال جداگانه ${group.lines[0].titleFa}` : "ارسال مشترک محصولات"} value={shippingMethodByGroup[group.key] ?? ""}
              disabled={shippingLoading || Boolean(shippingError)}
              onChange={event => setShippingMethodByGroup(previous => ({ ...previous, [group.key]: event.target.value }))}
              className={inputCls}>
              <option value="">انتخاب روش ارسال…</option>
              {group.methods.map(method => <option key={method.id} value={method.id}>
                {method.nameFa} — {method.pricingMode === "free" ? "رایگان" : method.pricingMode === "recipient_pays" ? "پس‌کرایه" : formatToman(Number(method.baseCostToman))}
              </option>)}
            </select>
            {!shippingLoading && !shippingError && !group.methods.length &&
              <p role="alert" className="mt-1 text-xs text-red-600">برای این محصول روش ارسال فعالی وجود ندارد.</p>}
          </Field>)}
        </div>
      </section>

      {/* ── Payment & extras ── */}
      <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">۴. پرداخت</h2>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setPayMode("receipt")}
            className={`rounded-xl border px-3 py-2.5 text-start transition-colors ${
              selectedPayMode === "receipt"
                ? "border-violet-500 bg-violet-50 ring-1 ring-violet-200"
                : "border-slate-200 bg-white hover:bg-slate-50"
            }`}
          >
            <span className="block text-sm font-semibold text-slate-800">
              کارت‌به‌کارت (در انتظار رسید)
            </span>
            <span className="mt-0.5 block text-[11px] text-slate-500">
              مشتری بعداً رسید پرداخت را بارگذاری می‌کند.
            </span>
          </button>
          <button
            type="button"
            disabled={hasInstallmentLine}
            onClick={() => setPayMode("paid")}
            className={`rounded-xl border px-3 py-2.5 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              selectedPayMode === "paid"
                ? "border-violet-500 bg-violet-50 ring-1 ring-violet-200"
                : "border-slate-200 bg-white hover:bg-slate-50"
            }`}
          >
            <span className="block text-sm font-semibold text-slate-800">
              ثبت به‌عنوان پرداخت‌شده (تسویه دستی)
            </span>
            <span className="mt-0.5 block text-[11px] text-slate-500">
              برای فروش حضوری/تلفنی؛ سفارش مستقیماً پرداخت‌شده ثبت می‌شود.
            </span>
          </button>
        </div>
        {hasInstallmentLine ? (
          <p className="mt-2 text-[11px] text-amber-600">
            سفارش اقساطی به‌صورت پرداخت‌شده ثبت نمی‌شود؛ پس از دریافت پیش‌پرداخت آن را تأیید کنید.
          </p>
        ) : null}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="کد تخفیف (اختیاری)">
            <input
              dir="ltr"
              value={coupon}
              onChange={(e) => setCoupon(e.target.value)}
              placeholder="مثلاً SUMMER10"
              className={inputCls}
            />
          </Field>
          <Field label="یادداشت مشتری (اختیاری)">
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>
      </section>

      {/* ── Summary ── */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between text-sm">
          <span className="text-slate-500">جمع اقلام</span>
          <span className="tabular-nums text-slate-800">
            {formatToman(lines.reduce((s, l) => s + l.unitPriceToman * l.quantity, 0))}
          </span>
        </div>
        <div className="mb-3 flex items-center justify-between border-t border-slate-100 pt-3 text-sm font-bold text-slate-900">
          <span>برآورد مبلغ نهایی (با ارسال)</span>
          <span className="tabular-nums">{formatToman(estimatedTotal)}</span>
        </div>
        <p className="mb-3 text-[11px] text-slate-400">
          مبلغ نهایی توسط سرور محاسبه می‌شود؛ تخفیف کد و هزینه ارسال دقیق ممکن است با این برآورد
          اندکی تفاوت داشته باشد.
        </p>

        {submitError ? <ErrorBox message={submitError} /> : null}

        <div className="mt-3 flex justify-end gap-2">
          <Link href="/orders" className={ghostBtn}>
            انصراف
          </Link>
          <button
            type="button"
            disabled={submitting || !canCreate}
            onClick={submit}
            className={primaryBtn}
          >
            {submitting ? "در حال ثبت…" : "ثبت سفارش"}
          </button>
        </div>
      </section>
    </div>
  );
}
