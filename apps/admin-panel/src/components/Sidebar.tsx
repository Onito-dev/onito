"use client";

import Link, { useLinkStatus } from "next/link";
import type { LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, createContext, useContext, useState, useCallback } from "react";
import {
  ChevronDown, Bot, Clock3,
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Store,
  Rocket,
  Newspaper,
  Search,
  CreditCard,
  ReceiptText,
  ClipboardList,
  Warehouse,
  MessageSquare,
  Music2,
  CalendarClock,
  Ticket,
  Truck,
  Bell,
  BarChart3,
  Coins,
  Puzzle,
  Settings,
  ShieldCheck,
  History,
  LogIn,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { availableSections } from "@/community/components/community-nav";
import { can } from "@/community/lib/client";
import { NavProgress } from "@/components/ui";

const NAV_ITEMS = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { href: "/products", label: "محصولات", icon: Package },
  { href: "/seo", label: "سئو و محتوا", icon: Search },
  { href: "/campaigns", label: "کمپین‌ها", icon: Rocket },
  { href: "/orders", label: "سفارش‌ها", icon: ShoppingCart },
  { href: "/purchase-list", label: "لیست سفارش بازی", icon: ClipboardList },
  { href: "/payments", label: "پرداخت‌ها", icon: CreditCard },
  { href: "/receipts", label: "بررسی رسیدها", icon: ReceiptText },
  { href: "/inventory", label: "انبار", icon: Warehouse },
  { href: "/music", label: "موسیقی بردگیم", icon: Music2 },
  { href: "/reviews", label: "نظرهای محصولات", icon: MessageSquare },
  { href: "/installments", label: "اقساط", icon: CalendarClock },
  { href: "/payment-plans", label: "طرح‌های اقساطی", icon: Puzzle },
  { href: "/coupons", label: "کدهای تخفیف", icon: Ticket },
  { href: "/shipping", label: "ارسال", icon: Truck },
  { href: "/customers", label: "مشتریان", icon: Users },
  { href: "/publishers", label: "ناشران", icon: Store },
  { href: "/approvals", label: "تأیید تغییرات", icon: ShieldCheck },
  { href: "/content", label: "مدیریت محتوا", icon: Newspaper },
  { href: "/reports/product-sales", label: "گزارش فروش محصولات", icon: BarChart3 },
  { href: "/reports/cashback", label: "گزارش کش‌بک", icon: Coins },
  { href: "/audit-logs", label: "گزارش رویدادها", icon: History },
  { href: "/notifications", label: "اعلان‌ها", icon: Bell },
  { href: "/torob", label: "ترب", icon: Store },
  { href: "/settings", label: "تنظیمات", icon: Settings },
];

const GROUPS = [
  { label: "سفارش و ارسال", paths: ["/orders","/purchase-list","/shipping","/receipts"] },
  { label: "کالا و فروشگاه", paths: ["/products","/inventory","/customers","/publishers","/reviews","/approvals","/torob"] },
  { label: "پرداخت و تخفیف", paths: ["/payments","/installments","/payment-plans","/coupons","/campaigns"] },
  { label: "بازی و جامعه", paths: ["/community","/community/games","/community/bgg","/community/sessions","/community/scoring","/community/shelf","/community/rewards"] },
  { label: "محتوا و سازندگان", paths: ["/content","/seo","/community/articles","/community/creators","/community/studio","/music","/community/music"] },
  { label: "گزارش‌ها", paths: ["/reports/product-sales","/reports/cashback","/audit-logs","/community/audit"] },
  { label: "تنظیمات و سرویس‌ها", paths: ["/community/ai","/products/ai","/community/schedule","/settings","/community/inventory","/notifications"] },
];
type Item = {href:string;label:string;icon:LucideIcon};

type SidebarContextValue = {
  open: boolean;
  setOpen: (v: boolean) => void;
};

const SidebarContext = createContext<SidebarContextValue>({
  open: false,
  setOpen: () => {},
});

export function useMobileNav() {
  return useContext(SidebarContext);
}

/**
 * Renders a nav item's inner content. `useLinkStatus` needs to live under the
 * `<Link>` it reports on, which is why this is a separate component: it shows
 * a spinner the moment navigation starts, so a click is never silent.
 */
function NavItemBody({
  icon: Icon,
  label,
  clicked,
}: {
  icon: LucideIcon;
  label: string;
  clicked: boolean;
}) {
  const { pending } = useLinkStatus();
  const isLoading = pending || clicked;

  return (
    <>
      {isLoading ? (
        <span
          aria-hidden="true"
          className="h-[18px] w-[18px] shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70"
        />
      ) : (
        <Icon className="h-[18px] w-[18px] shrink-0" />
      )}
      <span className={isLoading ? "opacity-70" : undefined}>{label}</span>
    </>
  );
}

function SidebarContent({
  onNavigate,
  pendingHref,
  onNavigateStart,
}: {
  onNavigate?: () => void;
  pendingHref: string | null;
  onNavigateStart: (href: string) => void;
}) {
  const pathname = usePathname();
  const { me, logout } = useAuth();

  const isActive = (href: string) =>
    pathname === href || (href !== "/community" && !(href==="/products" && pathname==="/products/ai") && pathname.startsWith(href + "/"));
  const [query, setQuery] = useState("");
  const active = GROUPS.find(group => group.paths.some(isActive))?.label;
  const [expanded,setExpanded] = useState<string | undefined>(active);
  useEffect(()=>{setExpanded(active);setQuery("");},[active,pathname]);
  const items = new Map<string,Item>(NAV_ITEMS.map(item=>[item.href,item]));
  if(me){
    const user={...me,user:{...me.user,displayName:me.user.displayName||""}};
    for(const entry of availableSections(user)){
      const href=entry.id?"/community/"+entry.id:"/community";
      const names:Record<string,string>={"":"داشبورد جامعه",bgg:"بانک جهانی بازی‌ها",music:"بررسی موسیقی جامعه",audit:"فعالیت مدیران جامعه"};
      items.set(href,{href,label:names[entry.id]||entry.label,icon:entry.icon});
    }
    if(can(user,"community.bgg.manage")){
      if(me.roles.some(role=>role==="admin"||role==="super_admin"))
        items.set("/products/ai",{href:"/products/ai",label:"ساخت محصول با هوش مصنوعی",icon:Package});
      items.set("/community/ai",{href:"/community/ai",label:"هوش مصنوعی و API",icon:Bot});
      items.set("/community/schedule",{href:"/community/schedule",label:"زمان‌بندی و خودکارسازی",icon:Clock3});
    }
  }
  const normalized=(value:string)=>value.toLowerCase().replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/[\s\u200c]/g,"");
  const needle=normalized(query);
  const groups=GROUPS.map(group=>({...group,entries:group.paths.flatMap(path=>{
    const item=items.get(path);
    return item && normalized(group.label+item.label+path).includes(needle)?[item]:[];
  })})).filter(group=>group.entries.length);
  const renderItem=({href,label,icon}:Item)=>{
    const pending=pendingHref===href;
    return <Link key={href} href={href} prefetch={false}
      onClick={()=>{if(pathname!==href)onNavigateStart(href);onNavigate?.();}}
      aria-current={isActive(href)?"page":undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive(href)||pending?"bg-indigo-50 text-indigo-700":"text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
      <NavItemBody icon={icon} label={label} clicked={pending}/>
    </Link>;
  };

  return (
    <>
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-sm font-black text-white">
          O
        </div>
        <div>
          <div className="text-sm font-bold text-slate-900">پنل مدیریت</div>
          <div className="text-[11px] text-slate-400">اونیتو</div>
        </div>
      </div>

      {/* Nav */}
      <div className="px-3 pb-3">
        <input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="جست‌وجو در مدیریت…" aria-label="جست‌وجو در منو"
          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900"/>
      </div>
      <nav aria-label="مدیریت اونیتو" className="flex-1 space-y-1 overflow-y-auto px-3 pb-5">
        {renderItem(NAV_ITEMS[0])}
        {groups.map(({label,entries})=>{
          const shown=!!needle||expanded===label;
          return <div key={label}>
            <button type="button" aria-expanded={shown} onClick={()=>{setQuery("");setExpanded(shown&&!needle?undefined:label);}}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-3 text-sm font-bold hover:bg-slate-50 ${label===active?"text-indigo-700":"text-slate-800"}`}>
              {label}<ChevronDown size={16} className={shown?"rotate-180":""}/>
            </button>
            {shown&&<div className="mr-2 space-y-0.5 border-r border-slate-200 pr-1">{entries.map(renderItem)}</div>}
          </div>;
        })}
        {!groups.length&&needle&&<p role="status" className="p-3 text-xs">بخشی پیدا نشد.</p>}
      </nav>

      {/* User — signed out, this is a sign-in prompt, never a fake identity. */}
      <div className="border-t border-slate-200 p-4">
        {me?.user ? (
          <>
            <div className="mb-3 truncate text-xs font-medium text-slate-700">
              {me.user.displayName || me.user.phone}
              {me.roles?.length ? (
                <span className="mt-0.5 block text-[11px] font-normal text-slate-400">
                  {me.roles.join("، ")}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={logout}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
            >
              <LogOut className="h-4 w-4" />
              خروج از حساب
            </button>
          </>
        ) : (
          <Link
            href="/login"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            <LogIn className="h-4 w-4" />
            وارد شوید
          </Link>
        )}
      </div>
    </>
  );
}

export default function Sidebar() {
  const [open, setOpen] = useState(false);
  const setOpenSafe = useCallback((v: boolean) => setOpen(v), []);
  // Set on click, cleared once the new route commits. Both frames matter: the
  // click gives instant feedback, the pathname change is what ends it.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const startNavigate = useCallback((href: string) => setPendingHref(href), []);

  // Close the drawer and stop the pending state whenever the route changes.
  const pathname = usePathname();
  useEffect(() => {
    setOpen(false);
    setPendingHref(null);
  }, [pathname]);

  // Prevent body scroll while the drawer is open.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <SidebarContext.Provider value={{ open, setOpen: setOpenSafe }}>
      {pendingHref ? <NavProgress /> : null}

      {/* Desktop sidebar (RTL: visually on the right) */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-l border-slate-200 bg-white lg:flex">
        <SidebarContent
          pendingHref={pendingHref}
          onNavigateStart={startNavigate}
        />
      </aside>

      {/* Mobile top bar with hamburger */}
      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-xs font-black text-white">
            O
          </div>
          <span className="text-sm font-bold text-slate-900">پنل مدیریت اونیتو</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="باز کردن منو"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile drawer + overlay */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col border-l border-slate-200 bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute left-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="بستن منو"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent
              pendingHref={pendingHref}
              onNavigateStart={startNavigate}
              onNavigate={() => setOpen(false)}
            />
          </aside>
        </div>
      ) : null}
    </SidebarContext.Provider>
  );
}
