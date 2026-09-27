"use client";

import React, { useState } from "react";
import type { Faq, FaqBody } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa } from "@/lib/format";
import { Badge } from "@/components/ui";
import ContentTab, { type ContentFieldDef } from "./ContentTab";

const FIELDS: ContentFieldDef[] = [
  { key: "questionFa", label: "پرسش", type: "text", required: true, wide: true },
  { key: "answerFa", label: "پاسخ", type: "textarea", required: true, rows: 5, wide: true },
  {
    key: "sortOrder",
    label: "ترتیب نمایش",
    type: "number",
    hint: "عدد کوچک‌تر بالاتر نشان داده می‌شود.",
  },
  { key: "isPublished", label: "نمایش در سایت", type: "boolean" },
];

const EMPTY = { questionFa: "", answerFa: "", sortOrder: "0", isPublished: "true" };

const toBool = (value: string) => value !== "false";

/**
 * پرسش‌های متداول. The list is always sorted by `sortOrder` (the service
 * ignores the sort param here), so the page size stays predictable.
 */
export default function FaqsTab() {
  const { api, me } = useAuth();
  const permissions = me?.permissions ?? [];
  const [isPublished, setIsPublished] = useState("");

  return (
    <ContentTab<Faq, FaqBody>
      noun="پرسش"
      searchPlaceholder="جستجوی پرسش یا پاسخ…"
      extraQuery={{ isPublished: isPublished || undefined }}
      createLabel="پرسش جدید"
      emptyForm={EMPTY}
      fields={FIELDS}
      rowLabel={(row) => row.questionFa}
      can={{
        create: permissions.includes("content.create"),
        update: permissions.includes("content.update"),
        delete: permissions.includes("content.delete"),
      }}
      filterBar={
        <select
          value={isPublished}
          onChange={(e) => setIsPublished(e.target.value)}
          aria-label="فیلتر وضعیت نمایش پرسش"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">همه</option>
          <option value="true">منتشرشده</option>
          <option value="false">منتشرنشده</option>
        </select>
      }
      columns={[
        {
          header: "پرسش",
          className: "max-w-80",
          render: (row) => (
            <>
              <div className="truncate font-medium text-slate-900">{row.questionFa}</div>
              <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                {row.answerFa}
              </div>
            </>
          ),
        },
        {
          header: "ترتیب",
          className: "w-20 text-center tabular-nums text-slate-600",
          render: (row) => formatNumberFa(row.sortOrder),
        },
        {
          header: "وضعیت",
          render: (row) => (
            <Badge tone={row.isPublished ? "green" : "slate"}>
              {row.isPublished ? "منتشرشده" : "پیش‌نویس"}
            </Badge>
          ),
        },
      ]}
      list={(params) => api.content.faqs.list(params)}
      create={(body) => api.content.faqs.create(body)}
      update={(id, body) => api.content.faqs.update(id, body)}
      remove={(id) => api.content.faqs.remove(id)}
      toForm={(row) => ({
        questionFa: row.questionFa ?? "",
        answerFa: row.answerFa ?? "",
        sortOrder: String(row.sortOrder ?? 0),
        isPublished: row.isPublished ? "true" : "false",
      })}
      toBody={(form) => ({
        questionFa: form.questionFa.trim(),
        answerFa: form.answerFa.trim(),
        sortOrder: Number(form.sortOrder) || 0,
        isPublished: toBool(form.isPublished),
      })}
    />
  );
}
