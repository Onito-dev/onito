"use client";

import React, { useState } from "react";
import type { Page, PageBody } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, statusMeta, CONTENT_STATUS } from "@/lib/format";
import { Badge } from "@/components/ui";
import ContentTab, { type ContentFieldDef } from "./ContentTab";

const STATUS_OPTIONS = ["", "draft", "published", "archived"];

const FIELDS: ContentFieldDef[] = [
  { key: "titleFa", label: "عنوان صفحه", type: "text", required: true },
  { key: "slug", label: "اسلاگ (شناسهٔ URL)", type: "text", required: true, ltr: true, placeholder: "about-us" },
  {
    key: "status",
    label: "وضعیت",
    type: "select",
    options: STATUS_OPTIONS.filter(Boolean).map((s) => ({
      value: s,
      label: statusMeta(CONTENT_STATUS, s).label,
    })),
  },
  { key: "bodyFa", label: "متن صفحه", type: "richtext", rows: 10, wide: true },
  { key: "seoTitle", label: "عنوان سئو", type: "text" },
  { key: "seoDescription", label: "توضیح سئو", type: "text" },
];

const EMPTY = {
  slug: "",
  titleFa: "",
  status: "draft",
  bodyFa: "",
  seoTitle: "",
  seoDescription: "",
};

/**
 * صفحات ثابت (دربارهٔ ما، قوانین، تماس…). Unlike a blog post, a page carries no
 * `publishedAt` column — its visibility is purely `status`, so the form has
 * nothing extra to explain.
 */
export default function PagesTab() {
  const { api, me } = useAuth();
  const permissions = me?.permissions ?? [];
  const [status, setStatus] = useState("");

  return (
    <ContentTab<Page, PageBody>
      noun="صفحه"
      searchPlaceholder="جستجوی عنوان یا اسلاگ…"
      extraQuery={{ status: status || undefined }}
      createLabel="صفحهٔ جدید"
      emptyForm={EMPTY}
      fields={FIELDS}
      rowLabel={(row) => row.titleFa}
      can={{
        create: permissions.includes("content.create"),
        update: permissions.includes("content.update"),
        delete: permissions.includes("content.delete"),
      }}
      filterBar={
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="فیلتر وضعیت صفحه"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s ? statusMeta(CONTENT_STATUS, s).label : "همه وضعیت‌ها"}
            </option>
          ))}
        </select>
      }
      columns={[
        {
          header: "عنوان",
          className: "max-w-64",
          render: (row) => (
            <div className="truncate font-medium text-slate-900">{row.titleFa}</div>
          ),
        },
        {
          header: "اسلاگ",
          className: "font-mono text-xs text-slate-500",
          render: (row) => <span dir="ltr">{row.slug}</span>,
        },
        {
          header: "وضعیت",
          render: (row) => {
            const meta = statusMeta(CONTENT_STATUS, row.status);
            return <Badge tone={meta.tone}>{meta.label}</Badge>;
          },
        },
        {
          header: "آخرین ویرایش",
          className: "whitespace-nowrap text-xs text-slate-500",
          render: (row) => formatDateFa(row.updatedAt),
        },
      ]}
      list={(params) => api.content.pages.list(params)}
      create={(body) => api.content.pages.create(body)}
      update={(id, body) => api.content.pages.update(id, body)}
      remove={(id) => api.content.pages.remove(id)}
      toForm={(row) => ({
        slug: row.slug ?? "",
        titleFa: row.titleFa ?? "",
        status: row.status ?? "draft",
        bodyFa: row.bodyFa ?? "",
        seoTitle: row.seoTitle ?? "",
        seoDescription: row.seoDescription ?? "",
      })}
      toBody={(form) => ({
        slug: form.slug.trim(),
        titleFa: form.titleFa.trim(),
        status: form.status as PageBody["status"],
        bodyFa: form.bodyFa.trim() || undefined,
        seoTitle: form.seoTitle.trim() || undefined,
        seoDescription: form.seoDescription.trim() || undefined,
      })}
    />
  );
}
