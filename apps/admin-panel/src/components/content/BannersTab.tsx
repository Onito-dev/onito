"use client";

import React, { useState } from "react";
import type { Banner, BannerBody } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa } from "@/lib/format";
import { Badge } from "@/components/ui";
import ContentTab, { type ContentFieldDef } from "./ContentTab";

/** Placements the storefront asks for; a staff member can still type a new one. */
const PLACEMENTS = ["home_hero", "home_middle", "campaign_top", "sidebar", "footer"];

const FIELDS: ContentFieldDef[] = [
  {
    key: "placement",
    label: "جایگاه",
    type: "text",
    required: true,
    ltr: true,
    placeholder: "home_hero",
    hint: PLACEMENTS.join(" · "),
  },
  { key: "titleFa", label: "عنوان (اختیاری)", type: "text" },
  { key: "imageUrl", label: "آدرس تصویر", type: "text", ltr: true, wide: true },
  { key: "linkUrl", label: "لینک مقصد", type: "text", ltr: true, wide: true },
  { key: "sortOrder", label: "ترتیب نمایش", type: "number" },
  { key: "isActive", label: "فعال", type: "boolean" },
];

const EMPTY = {
  placement: "home_hero",
  titleFa: "",
  imageUrl: "",
  linkUrl: "",
  sortOrder: "0",
  isActive: "true",
};

/**
 * بنرها. A placement is a free string the storefront queries by, so the filter
 * is a datalist-backed text input rather than a fixed enum.
 */
export default function BannersTab() {
  const { api, me } = useAuth();
  const permissions = me?.permissions ?? [];
  const [placement, setPlacement] = useState("");
  const [isActive, setIsActive] = useState("");

  return (
    <ContentTab<Banner, BannerBody>
      noun="بنر"
      searchPlaceholder="جستجو…"
      extraQuery={{ placement: placement || undefined, isActive: isActive || undefined }}
      createLabel="بنر جدید"
      emptyForm={EMPTY}
      fields={FIELDS}
      rowLabel={(row) => row.titleFa || row.placement}
      can={{
        create: permissions.includes("content.create"),
        update: permissions.includes("content.update"),
        delete: permissions.includes("content.delete"),
      }}
      filterBar={
        <>
          <input
            list="banner-placements"
            dir="ltr"
            value={placement}
            onChange={(e) => setPlacement(e.target.value)}
            placeholder="جایگاه…"
            aria-label="فیلتر جایگاه بنر"
            className="w-40 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
          />
          <datalist id="banner-placements">
            {PLACEMENTS.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <select
            value={isActive}
            onChange={(e) => setIsActive(e.target.value)}
            aria-label="فیلتر وضعیت بنر"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">همه</option>
            <option value="true">فعال</option>
            <option value="false">غیرفعال</option>
          </select>
        </>
      }
      columns={[
        {
          header: "بنر",
          className: "max-w-64",
          render: (row) => (
            <>
              <div className="truncate font-medium text-slate-900">
                {row.titleFa || "—"}
              </div>
              {row.linkUrl ? (
                <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">
                  {row.linkUrl}
                </div>
              ) : null}
            </>
          ),
        },
        {
          header: "جایگاه",
          className: "font-mono text-xs text-slate-500",
          render: (row) => <span dir="ltr">{row.placement}</span>,
        },
        {
          header: "تصویر",
          className: "max-w-40",
          render: (row) =>
            row.imageUrl ? (
              <span dir="ltr" className="block truncate text-[11px] text-slate-400">
                {row.imageUrl}
              </span>
            ) : (
              <span className="text-xs text-slate-300">—</span>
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
            <Badge tone={row.isActive ? "green" : "slate"}>
              {row.isActive ? "فعال" : "غیرفعال"}
            </Badge>
          ),
        },
      ]}
      list={(params) => api.content.banners.list(params)}
      create={(body) => api.content.banners.create(body)}
      update={(id, body) => api.content.banners.update(id, body)}
      remove={(id) => api.content.banners.remove(id)}
      toForm={(row) => ({
        placement: row.placement ?? "",
        titleFa: row.titleFa ?? "",
        imageUrl: row.imageUrl ?? "",
        linkUrl: row.linkUrl ?? "",
        sortOrder: String(row.sortOrder ?? 0),
        isActive: row.isActive ? "true" : "false",
      })}
      toBody={(form) => ({
        placement: form.placement.trim(),
        titleFa: form.titleFa.trim() || undefined,
        imageUrl: form.imageUrl.trim() || undefined,
        linkUrl: form.linkUrl.trim() || undefined,
        sortOrder: Number(form.sortOrder) || 0,
        isActive: form.isActive !== "false",
      })}
    />
  );
}
