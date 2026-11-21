'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { BoardGame, KickstarterCampaign, Vendor } from '@/src/types';
import { formatToman, formatNumberFa, categoryLabelFa, mechanismLabelFa } from '@/src/lib/utils';
import { categorySlug } from '@/src/lib/storefront-paths';
import { filterCatalog } from '@/src/lib/catalog-filter';
import { LiveImage } from './live-image';
import l from './live.module.css';
import s from '../commerce/commerce.module.css';
const base='/design-preview';
export function LiveCatalog({ games, campaigns, vendors, onSelectGame, onSelectCampaign }: { games: BoardGame[]; campaigns: KickstarterCampaign[]; vendors: Vendor[]; onSelectGame:(id:string)=>void; onSelectCampaign:(id:string)=>void }) {
  const pathname=usePathname(), params=useSearchParams(), router=useRouter();
  const categoryPath=pathname.startsWith(base+'/categories/') ? decodeURIComponent(pathname.split('/').pop() || '') : '';
  const categories=[...new Set(games.flatMap(g=>g.categories))].sort();
  const mechanisms=[...new Set(games.flatMap(g=>g.mechanisms))].sort();
  const catalog=filterCatalog(games,new URLSearchParams(params.toString()),categoryPath);
  const isHome=pathname===base, isCampaigns=pathname===base+'/kickstarter', isCategories=pathname===base+'/categories';
  function update(key:string,value:string) {const next=new URLSearchParams(params.toString());if(value)next.set(key,value);else next.delete(key);next.delete('page');router.push(`${categoryPath && key==='category' ? base+'/shop' : pathname}${next.size ? '?'+next : ''}`,{scroll:false});}
  const selectedCategory=categoryPath || params.get('category') || '';
  const label=categories.find(c=>categorySlug(c)===selectedCategory || c===selectedCategory);
  return <>
    {isHome && <section className={l.hero}><span>برای لحظه‌هایی که کنار همیم</span><h1>یه بازی خوب،<br/>دورهمیِ بهتر.</h1><p>بازی‌ها و پیش‌خریدهای اونیتو، مستقیم از ناشر.</p><Link className={s.primary} href={base+'/shop'}>کشف بازی‌ها</Link></section>}
    {isCategories ? <><h1>دسته‌بندی بازی‌ها</h1><div className={l.categoryGrid}>{categories.map(c=><Link key={c} href={base+'/categories/'+categorySlug(c)}><strong>{categoryLabelFa(c)}</strong><span>{formatNumberFa(games.filter(g=>g.categories.includes(c)).length)} بازی</span></Link>)}</div></> : !isCampaigns && <>
      <div className={s.heading}><h1>{label ? categoryLabelFa(label) : 'فروشگاه بازی‌ها'}</h1><span role="status" aria-live="polite">{formatNumberFa(catalog.length)} بازی</span></div>
      <div className={l.catalogToolbar}><details className={l.filterDisclosure}><summary>فیلتر بازی‌ها</summary><div className={l.filters}>
        <label>دسته‌بندی<select value={selectedCategory} onChange={e=>update('category',e.target.value)}><option value="">همهٔ دسته‌ها</option>{categories.map(c=><option key={c} value={categorySlug(c)}>{categoryLabelFa(c)}</option>)}</select></label>
        <label>ناشر<select value={params.get('publisher') || ''} onChange={e=>update('publisher',e.target.value)}><option value="">همهٔ ناشران</option>{vendors.map(v=><option key={v.id} value={v.id}>{v.nameFa}</option>)}</select></label>
        <label>مکانیزم<select value={params.get('mechanism') || ''} onChange={e=>update('mechanism',e.target.value)}><option value="">همهٔ مکانیزم‌ها</option>{mechanisms.map(m=><option key={m} value={m}>{mechanismLabelFa(m)}</option>)}</select></label>
        <label>حداقل قیمت (تومان)<input inputMode="numeric" value={params.get('min') || ''} onChange={e=>update('min',e.target.value)}/></label>
        <label>حداکثر قیمت (تومان)<input inputMode="numeric" value={params.get('max') || ''} onChange={e=>update('max',e.target.value)}/></label>
        <label>تعداد بازیکن<input inputMode="numeric" value={params.get('players') || ''} onChange={e=>update('players',e.target.value)}/></label>
        <label>حداکثر زمان (دقیقه)<input inputMode="numeric" value={params.get('minutes') || ''} onChange={e=>update('minutes',e.target.value)}/></label>
        <label className={l.checkbox}><input type="checkbox" checked={params.get('available')==='1'} onChange={e=>update('available',e.target.checked?'1':'')}/>فقط موجود</label>
        <label className={l.checkbox}><input type="checkbox" checked={params.get('installments')==='1'} onChange={e=>update('installments',e.target.checked?'1':'')}/>قابل خرید اقساطی</label>
      </div><Link href={base+'/shop'} className={s.textButton}>پاک‌کردن فیلترها</Link></details>
      <label className={l.sort}>مرتب‌سازی<select value={params.get('sort') || 'bgg'} onChange={e=>update('sort',e.target.value)}><option value="bgg">رتبهٔ BGG</option><option value="newest">جدیدترین</option><option value="priceAsc">ارزان‌ترین</option><option value="priceDesc">گران‌ترین</option><option value="rating">بیشترین امتیاز</option></select></label></div>
      <div className={l.grid}>{catalog.map(game=><article className={l.product} key={game.id}><button className={l.artButton} onClick={()=>onSelectGame(game.id)} aria-label={`مشاهدهٔ ${game.titleFa}`}><LiveImage src={game.images.cover} alt={game.titleFa}/></button><div><span>{game.vendor?.nameFa}</span><h2><button onClick={()=>onSelectGame(game.id)}>{game.titleFa}</button></h2><p>{formatNumberFa(game.minPlayers)} تا {formatNumberFa(game.maxPlayers)} نفر · {formatNumberFa(game.minPlaytime)} دقیقه</p><div className={l.price}>{game.inStock && !game.isComingSoon && !!game.originalPriceToman && game.originalPriceToman > game.priceToman && <del>{formatToman(game.originalPriceToman)}</del>}<strong>{game.isComingSoon ? 'به‌زودی' : !game.inStock ? 'ناموجود' : formatToman(game.priceToman)}</strong></div><button className={s.primary} disabled={!game.inStock || game.isComingSoon} onClick={()=>onSelectGame(game.id)}>{game.isComingSoon?'به‌زودی':!game.inStock?'ناموجود':'انتخاب نسخه و پرداخت'}</button></div></article>)}</div>
      {!catalog.length && <div className={s.empty}><h2>بازی‌ای با این شرایط پیدا نشد</h2><Link className={s.textButton} href={base+'/shop'}>نمایش همهٔ بازی‌ها</Link></div>}
    </>}
    {(isHome || isCampaigns) && <><h2 className={l.sectionTitle}>پیش‌خریدها</h2><div className={l.grid}>{campaigns.map(c=><article className={l.product} key={c.id}><button className={l.artButton} onClick={()=>onSelectCampaign(c.id)}><LiveImage src={c.heroBanner} alt={c.titleFa}/></button><div><h2>{c.titleFa}</h2><p>{c.summaryFa}</p><button className={s.primary} onClick={()=>onSelectCampaign(c.id)}>شرایط و افزودنی‌ها</button></div></article>)}</div>{!campaigns.length && <p>در حال حاضر پیش‌خریدی ثبت نشده است.</p>}</>}
  </>;
}
