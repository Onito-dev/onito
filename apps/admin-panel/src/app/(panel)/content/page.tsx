"use client";

import React, { useState } from "react";
import { FileText, Layout, HelpCircle, Image as ImageIcon, Settings2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ErrorBox } from "@/components/ui";
import PostsTab from "@/components/content/PostsTab";
import PagesTab from "@/components/content/PagesTab";
import FaqsTab from "@/components/content/FaqsTab";
import BannersTab from "@/components/content/BannersTab";
import HeroTab from "@/components/content/HeroTab";
import SettingsTab from "@/components/content/SettingsTab";

const TABS = [
  { key: "posts", label: "وبلاگ", icon: FileText },
  { key: "pages", label: "صفحات", icon: Layout },
  { key: "faqs", label: "پرسش‌های متداول", icon: HelpCircle },
  { key: "hero", label: "هیروی صفحه اصلی", icon: ImageIcon },
  { key: "banners", label: "بنرها", icon: ImageIcon },
  { key: "settings", label: "تنظیمات", icon: Settings2 },
] as const;

type TabKey = (typeof TABS)[number]["key"];

/**
 * مدیریت محتوا — the CMS side of the admin panel. Each tab is a self-contained
 * list/form component; this page only owns the tab state and the permission
 * gate for the whole section (`content.read`).
 */
export default function ContentPage() {
  const { me } = useAuth();
  const permissions = me?.permissions ?? [];
  const [tab, setTab] = useState<TabKey>("posts");

  const canRead = permissions.includes("content.read");
  if (!canRead) {
    return (
      <div className="mx-auto max-w-6xl">
        <h1 className="text-xl font-bold text-slate-900">مدیریت محتوا</h1>
        <div className="mt-4">
          <ErrorBox message="برای دیدن این بخش به مجوز «مشاهدهٔ محتوا» نیاز دارید." />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">مدیریت محتوا</h1>
        <p className="mt-1 text-xs text-slate-500">
          وبلاگ، صفحات ثابت، پرسش‌های متداول، بنرها و تنظیمات کلید/مقدار سایت
        </p>
      </header>

      <nav className="mb-5 flex flex-wrap gap-1 border-b border-slate-200" role="tablist">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === key
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>

      {tab === "posts" ? <PostsTab /> : null}
      {tab === "pages" ? <PagesTab /> : null}
      {tab === "faqs" ? <FaqsTab /> : null}
      {tab === "hero" ? <HeroTab /> : null}
      {tab === "banners" ? <BannersTab /> : null}
      {tab === "settings" ? <SettingsTab /> : null}
    </div>
  );
}
