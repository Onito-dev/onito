"use client";

import React, { useState } from "react";
import type { BlogPost, BlogPostBody } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatDateFa, statusMeta, CONTENT_STATUS } from "@/lib/format";
import { Badge } from "@/components/ui";
import ContentTab, { type ContentFieldDef } from "./ContentTab";

const STATUS_OPTIONS = ["", "draft", "published", "archived"];

const FIELDS: ContentFieldDef[] = [
  { key: "titleFa", label: "عنوان فارسی", type: "text", required: true },
  { key: "slug", label: "اسلاگ (شناسهٔ URL)", type: "text", required: true, ltr: true, placeholder: "board-game-guide" },
  {
    key: "status",
    label: "وضعیت",
    type: "select",
    options: STATUS_OPTIONS.filter(Boolean).map((s) => ({
      value: s,
      label: statusMeta(CONTENT_STATUS, s).label,
    })),
  },
  { key: "coverUrl", label: "آدرس تصویر شاخص", type: "text", ltr: true },
  { key: "bodyFa", label: "متن پست", type: "richtext", rows: 8, wide: true },
  { key: "seoTitle", label: "عنوان سئو", type: "text" },
  { key: "seoDescription", label: "توضیح سئو", type: "text" },
];

const EMPTY = {
  slug: "",
  titleFa: "",
  status: "draft",
  coverUrl: "",
  bodyFa: "",
  seoTitle: "",
  seoDescription: "",
};

/**
 * وبلاگ — a post owns its SEO columns and its `publishedAt`; the server stamps
 * that date when the post turns `published` (and clears it back to draft), so
 * the form never sends it.
 */
export default function PostsTab() {
  const { api, me } = useAuth();
  const permissions = me?.permissions ?? [];
  const [status, setStatus] = useState("");

  return (
    <ContentTab<BlogPost, BlogPostBody>
      noun="پست"
      searchPlaceholder="جستجوی عنوان یا اسلاگ…"
      extraQuery={{ status: status || undefined }}
      createLabel="پست جدید"
      emptyForm={EMPTY}
      fields={FIELDS}
      rowLabel={(row) => row.titleFa}
      can={{
        create: permissions.includes("content.create"),
        update: permissions.includes("content.update"),
        delete: permissions.includes("content.delete"),
      }}
      formNote="با انتخاب وضعیت «منتشرشده» تاریخ انتشار خودکار ثبت می‌شود؛ بازگشت به «پیش‌نویس» آن را پاک می‌کند."
      filterBar={
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="فیلتر وضعیت پست"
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
            <>
              <div className="truncate font-medium text-slate-900">{row.titleFa}</div>
              {row.seoTitle ? (
                <div className="mt-0.5 truncate text-[11px] text-slate-400">
                  SEO: {row.seoTitle}
                </div>
              ) : null}
            </>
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
          header: "انتشار",
          className: "whitespace-nowrap text-xs text-slate-500",
          render: (row) => (row.publishedAt ? formatDateFa(row.publishedAt) : "—"),
        },
        {
          header: "ایجاد",
          className: "whitespace-nowrap text-xs text-slate-500",
          render: (row) => formatDateFa(row.createdAt),
        },
      ]}
      list={(params) => api.content.posts.list(params)}
      create={(body) => api.content.posts.create(body)}
      update={(id, body) => api.content.posts.update(id, body)}
      remove={(id) => api.content.posts.remove(id)}
      toForm={(row) => ({
        slug: row.slug ?? "",
        titleFa: row.titleFa ?? "",
        status: row.status ?? "draft",
        coverUrl: row.coverUrl ?? "",
        bodyFa: row.bodyFa ?? "",
        seoTitle: row.seoTitle ?? "",
        seoDescription: row.seoDescription ?? "",
      })}
      toBody={(form) => ({
        slug: form.slug.trim(),
        titleFa: form.titleFa.trim(),
        status: form.status as BlogPostBody["status"],
        coverUrl: form.coverUrl.trim() || undefined,
        bodyFa: form.bodyFa.trim() || undefined,
        seoTitle: form.seoTitle.trim() || undefined,
        seoDescription: form.seoDescription.trim() || undefined,
      })}
    />
  );
}
