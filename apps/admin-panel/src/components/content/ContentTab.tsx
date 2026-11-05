"use client";

import { RichTextEditor } from '@onito/rich-text/editor';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Plus, Pencil, Trash2, AlertTriangle } from "lucide-react";
import type { Paginated } from "@onito/api-client";
import { formatNumberFa } from "@/lib/format";
import {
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

export type ContentFieldType = "text" | "textarea" | "richtext" | "number" | "select" | "boolean";

export interface ContentFieldDef {
  key: string;
  label: string;
  type: ContentFieldType;
  required?: boolean;
  /** Latin input (slug/URL) — rendered LTR. */
  ltr?: boolean;
  options?: { value: string; label: string }[];
  rows?: number;
  placeholder?: string;
  hint?: string;
  /** Render across both grid columns (long text). */
  wide?: boolean;
}

export interface ContentColumn<Row> {
  header: string;
  render: (row: Row) => React.ReactNode;
  className?: string;
  headClassName?: string;
}

interface ContentTabProps<Row extends { id: string }, Body> {
  /** Singular noun for labels/messages, e.g. «پست». */
  noun: string;
  searchPlaceholder: string;
  /** Extra query params for the list call (filters). Memoize or inline — the
   *  component keys its cache on the serialized value. */
  extraQuery?: Record<string, unknown>;
  /** Filter UI; the parent owns the state feeding `extraQuery`. */
  filterBar?: React.ReactNode;
  columns: ContentColumn<Row>[];
  fields: ContentFieldDef[];
  emptyForm: Record<string, string>;
  list: (params: Record<string, unknown>) => Promise<unknown>;
  create: (body: Body) => Promise<unknown>;
  update: (id: string, body: Body) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  /** Row → raw string values for the form inputs. */
  toForm: (row: Row) => Record<string, string>;
  /** Raw form values → request body (drop untouched optionals here). */
  toBody: (form: Record<string, string>, editing: Row | null) => Body;
  createLabel: string;
  /** Row title shown in the edit modal + delete confirmation. */
  rowLabel: (row: Row) => string;
  can: { create: boolean; update: boolean; delete: boolean };
  /** Shown above the form (e.g. «انتشار خودکار ثبت میشود»). */
  formNote?: string;
}

const PAGE_SIZE = 10;

/**
 * One CMS entity (posts / pages / faqs / banners) as a list + form + delete.
 *
 * The five content types differ only in their fields, filters and request
 * shapes, so the mechanics live here once: pagination, search, the create/edit
 * modal and the delete confirmation. Every request goes through the owning
 * `api.content.*` method, so the permission checks on the server stay the only
 * source of truth (the `can` flags only hide buttons).
 */
export default function ContentTab<Row extends { id: string }, Body>({
  noun,
  searchPlaceholder,
  extraQuery,
  filterBar,
  columns,
  fields,
  emptyForm,
  list,
  create,
  update,
  remove,
  toForm,
  toBody,
  createLabel,
  rowLabel,
  can,
  formNote,
}: ContentTabProps<Row, Body>) {
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<Row[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Record<string, string>>(emptyForm);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Callbacks are recreated by the parent on every render; keeping them in a
  // ref means the fetch effect depends only on the query itself (page/search/
  // filters) instead of refetching on every render.
  const fns = useRef({ list, create, update, remove, toForm, toBody });
  fns.current = { list, create, update, remove, toForm, toBody };

  const extraKey = JSON.stringify(extraQuery ?? {});
  const extra = useMemo(
    () => JSON.parse(extraKey) as Record<string, unknown>,
    [extraKey]
  );

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      fns.current
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: appliedSearch || undefined,
          ...extra,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<Row>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : `خطا در دریافت ${noun}`);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    // `extra` is derived from `extraKey`, so the serialized form is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appliedSearch, extraKey, noun]
  );

  // A changed filter must send the viewer back to page 1 — staying on page 3
  // of a narrower result set would show an empty table.
  useEffect(() => {
    setPage(1);
  }, [extraKey]);

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(row: Row) {
    setEditing(row);
    setForm({ ...emptyForm, ...fns.current.toForm(row) });
    setFormError(null);
    setFormOpen(true);
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    const missing = fields.find(
      (f) => f.required && !(form[f.key] ?? "").trim()
    );
    if (missing) {
      setFormError(`${missing.label} الزامی است.`);
      return;
    }
    setFormBusy(true);
    setFormError(null);
    try {
      const body = fns.current.toBody(form, editing);
      if (editing) await fns.current.update(editing.id, body as Body);
      else await fns.current.create(body as Body);
      setFormOpen(false);
      fetchPage(page);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : `خطا در ذخیرهٔ ${noun}`);
    } finally {
      setFormBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await fns.current.remove(deleteTarget.id);
      setDeleteTarget(null);
      fetchPage(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : `خطا در حذف ${noun}`);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </form>

        {filterBar}

        {can.create ? (
          <button type="button" onClick={openCreate} className={primaryBtn}>
            <Plus className="me-1 h-4 w-4" />
            {createLabel}
          </button>
        ) : null}
      </div>

      {error ? <ErrorBox message={error} /> : null}

      {loading ? (
        <div className="flex justify-center py-20">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title={`${noun}ی یافت نشد`}
          description={can.create ? `با «${createLabel}» اولین مورد را بسازید.` : undefined}
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  {columns.map((col) => (
                    <th
                      key={col.header}
                      className={`px-4 py-3 text-start ${col.headClassName ?? ""}`}
                    >
                      {col.header}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-start"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    {columns.map((col) => (
                      <td
                        key={col.header}
                        className={`px-4 py-3 ${col.className ?? ""}`}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {can.update ? (
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            ویرایش
                          </button>
                        ) : null}
                        {can.delete ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            حذف
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} {noun}
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      <Modal
        open={formOpen}
        onClose={() => !formBusy && setFormOpen(false)}
        title={editing ? `ویرایش «${rowLabel(editing)}»` : createLabel}
        wide
      >
        <form onSubmit={submitForm} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((field) => {
              const value = form[field.key] ?? "";
              const setValue = (v: string) =>
                setForm((prev) => ({ ...prev, [field.key]: v }));

              const control =
                field.type === "richtext" ? (
                  <RichTextEditor label={field.label} value={value} onChange={setValue} disabled={formBusy} />
                ) : field.type === "textarea" ? (
                  <textarea
                    className={inputCls}
                    rows={field.rows ?? 4}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder={field.placeholder}
                  />
                ) : field.type === "select" ? (
                  <select
                    className={inputCls}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  >
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "boolean" ? (
                  <select
                    className={inputCls}
                    value={value || "true"}
                    onChange={(e) => setValue(e.target.value)}
                  >
                    <option value="true">بله</option>
                    <option value="false">خیر</option>
                  </select>
                ) : (
                  <input
                    dir={field.ltr ? "ltr" : undefined}
                    type={field.type === "number" ? "number" : "text"}
                    min={field.type === "number" ? 0 : undefined}
                    className={inputCls}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder={field.placeholder}
                  />
                );

              return (
                <div key={field.key} className={field.wide ? "sm:col-span-2" : ""}>
                  {field.type === 'richtext' ? <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-600">{field.label}{field.required ? ' *' : ''}</p>
                    {control}
                  </div> : <Field label={`${field.label}${field.required ? " *" : ""}`}>
                    {control}
                  </Field>}
                  {field.hint ? (
                    <p className="mt-1 text-[11px] text-slate-400">{field.hint}</p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {formNote ? (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              {formNote}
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
            <button type="submit" disabled={formBusy} className={primaryBtn}>
              {formBusy ? "در حال ذخیره…" : editing ? "ذخیرهٔ تغییرات" : createLabel}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        title={`حذف ${noun}`}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <p>«{deleteTarget ? rowLabel(deleteTarget) : ""}» برای همیشه حذف می‌شود.</p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteBusy}
              className={ghostBtn}
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={deleteBusy}
              className="inline-flex items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
            >
              {deleteBusy ? "در حال حذف…" : "حذف کن"}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
