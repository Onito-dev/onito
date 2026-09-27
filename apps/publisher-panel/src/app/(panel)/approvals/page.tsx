"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Undo2, GitCompareArrows, AlertTriangle } from "lucide-react";
import type { ApprovalRequest } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  formatDateFa,
  formatNumberFa,
  PRODUCT_STATUS,
  PRODUCT_TYPE,
  type Tone,
} from "@/lib/format";
import { CAMPAIGN_STATUS } from "@/lib/campaign-format";
import {
  Badge,
  Spinner,
  ErrorBox,
  EmptyState,
  Pagination,
  Modal,
  Field,
  inputCls,
  primaryBtn,
  ghostBtn,
} from "@/components/ui";

type ApprovalRow = ApprovalRequest & {
  reviewer?: { id: string; displayName?: string | null } | null;
  publisher?: { id: string; nameFa: string; slug: string } | null;
};

const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "در انتظار بررسی", tone: "amber" },
  approved: { label: "تأیید و اعمال شد", tone: "green" },
  rejected: { label: "رد شد", tone: "red" },
  withdrawn: { label: "لغو شد", tone: "slate" },
};

const KIND_LABEL: Record<string, string> = {
  Product: "محصول",
  Campaign: "کمپین",
  Publisher: "اطلاعات ناشر",
};

const STATUS_OPTIONS = ["", "pending", "approved", "rejected", "withdrawn"];

const PAGE_SIZE = 10;

// ─── Submittable fields per entity kind ──────────────────────────────────
// Only fields a publisher is trusted to propose: identity/pricing/copy, never
// settlement share, verification or ownership.

type FieldType = "text" | "number" | "textarea" | "boolean" | "select";

interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
}

const selectOptions = (map: Record<string, { label: string }>) =>
  Object.entries(map).map(([value, meta]) => ({ value, label: meta.label }));

const PRODUCT_FIELDS: FieldDef[] = [
  { key: "titleFa", label: "عنوان فارسی", type: "text" },
  { key: "titleEn", label: "عنوان انگلیسی", type: "text" },
  { key: "slug", label: "اسلاگ (شناسهٔ URL)", type: "text" },
  { key: "priceToman", label: "قیمت (تومان)", type: "number" },
  { key: "originalPriceToman", label: "قیمت پیش از تخفیف (تومان)", type: "number" },
  { key: "productType", label: "نوع محصول", type: "select", options: selectOptions(PRODUCT_TYPE) },
  { key: "status", label: "وضعیت", type: "select", options: selectOptions(PRODUCT_STATUS) },
  { key: "shortDescriptionFa", label: "توضیح کوتاه", type: "textarea" },
  { key: "descriptionFa", label: "توضیحات کامل", type: "textarea" },
  { key: "installmentSupported", label: "پشتیبانی از فروش اقساطی", type: "boolean" },
];

const CAMPAIGN_FIELDS: FieldDef[] = [
  { key: "titleFa", label: "عنوان فارسی", type: "text" },
  { key: "titleEn", label: "عنوان انگلیسی", type: "text" },
  { key: "goalToman", label: "هدف مالی (تومان)", type: "number" },
  { key: "basePriceToman", label: "قیمت پایه (تومان)", type: "number" },
  { key: "earlyBirdPriceToman", label: "قیمت پیش‌خرید (تومان)", type: "number" },
  { key: "minimumOrder", label: "حداقل سفارش", type: "number" },
  { key: "maximumCapacity", label: "حداکثر ظرفیت", type: "number" },
  { key: "status", label: "وضعیت", type: "select", options: selectOptions(CAMPAIGN_STATUS) },
  { key: "summaryFa", label: "خلاصه", type: "textarea" },
  { key: "storyFa", label: "داستان کمپین", type: "textarea" },
  { key: "installmentSupported", label: "پشتیبانی از فروش اقساطی", type: "boolean" },
];

const PUBLISHER_FIELDS: FieldDef[] = [
  { key: "nameFa", label: "نام فارسی", type: "text" },
  { key: "nameEn", label: "نام انگلیسی", type: "text" },
  { key: "website", label: "وب‌سایت", type: "text" },
  { key: "city", label: "شهر", type: "text" },
  { key: "foundedYear", label: "سال تأسیس", type: "number" },
  { key: "contactPerson", label: "نام رابط", type: "text" },
  { key: "contactEmail", label: "ایمیل رابط", type: "text" },
  { key: "contactPhone", label: "تلفن رابط", type: "text" },
  { key: "descriptionFa", label: "دربارهٔ ناشر", type: "textarea" },
];

function fieldsFor(kind: string): FieldDef[] {
  if (kind === "Product") return PRODUCT_FIELDS;
  if (kind === "Campaign") return CAMPAIGN_FIELDS;
  return PUBLISHER_FIELDS;
}

/** Input-friendly projection of a current entity value. */
function toInputValue(value: unknown, type: FieldType): string {
  if (value === null || value === undefined) return "";
  if (type === "boolean") return value ? "true" : "false";
  if (type === "number") return String(Number(value));
  return String(value);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "بله" : "خیر";
  if (typeof value === "number") return formatNumberFa(value);
  if (typeof value === "string") return value.trim() === "" ? "(خالی)" : value;
  return String(value);
}

type Resolved =
  | { kind: "found"; label: string; data: Record<string, unknown> }
  | { kind: "missing" }
  | { kind: "error"; message: string };

export default function MyApprovalsPage() {
  const { api, me } = useAuth();

  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);

  const [entities, setEntities] = useState<Record<string, Resolved>>({});

  // ── New request form ──
  const [options, setOptions] = useState<{
    products: { id: string; titleFa: string }[];
    campaigns: { id: string; titleFa: string }[];
  }>({ products: [], campaigns: [] });

  const [formOpen, setFormOpen] = useState(false);
  const [kind, setKind] = useState("Product");
  const [targetId, setTargetId] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [original, setOriginal] = useState<Record<string, string> | null>(null);
  const [targetLoading, setTargetLoading] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.approvals
        .list({ page: targetPage, pageSize: PAGE_SIZE, status: status || undefined })
        .then((res) => {
          const paginated = res as unknown as Paginated<ApprovalRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت درخواست‌ها");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, status]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  // Own entities — the only ones the backend lets a publisher target.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.products.list({ pageSize: 100 }),
      api.campaigns.list({ pageSize: 100 }),
    ])
      .then(([products, campaigns]) => {
        if (cancelled) return;
        const p = products as unknown as Paginated<{ id: string; titleFa: string }>;
        const c = campaigns as unknown as Paginated<{ id: string; titleFa: string }>;
        setOptions((prev) => ({
          ...prev,
          products: p.data ?? [],
          campaigns: c.data ?? [],
        }));
      })
      .catch(() => {
        /* the picker degrades to an empty list; the page still lists requests */
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => {
    let cancelled = false;
    const wanted = rows.filter((row) => !entities[`${row.entityKind}:${row.entityId}`]);
    if (!wanted.length) return;
    Promise.all(
      wanted.map(async (row): Promise<[string, Resolved]> => {
        const key = `${row.entityKind}:${row.entityId}`;
        try {
          const data =
            row.entityKind === "Product"
              ? await api.products.get(row.entityId)
              : row.entityKind === "Campaign"
                ? await api.campaigns.get(row.entityId)
                : null;
          if (!data) {
            return [
              key,
              {
                kind: "found",
                label: row.publisher?.nameFa ?? "اطلاعات ناشر",
                data: {},
              },
            ];
          }
          const record = data as unknown as Record<string, unknown>;
          const label =
            (typeof record.titleFa === "string" && record.titleFa) || row.entityId;
          return [key, { kind: "found", label: String(label), data: record }];
        } catch (err) {
          const message = err instanceof Error ? err.message : "خطا در دریافت مورد";
          const missing = /یافت نشد|not found|404/i.test(message);
          return [key, missing ? { kind: "missing" } : { kind: "error", message }];
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      setEntities((prev) => {
        const next = { ...prev };
        for (const [key, value] of entries) next[key] = value;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, api]);

  function refresh() {
    fetchPage(page);
  }

  async function withdraw(id: string) {
    if (!window.confirm("آیا از لغو این درخواست مطمئن هستید؟")) return;
    setWithdrawingId(id);
    setError(null);
    try {
      await api.approvals.withdraw(id);
      setNotice("درخواست لغو شد.");
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در لغو درخواست");
    } finally {
      setWithdrawingId(null);
    }
  }

  /** Open the form pre-filled with the CURRENT values of the chosen target. */
  async function loadTarget(nextKind: string, nextTargetId: string) {
    const defs = fieldsFor(nextKind);
    setTargetLoading(true);
    setFormError(null);
    try {
      let data: Record<string, unknown> | null = null;
      if (nextKind !== "Publisher") {
        if (!nextTargetId) {
          setForm({});
          setOriginal(null);
          return;
        }
        const entity =
          nextKind === "Product"
            ? await api.products.get(nextTargetId)
            : await api.campaigns.get(nextTargetId);
        data = entity as unknown as Record<string, unknown>;
      }
      const nextForm: Record<string, string> = {};
      for (const def of defs) {
        nextForm[def.key] = data
          ? toInputValue(data[def.key], def.type)
          : def.type === "boolean"
            ? "false"
            : "";
      }
      setForm(nextForm);
      setOriginal(nextForm);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "خطا در دریافت اطلاعات مورد");
      setForm({});
      setOriginal(null);
    } finally {
      setTargetLoading(false);
    }
  }

  function openCreate() {
    const firstKind = "Product";
    setKind(firstKind);
    setTargetId("");
    setForm({});
    setOriginal(null);
    setFormError(null);
    setFormOpen(true);
  }

  function onKindChange(nextKind: string) {
    setKind(nextKind);
    setTargetId("");
    void loadTarget(nextKind, "");
  }

  function onTargetChange(nextTargetId: string) {
    setTargetId(nextTargetId);
    void loadTarget(kind, nextTargetId);
  }

  /** Only the fields the publisher actually touched become the proposal. */
  function buildChanges(): Record<string, unknown> {
    const defs = fieldsFor(kind);
    const changes: Record<string, unknown> = {};
    for (const def of defs) {
      const raw = (form[def.key] ?? "").trim();
      if (original && original[def.key] === (form[def.key] ?? "")) continue;
      if (!original && raw === "") continue; // blank publisher profile field = untouched

      if (def.type === "number") {
        if (raw === "") continue;
        changes[def.key] = Number(raw);
      } else if (def.type === "boolean") {
        changes[def.key] = raw === "true";
      } else if (def.type === "textarea") {
        changes[def.key] = form[def.key] ?? "";
      } else {
        changes[def.key] = raw;
      }
    }
    return changes;
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const entityId = kind === "Publisher" ? me?.publisherId : targetId;
    if (!entityId) {
      setFormError(
        kind === "Publisher"
          ? "حساب شما به ناشری متصل نیست."
          : "انتخاب مورد موردنظر الزامی است."
      );
      return;
    }

    const proposedChanges = buildChanges();
    if (!Object.keys(proposedChanges).length) {
      setFormError("هیچ تغییری نسبت به مقادیر فعلی ثبت نشده است.");
      return;
    }

    setFormBusy(true);
    try {
      await api.approvals.create({
        entityKind: kind as "Product" | "Campaign" | "Publisher",
        entityId,
        proposedChanges,
      });
      setFormOpen(false);
      setNotice("درخواست شما ثبت شد و پس از تأیید، تغییرات اعمال می‌شود.");
      setPage(1);
      fetchPage(1);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "خطا در ثبت درخواست");
    } finally {
      setFormBusy(false);
    }
  }

  const targets =
    kind === "Product" ? options.products : kind === "Campaign" ? options.campaigns : [];
  const changedKeys = Object.keys(buildChanges());
  const defs = fieldsFor(kind);

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">درخواست‌های من</h1>
          <p className="mt-1 text-xs text-slate-500">
            تغییرات پیشنهادی روی محصولات و کمپین‌های شما، پس از تأیید مدیر اعمال می‌شود
          </p>
        </div>
        <button type="button" onClick={openCreate} className={primaryBtn}>
          <Plus className="me-1 h-4 w-4" />
          درخواست تغییر جدید
        </button>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="فیلتر وضعیت درخواست"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-sky-500"
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s ? STATUS_META[s]?.label ?? s : "همه وضعیت‌ها"}
            </option>
          ))}
        </select>
      </div>

      {error ? <ErrorBox message={error} /> : null}
      {notice ? (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="درخواستی ثبت نشده است"
          description="با «درخواست تغییر جدید» اولین پیشنهاد خود را ثبت کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">مورد</th>
                  <th className="px-4 py-3 text-start">نوع</th>
                  <th className="px-4 py-3 text-start">تغییرات</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">یادداشت بررسی</th>
                  <th className="px-4 py-3 text-start">تاریخ</th>
                  <th className="px-4 py-3 text-start"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const meta = STATUS_META[row.status] ?? {
                    label: row.status,
                    tone: "slate" as Tone,
                  };
                  const keys = Object.keys(row.proposedChanges ?? {});
                  const resolved = entities[`${row.entityKind}:${row.entityId}`];
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50">
                      <td className="max-w-56 px-4 py-3">
                        <div className="truncate font-medium text-slate-900">
                          {row.entityKind === "Publisher"
                            ? row.publisher?.nameFa || "اطلاعات ناشر"
                            : resolved?.kind === "found"
                              ? resolved.label
                              : "…"}
                        </div>
                        {resolved?.kind === "missing" ? (
                          <span className="mt-0.5 flex items-center gap-1 text-[11px] text-red-500">
                            <AlertTriangle className="h-3 w-3" />
                            مورد حذف شده است
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={row.entityKind === "Publisher" ? "slate" : "blue"}>
                          {KIND_LABEL[row.entityKind] ?? row.entityKind}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-1">
                          {keys.slice(0, 3).map((key) => {
                            const def = fieldsFor(row.entityKind).find((d) => d.key === key);
                            return (
                              <div key={key} className="text-[11px] text-slate-600">
                                <span className="font-medium">{def?.label ?? key}:</span>{" "}
                                <span className="text-slate-400 line-through">
                                  {formatValue(
                                    resolved?.kind === "found" ? resolved.data[key] : undefined
                                  )}
                                </span>{" "}
                                <span className="text-emerald-700">
                                  {formatValue(
                                    (row.proposedChanges as Record<string, unknown>)[key]
                                  )}
                                </span>
                              </div>
                            );
                          })}
                          {keys.length > 3 ? (
                            <span className="text-[11px] text-slate-400">
                              +{formatNumberFa(keys.length - 3)} فیلد دیگر
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="max-w-48 px-4 py-3 text-[11px] text-slate-500">
                        {row.reviewNote || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDateFa(row.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        {row.status === "pending" ? (
                          <button
                            type="button"
                            disabled={withdrawingId === row.id}
                            onClick={() => withdraw(row.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60"
                          >
                            <Undo2 className="h-3.5 w-3.5" />
                            {withdrawingId === row.id ? "..." : "لغو درخواست"}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} درخواست
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* New request modal */}
      <Modal
        open={formOpen}
        onClose={() => !formBusy && setFormOpen(false)}
        title="درخواست تغییر"
        wide
      >
        <form onSubmit={submitForm} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="نوع مورد *">
              <select
                className={inputCls}
                value={kind}
                onChange={(e) => onKindChange(e.target.value)}
              >
                <option value="Product">محصول</option>
                <option value="Campaign">کمپین</option>
                <option value="Publisher">اطلاعات ناشر</option>
              </select>
            </Field>

            {kind !== "Publisher" ? (
              <Field label="انتخاب مورد *">
                <select
                  className={inputCls}
                  value={targetId}
                  onChange={(e) => onTargetChange(e.target.value)}
                  required
                >
                  <option value="">انتخاب کنید…</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.titleFa}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
          </div>

          {targetLoading ? (
            <div className="flex justify-center py-8">
              <Spinner className="h-6 w-6" />
            </div>
          ) : (
            <>
              <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                <GitCompareArrows className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                فقط فیلدهایی که نسبت به مقدار فعلی تغییر کرده‌اند ارسال می‌شوند؛ بقیه بدون
                تغییر می‌مانند.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                {defs.map((def) =>
                  def.type === "textarea" ? (
                    <div key={def.key} className="sm:col-span-2">
                      <Field label={def.label}>
                        <textarea
                          className={inputCls}
                          rows={3}
                          value={form[def.key] ?? ""}
                          onChange={(e) => setForm({ ...form, [def.key]: e.target.value })}
                        />
                      </Field>
                    </div>
                  ) : def.type === "select" ? (
                    <Field key={def.key} label={def.label}>
                      <select
                        className={inputCls}
                        value={form[def.key] ?? ""}
                        onChange={(e) => setForm({ ...form, [def.key]: e.target.value })}
                      >
                        <option value="">(بدون تغییر)</option>
                        {def.options?.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ) : def.type === "boolean" ? (
                    <Field key={def.key} label={def.label}>
                      <select
                        className={inputCls}
                        value={form[def.key] ?? "false"}
                        onChange={(e) => setForm({ ...form, [def.key]: e.target.value })}
                      >
                        <option value="true">بله</option>
                        <option value="false">خیر</option>
                      </select>
                    </Field>
                  ) : (
                    <Field key={def.key} label={def.label}>
                      <input
                        dir={def.type === "text" && /En|slug|website/.test(def.key) ? "ltr" : undefined}
                        type={def.type === "number" ? "number" : "text"}
                        min={def.type === "number" ? 0 : undefined}
                        className={inputCls}
                        value={form[def.key] ?? ""}
                        onChange={(e) => setForm({ ...form, [def.key]: e.target.value })}
                      />
                    </Field>
                  )
                )}
              </div>

              {changedKeys.length ? (
                <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-700">
                  {formatNumberFa(changedKeys.length)} فیلد برای بررسی ارسال می‌شود.
                </p>
              ) : null}

              {formError ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                  {formError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  disabled={formBusy}
                  className={ghostBtn}
                >
                  انصراف
                </button>
                <button type="submit" disabled={formBusy || targetLoading} className={primaryBtn}>
                  {formBusy ? "در حال ثبت…" : "ثبت درخواست"}
                </button>
              </div>
            </>
          )}
        </form>
      </Modal>
    </div>
  );
}
