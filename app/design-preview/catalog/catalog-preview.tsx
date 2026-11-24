'use client';

import { useRef, useState, type CSSProperties } from 'react';
import { StorefrontLink as Link, useStorefrontRouter, useStorefrontBase } from '../live/storefront-navigation';
import { ArrowLeft, ArrowUpLeft, BadgePercent, Check, ChevronDown, ChevronLeft, Clock3, Dices, Grid2X2, Leaf, Plus, RotateCcw, Search, SearchX, SlidersHorizontal, Sparkles, Star, Swords, Users, X } from 'lucide-react';
import { CampaignList } from '../product/campaign-preview';
import { CategoryPillLabel, MobileCategoryRail } from './mobile-category-rail';
import type { Product } from '../catalog-data';
import { usePreviewStore } from '../live/store-context';
import { useStoreProducts, ProductArtwork } from '../live/store-products';
import { categorySlug } from '@/src/lib/storefront-paths';
import { mechanismLabelFa, categoryLabelFa } from '@/src/lib/utils';
import shared from '../preview.module.css';
import s from './catalog.module.css';

const money = (value: number) => value.toLocaleString('fa-IR');
type Filters = { category: string; players: string; budget: number; offers: boolean; short: boolean; publisher: string; mechanism: string; available: boolean; installments: boolean };
const defaults: Filters = { category: '', players: '', budget: 5000000, offers: false, short: false, publisher: '', mechanism: '', available: false, installments: false };
function Art({ product, className = '' }: { product: Product; className?: string }) { return <ProductArtwork product={product} className={className} />; }

function FilterFields({ value, onChange, prefix, lockedCategory }: { value: Filters; onChange: (next: Filters) => void; prefix: string; lockedCategory: string }) {
  const products = useStoreProducts();
  const store = usePreviewStore();
  const budgetLimit = Math.max(5000000, ...products.map(p => Math.ceil(p.price / 250000) * 250000));
  const categories = ['', ...new Set(products.flatMap(p => p.game.categories.map(categoryLabelFa)))];
  return <div className={s.filterFields}>
    {!lockedCategory && <fieldset>
      <legend>سبک بازی</legend>
      {prefix === 'mobile' ? <div className={s.filterCategory}>
        <select aria-label="سبک بازی" value={value.category} onChange={event => onChange({ ...value, category: event.target.value })}>
          {categories.map(name => <option key={name} value={name}>{name || 'همهٔ سبک‌ها'}</option>)}
        </select>
        <ChevronDown size={17} aria-hidden="true" />
      </div> : categories.map(name => <label key={name}>
        <input type="radio" name={`${prefix}-category`} checked={value.category === name} onChange={() => onChange({ ...value, category: name })} />
        <span>{name || 'همهٔ سبک‌ها'}</span>
        <small>{money(products.filter(p => !name || p.game.categories.map(categoryLabelFa).includes(name)).length)}</small>
      </label>)}
    </fieldset>}
    <fieldset><legend>تعداد بازیکنان</legend><div className={s.playerButtons}>{[['', 'همه'], ['1', '۱ نفر'], ['2', '۲ نفر'], ['5', '۵ نفر']].map(([players, title]) => <button type="button" key={players} aria-pressed={value.players === players} onClick={() => onChange({ ...value, players })}>{title}</button>)}</div></fieldset>
    <fieldset><legend>بودجهٔ بازی</legend><label className={s.rangeLabel} htmlFor={`${prefix}-budget`}>تا <strong>{money(value.budget)} تومان</strong></label><input id={`${prefix}-budget`} type="range" min={0} max={budgetLimit} step={250000} value={value.budget} onChange={e => onChange({ ...value, budget: Number(e.target.value) })} /><div className={s.rangeEnds}><span>۰</span><span>{money(budgetLimit)} تومان</span></div></fieldset>
    <fieldset><legend>ناشر</legend><select aria-label={prefix+' ناشر'} value={value.publisher} onChange={e=>onChange({...value,publisher:e.target.value})}><option value="">همهٔ ناشران</option>{store.vendors.map(v=><option value={v.id} key={v.id}>{v.nameFa}</option>)}</select></fieldset>
    <fieldset><legend>مکانیزم</legend><select aria-label={prefix+' مکانیزم'} value={value.mechanism} onChange={e=>onChange({...value,mechanism:e.target.value})}><option value="">همهٔ مکانیزم‌ها</option>{[...new Set(products.flatMap(p=>p.game.mechanisms))].map(m=><option value={m} key={m}>{mechanismLabelFa(m)}</option>)}</select></fieldset>
    <fieldset><legend>انتخاب‌های بیشتر</legend><label><input type="checkbox" checked={value.available} onChange={e=>onChange({...value,available:e.target.checked})}/><span>فقط موجود</span></label><label><input type="checkbox" checked={value.installments} onChange={e=>onChange({...value,installments:e.target.checked})}/><span>قابل خرید اقساطی</span></label><label><input type="checkbox" checked={value.offers} onChange={e => onChange({ ...value, offers: e.target.checked })} /><span>فقط بازی‌های تخفیف‌دار</span><BadgePercent size={16} /></label><label><input type="checkbox" checked={value.short} onChange={e => onChange({ ...value, short: e.target.checked })} /><span>تا ۴۵ دقیقه بازی</span><Clock3 size={16} /></label></fieldset>
  </div>;
}

export default function CatalogPreview({ mode, category: categoryParam, initialQuery, onSelect, onAdd }: { mode: 'shop' | 'categories' | 'category' | 'search'; category: string; initialQuery: string; onSelect: (id: string) => void; onAdd: (id: string) => void }) {
  const router = useStorefrontRouter();
  const products = useStoreProducts();
  const rawCategories = [...new Set(products.flatMap(p => p.game.categories))];
  const category = rawCategories.map(categoryLabelFa).find(c => c === categoryParam) || categoryLabelFa(rawCategories.find(c => categorySlug(c) === categoryParam) || categoryParam);
  const budgetLimit = Math.max(5000000, ...products.map(p => Math.ceil(p.price / 250000) * 250000));
  const defaults: Filters = { category: '', players: '', budget: budgetLimit, offers: false, short: false, publisher: '', mechanism: '', available: false, installments: false };
  const groups = rawCategories.map((key, i) => ({ slug: categorySlug(key), name: categoryLabelFa(key), title: `دنیای بازی‌های ${categoryLabelFa(key)}`, description: 'بازی مناسب جمع خودت را پیدا کن.', icon: i % 2 ? Swords : Users, className: i % 2 ? 'strategy' : 'family', art: products.filter(p => p.game.categories.includes(key)).slice(0, 2) }));
  const [filters, setFilters] = useState<Filters>({ ...defaults, category });
  const [draft, setDraft] = useState(filters);
  const [sort, setSort] = useState('recommended');
  const [query, setQuery] = useState(initialQuery);
  const filterDialog = useRef<HTMLDialogElement>(null);
  const normalize = (text: string) => text.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200f]/g, ' ').replace(/\s+/g, ' ').trim();
  const matches = (p: Product, f: Filters) => {
    const game = products.find(item => item.id === p.id)!.game;
    const minPlayers = game.minPlayers;
    const maxPlayers = game.maxPlayers;
    return (!f.publisher || game.vendorId === f.publisher) && (!f.mechanism || game.mechanisms.includes(f.mechanism)) && (!f.available || game.inStock && !game.isComingSoon) && (!f.installments || game.installmentSupported) && (!f.category || game.categories.map(categoryLabelFa).includes(f.category)) && (!f.players || (Number(f.players) >= minPlayers && Number(f.players) <= maxPlayers)) && p.price <= f.budget && (!f.offers || p.old > p.price) && (!f.short || game.maxPlaytime <= 45) && normalize(`${p.title} ${p.english} ${p.category}`).includes(normalize(initialQuery));
  };
  const visible = products.filter(p => matches(p, filters)).sort((a, b) => sort === 'low' ? a.price - b.price : sort === 'high' ? b.price - a.price : sort === 'rating' ? b.game.rating - a.game.rating : sort === 'newest' ? b.game.yearPublished - a.game.yearPublished : sort === 'discount' ? (b.old ? 1 - b.price / b.old : 0) - (a.old ? 1 - a.price / a.old : 0) : a.art - b.art);
  const chips: { label: string; clear: () => void }[] = [
    ...(filters.publisher ? [{label:'ناشر انتخاب‌شده',clear:()=>setFilters(f=>({...f,publisher:''}))}] : []),
    ...(filters.mechanism ? [{label:mechanismLabelFa(filters.mechanism),clear:()=>setFilters(f=>({...f,mechanism:''}))}] : []),
    ...(filters.available ? [{label:'فقط موجود',clear:()=>setFilters(f=>({...f,available:false}))}] : []),
    ...(filters.installments ? [{label:'اقساطی',clear:()=>setFilters(f=>({...f,installments:false}))}] : []),
    ...(!category && filters.category ? [{ label: filters.category, clear: () => setFilters(f => ({ ...f, category: '' })) }] : []),
    ...(filters.players ? [{ label: `${money(Number(filters.players))} نفره`, clear: () => setFilters(f => ({ ...f, players: '' })) }] : []),
    ...(filters.budget < defaults.budget ? [{ label: `تا ${money(filters.budget)} تومان`, clear: () => setFilters(f => ({ ...f, budget: defaults.budget })) }] : []),
    ...(filters.offers ? [{ label: 'تخفیف‌دار', clear: () => setFilters(f => ({ ...f, offers: false })) }] : []),
    ...(filters.short ? [{ label: 'تا ۴۵ دقیقه', clear: () => setFilters(f => ({ ...f, short: false })) }] : []),
  ];
  const reset = () => setFilters({ ...defaults, category });
  const search = (value: string) => router.push(`/design-preview/search?q=${encodeURIComponent(value.trim())}`);
  const isCategories = mode === 'categories';
  const categoryLinks = <>
    <Link href="/design-preview/shop" aria-current={mode === 'shop' ? 'page' : undefined}><Grid2X2 size={15} aria-hidden="true" /> همهٔ بازی‌ها</Link>
    {groups.map(group => <Link key={group.slug} href={`/design-preview/categories/${group.slug}`} aria-current={category === group.name ? 'page' : undefined}><group.icon size={15} aria-hidden="true" /> {group.name}</Link>)}
    <Link href="/design-preview/categories" className={s.categoryLink}>همهٔ دسته‌بندی‌ها <ArrowUpLeft size={15} aria-hidden="true" /></Link>
  </>;
  return <main className={s.main}>
    <nav className={s.crumbs} aria-label="مسیر صفحه"><Link href="/design-preview">خانه</Link><ChevronLeft size={13} />{mode === 'category' ? <><Link href="/design-preview/categories">دسته‌بندی‌ها</Link><ChevronLeft size={13} /><span aria-current="page">{category}</span></> : <span aria-current="page">{isCategories ? 'دسته‌بندی‌ها' : mode === 'search' ? 'جستجو' : 'فروشگاه بازی‌ها'}</span>}</nav>
    <section className={`${s.hero} ${isCategories ? s.categoryHero : ''}`}>
      <div><span className={s.eyebrow}><Sparkles size={14} /> {isCategories ? 'هر جمع، یک جور بازی' : mode === 'search' ? 'یک قدم نزدیک‌تر به بازی بعدی' : category ? `دنیای بازی‌های ${category}` : 'انتخاب بعدیِ میز بازی تو'}</span><h1>{isCategories ? 'دورهمی شما، چه سبکیه؟' : mode === 'search' ? initialQuery ? <>نتایج جستجوی «{initialQuery}»</> : 'بازی بعدی‌ات را پیدا کن.' : category ? `بازی‌های ${category}` : <>یه بازی برای <span>جمع خودت.</span></>}</h1><p>{isCategories ? 'از یک بازی آرام خانوادگی تا یک رقابت پر از تصمیم؛ از اینجا شروع کن.' : mode === 'search' ? 'در بازی‌های فروشگاه جستجو کن؛ با فیلترها انتخابت را دقیق‌تر کن.' : category === 'استراتژیک' ? 'نقشه بکش، انتخاب کن و هر بار یک راه تازه برای پیروزی پیدا کن.' : 'تعداد نفرات و زمانی که داری را مشخص کن؛ بازی مناسب میزت را پیدا کن.'}</p></div>
      {!isCategories && <div className={s.heroSymbol} aria-hidden="true"><Dices size={61} strokeWidth={1.2} /><span>GOOD GAMES.<br />GREAT COMPANY.</span></div>}
    </section>
    {isCategories ? <>
      <div className={s.categoryGrid}>{groups.map(group => <Link href={`/design-preview/categories/${group.slug}`} key={group.slug} className={`${s.categoryCard} ${s[group.className]}`}><div className={s.categoryText}><span className={s.categoryIcon}><group.icon size={23} /></span><span className={s.categoryCount}>{money(products.filter(p => p.game.categories.map(categoryLabelFa).includes(group.name)).length)} بازی</span><h2>{group.name}</h2><h3>{group.title}</h3><p>{group.description}</p><span className={s.explore}>کشف بازی‌ها <ArrowLeft size={18} /></span></div><div className={s.categoryArt}>{group.art.map(product => <Art key={product.id} product={product} />)}</div></Link>)}</div>
      <section className={s.allGames}><div><Grid2X2 size={27} /><div><h2>هنوز سبک موردعلاقه‌ات را نمی‌دانی؟</h2><p>همهٔ بازی‌ها را ببین و با بودجه و تعداد نفرات انتخاب کن.</p></div></div><Link href="/design-preview/shop">بریم فروشگاه <ArrowLeft size={18} /></Link></section>
      <p className={s.sampleNote}>دسته‌بندی‌ها از اطلاعات بازی‌های فروشگاه نمایش داده می‌شوند.</p>
    </> : <>
      <nav className={s.quickLinks} aria-label="سبک‌های بازی">{categoryLinks}</nav>
      <div className={s.mobileCategories}>
        <MobileCategoryRail navigation>
          <Link href="/design-preview/shop" aria-current={mode === 'shop' ? 'page' : undefined}><CategoryPillLabel name="همهٔ بازی‌ها" /></Link>
          {groups.map(group => <Link key={group.slug} href={`/design-preview/categories/${group.slug}`} aria-current={category === group.name ? 'page' : undefined}><CategoryPillLabel name={group.name} /></Link>)}
          <Link href="/design-preview/categories"><CategoryPillLabel name="همهٔ دسته‌بندی‌ها" /></Link>
        </MobileCategoryRail>
      </div>
      <div className={s.layout}>
        <aside className={s.sidebar} aria-label="فیلتر بازی‌ها"><div className={s.filterTitle}><h2><SlidersHorizontal size={17} /> فیلترها</h2><button onClick={reset} disabled={!chips.length}>پاک کردن</button></div><FilterFields value={filters} onChange={setFilters} prefix="desktop" lockedCategory={category} /><div className={s.filterHelp}><Leaf size={19} /><p>بازی خوب، بازی مناسب جمع توست.</p><span>با تعداد نفرات شروع کن.</span></div></aside>
        <section className={s.results} aria-label="نتایج بازی‌ها">
          <form className={s.searchForm} role="search" aria-label="جستجو در فروشگاه" onSubmit={event => { event.preventDefault(); search(query); }}><Search size={18} /><input aria-label="نام بازی" placeholder="نام فارسی یا انگلیسی بازی…" maxLength={100} value={query} onChange={event => setQuery(event.target.value)} />{query && <button type="button" aria-label="پاک کردن نام بازی" onClick={() => setQuery('')}><X size={16} /></button>}<button type="submit" className={s.searchSubmit}>جستجو <ArrowLeft size={16} /></button></form>
          <div className={s.toolbar}><span className={s.resultCount} role="status"><strong>{money(visible.length)}</strong> بازی {initialQuery ? 'پیدا شد' : 'برای انتخاب'}</span><div className={s.toolbarActions}><button className={s.filterTrigger} onClick={() => { setDraft(filters); filterDialog.current?.showModal(); }}><SlidersHorizontal size={16} /> فیلترها {chips.length > 0 && <b>{money(chips.length)}</b>}</button><label className={s.sort}><span>مرتب‌سازی:</span><select aria-label="مرتب‌سازی بازی‌ها" value={sort} onChange={event => setSort(event.target.value)}><option value="recommended">پیشنهاد اونیتو</option><option value="low">ارزان‌ترین</option><option value="high">گران‌ترین</option><option value="discount">بیشترین تخفیف</option><option value="rating">بیشترین امتیاز</option><option value="newest">جدیدترین</option></select></label></div></div>
          {(chips.length > 0 || initialQuery) && <div className={s.activeFilters}>{initialQuery && <Link href="/design-preview/shop">جستجو: {initialQuery} <X size={12} /></Link>}{chips.map(chip => <button key={chip.label} onClick={chip.clear} aria-label={`حذف فیلتر ${chip.label}`}>{chip.label}<X size={12} /></button>)}{chips.length > 0 && <button className={s.clearAll} onClick={reset}>حذف فیلترها</button>}</div>}
          {visible.length ? <div className={s.productGrid}>{visible.map(product => <article className={s.productCard} key={product.id}><Link className={s.productImage} href={"/design-preview/shop/" + encodeURIComponent(product.game.slug || product.id)} aria-label={`مشاهدهٔ ${product.title}`} style={{ background: product.tint }}><Art product={product} />{product.game.inStock && !product.game.isComingSoon && product.old > product.price && <span className={s.discount}>{money(Math.round((1 - product.price / product.old) * 100))}٪ تخفیف</span>}<span className={s.imageArrow}><ArrowUpLeft size={17} /></span></Link><div className={s.cardBody}><div className={s.cardMeta}><span>{product.category}</span><span><Star size={12} fill="currentColor" />{product.rating}</span></div><h2><Link href={"/design-preview/shop/" + encodeURIComponent(product.game.slug || product.id)}>{product.title}</Link></h2><p className={s.productSubtitle}>{product.subtitle}</p><div className={s.specs}><span><Users size={13} />{product.players}</span><span><Clock3 size={13} />{product.time}</span></div><div className={s.cardBottom}><div>{product.game.isComingSoon ? <strong>به‌زودی</strong> : !product.game.inStock ? <strong>ناموجود</strong> : <>{product.old > product.price ? <del>{money(product.old)}</del> : <small>موجود</small>}<strong>{money(product.price)} <small>تومان</small></strong></>}</div><button className={s.add} aria-label={`انتخاب نسخه و پرداخت ${product.title}`} disabled={!product.game.inStock || product.game.isComingSoon} onClick={() => onAdd(product.id)}><Plus size={20} /></button></div></div></article>)}</div> : <div className={s.empty}><span><SearchX size={32} /></span><h2>این ترکیب، بازی‌ای پیدا نکرد.</h2><p>{initialQuery ? 'نام کوتاه‌تر یا نام انگلیسی بازی را امتحان کن؛ شاید هم لازم باشد یکی از فیلترها را برداری.' : 'بودجه را بیشتر کن یا یک فیلتر را بردار تا انتخاب‌های بیشتری ببینی.'}</p><div><button onClick={reset} disabled={!chips.length}><RotateCcw size={16} /> پاک کردن فیلترها</button><Link href="/design-preview/shop">دیدن همهٔ بازی‌ها <ArrowLeft size={16} /></Link></div></div>}
          <p className={s.sampleNote}>{money(visible.length)} از {money(products.length)} بازی</p>
        </section>
      </div>
      <dialog ref={filterDialog} className={s.filterDialog} aria-labelledby="catalog-filter-title"><div className={s.dialogHeading}><h2 id="catalog-filter-title">بازی مناسب جمع تو</h2><button aria-label="بستن فیلترها" onClick={() => filterDialog.current?.close()}><X size={21} /></button></div><div className={s.dialogContent}><FilterFields value={draft} onChange={setDraft} prefix="mobile" lockedCategory={category} /></div><div className={s.dialogFooter}><button onClick={() => { setDraft({ ...defaults, category }); }}>پاک کردن</button><button className={s.apply} onClick={() => { setFilters(draft); filterDialog.current?.close(); }}><Check size={17} /> نمایش {money(products.filter(p => matches(p, draft)).length)} بازی</button></div></dialog>
    </>}
    {mode === "shop" && !category && <CampaignList />}
  </main>;
}
