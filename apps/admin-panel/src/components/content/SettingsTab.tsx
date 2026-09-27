"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, AlertTriangle } from "lucide-react";
import type { Setting } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa } from "@/lib/format";
import {
  Spinner,
  ErrorBox,
  EmptyState,
  Modal,
  Field,
  inputCls,
  primaryBtn,
  ghostBtn,
} from "@/components/ui";

/** A compact one-line preview of any JSON value. */
function preview(value: unknown): string {
  const text = JSON.stringify(value);
  if (text === undefined) return "—";
  return text.length > 90 ? `${text.slice(0, 90)}…` : text;
}

/**
 * تنظیمات محتوا — one JSON document per key (`PUT` replaces the whole value,
 * which is why the editor is a JSON textarea rather than a field matrix).
 *
 * Keys are semi-public API: a template reads the storefront by key, so renaming
 * means creating a new row and deleting the old one.
 */
export default function SettingsTab() {
  const { api, me } = useAuth();
  const permissions = me?.permissions ?? [];
  const canWrite = permissions.includes("content.update");
  const canDelete = permissions.includes("content.delete");

  const [rows, setRows] = useState<Setting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  /** null → creating a new key. */
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [valueInput, setValueInput] = useState("{}");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Setting | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.content.settings
      .list()
      .then((res) => {
        if (!cancelled) setRows(res ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "خطا در دریافت تنظیمات");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => load(), [load]);

  function openCreate() {
    setEditingKey(null);
    setKeyInput("");
    setValueInput("{\n  \n}");
    setFormError(null);
    setEditorOpen(true);
  }

  function openEdit(row: Setting) {
    setEditingKey(row.key);
    setKeyInput(row.key);
    setValueInput(JSON.stringify(row.value ?? null, null, 2));
    setFormError(null);
    setEditorOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const key = keyInput.trim();
    if (!key) {
      setFormError("کلید الزامی است.");
      return;
    }
    let parsed: unknown;
    try {
      parsed = valueInput.trim() ? JSON.parse(valueInput) : null;
    } catch {
      setFormError("مقدار باید JSON معتبر باشد.");
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      await api.content.settings.set(key, parsed);
      setEditorOpen(false);
      load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "خطا در ذخیرهٔ تنظیم");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await api.content.settings.remove(deleteTarget.key);
      setDeleteTarget(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در حذف تنظیم");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          هر کلید یک سند JSON است؛ ذخیره، مقدار قبلی را کامل جایگزین می‌کند.
        </p>
        {canWrite ? (
          <button type="button" onClick={openCreate} className={primaryBtn}>
            <Plus className="me-1 h-4 w-4" />
            تنظیم جدید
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
          title="تنظیمی ثبت نشده"
          description={canWrite ? "با «تنظیم جدید» اولین کلید را بسازید." : undefined}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                <th className="px-4 py-3 text-start">کلید</th>
                <th className="px-4 py-3 text-start">مقدار</th>
                <th className="px-4 py-3 text-start">آخرین ویرایش</th>
                <th className="px-4 py-3 text-start"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.key} className="transition-colors hover:bg-slate-50">
                  <td
                    dir="ltr"
                    className="px-4 py-3 text-start font-mono text-xs font-medium text-slate-800"
                  >
                    {row.key}
                  </td>
                  <td
                    dir="ltr"
                    className="max-w-80 truncate px-4 py-3 text-start font-mono text-[11px] text-slate-500"
                  >
                    {preview(row.value)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                    {formatDateFa(row.updatedAt)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      {canWrite ? (
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          ویرایش
                        </button>
                      ) : null}
                      {canDelete ? (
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
      )}

      <Modal
        open={editorOpen}
        onClose={() => !busy && setEditorOpen(false)}
        title={editingKey ? `ویرایش «${editingKey}»` : "تنظیم جدید"}
      >
        <form onSubmit={submit} className="space-y-3">
          <Field label="کلید *">
            <input
              dir="ltr"
              className={inputCls}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="home_sections"
            />
          </Field>
          <Field label="مقدار (JSON)">
            <textarea
              dir="ltr"
              rows={10}
              className={`${inputCls} font-mono text-xs`}
              value={valueInput}
              onChange={(e) => setValueInput(e.target.value)}
              spellCheck={false}
            />
          </Field>
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            مثال: <span dir="ltr">{"{"}&quot;title&quot;:&quot;…&quot;{"}"}</span> یا{" "}
            <span dir="ltr">["a","b"]</span>
          </p>

          {formError ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{formError}</p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              disabled={busy}
              className={ghostBtn}
            >
              انصراف
            </button>
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy ? "در حال ذخیره…" : "ذخیره"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        title="حذف تنظیم"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <p>
              کلید <span dir="ltr" className="font-mono">{deleteTarget?.key}</span> و مقدارش
              برای همیشه حذف می‌شود. اگر قالبی از سایت آن را بخواند، جای خالی می‌ماند.
            </p>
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
