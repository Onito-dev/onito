'use client';
import { useEffect, useRef, useState } from 'react';
import { StorefrontLink as Link, useStorefrontRouter, useStorefrontBase } from '../live/storefront-navigation';
import { ArrowLeft, Check, ChevronLeft, Flame, Minus, Plus, ShoppingBag, Wallet } from 'lucide-react';
import { usePreviewStore } from '../live/store-context';
import { LiveImage } from '../live/live-image';
import { RichText } from '@/src/components/RichText';
import { buildPlanCatalog } from '@/src/lib/payment-plans';
import { calculateInstallmentBreakdown, formatNumberFa } from '@/src/lib/utils';
import type { GameAddon, KickstarterCampaign } from '@/src/types';
import { CampaignCommunity } from '@/src/components/CampaignCommunity';
import d from './campaign.module.css';
import s from './product.module.css';
import c from '../catalog/catalog.module.css';
const money = formatNumberFa;
export function CampaignList({query='',vendorId,standalone=false}:{query?:string;vendorId?:string;standalone?:boolean}) {
  const store=usePreviewStore();
  const Heading = standalone ? "h1" : "h2";
  const campaigns=store.campaigns.filter(item=>(!vendorId || item.vendorId === vendorId) && (item.titleFa+' '+item.titleEn).toLowerCase().includes(query.toLowerCase()));
  return <section className={c.main}><div className={c.hero}><div><span className={c.eyebrow}>مستقیم از ناشر</span><Heading>پیش‌خرید بازی‌های تازه</Heading><p>شرایط، زمان تحویل و پرداخت هر پروژه را پیش از خرید ببین.</p></div></div><div className={c.productGrid}>{campaigns.map(campaign=><article className={c.productCard} key={campaign.id}><Link className={c.productImage} href={"/design-preview/kickstarter/"+encodeURIComponent(campaign.slug||campaign.id)} aria-label={'مشاهدهٔ '+campaign.titleFa}><LiveImage src={campaign.heroBanner} alt={campaign.titleFa} className={s.realImage}/></Link><div className={c.cardBody}><div className={c.cardMeta}><span>{campaign.vendor?.nameFa}</span><span>{campaign.status==='active'?'پیش‌خرید فعال':campaign.status==='upcoming'?'به‌زودی':'پایان‌یافته'}</span></div><h2><Link href={"/design-preview/kickstarter/"+encodeURIComponent(campaign.slug||campaign.id)}>{campaign.titleFa}</Link></h2><p className={c.productSubtitle}>{campaign.summaryFa}</p><div className={d.listQuota}><div><span>{money(campaign.preordersCount ?? 0)} نسخه پیش‌خرید</span><span>{campaign.targetQuotaCount ? `هدف ${money(campaign.targetQuotaCount)} نسخه` : 'حد نصاب اعلام نشده'}</span></div><progress max={campaign.targetQuotaCount || 1} value={Math.min(campaign.preordersCount ?? 0,campaign.targetQuotaCount || 0)} aria-label="حد نصاب تولید"/></div><div className={c.cardBottom}><strong>{money(campaign.game?.priceToman ?? campaign.basePriceToman)} تومان</strong><button className={c.add} onClick={()=>store.selectCampaign(campaign.id)} aria-label={'شرایط پیش‌خرید '+campaign.titleFa}><ArrowLeft size={18}/></button></div></div></article>)}</div>{!campaigns.length&&<p>پروژه‌ای با این مشخصات پیدا نشد.</p>}</section>;
}
export default function CampaignPreview(){
  const store=usePreviewStore();
  if(!store.selectedCampaign)return <main className={s.main}><h1>پیش‌خرید در دسترس نیست.</h1><Link href="/design-preview/kickstarter">همهٔ پیش‌خریدها</Link></main>;
  return <CampaignDetail key={store.selectedCampaign.id} campaign={store.selectedCampaign}/>;
}
function CampaignDetail({campaign}:{campaign:KickstarterCampaign}){
  const store=usePreviewStore();
  const [addons,setAddons]=useState<GameAddon[]>([]);const [addonsLoading,setAddonsLoading]=useState(true);const [addonsError,setAddonsError]=useState('');
  const [selected,setSelected]=useState<string[]>([]);const [quantity,setQuantity]=useState(1);const [planId,setPlanId]=useState('');const [tierId,setTierId]=useState('');
  const heroRef=useRef<HTMLDivElement>(null);
  const [showPriceBar,setShowPriceBar]=useState(false);
  const [bottomNavHeight,setBottomNavHeight]=useState(0);
  const navMarkerRef=useRef<HTMLDivElement>(null);
  const [navDocked,setNavDocked]=useState(false);
  const [navTop,setNavTop]=useState(88);
  useEffect(()=>{
    const header=document.querySelector<HTMLElement>('header');
    const search=header?.querySelector<HTMLElement>('form[aria-label="جستجوی هدر"]');
    if(!header || !search)return;
    let frame=0;
    const measure=()=>{
      frame=0;
      const top=search.getBoundingClientRect().top-header.getBoundingClientRect().top-6;
      setNavTop(top);
      setNavDocked(window.matchMedia('(max-width:760px)').matches && !!navMarkerRef.current && navMarkerRef.current.getBoundingClientRect().top<=top);
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure);};
    const observer=new ResizeObserver(schedule);observer.observe(header);
    window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);measure();
    return()=>{observer.disconnect();window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);cancelAnimationFrame(frame);};
  },[]);
  useEffect(()=>{const nav=document.querySelector<HTMLElement>('nav[aria-label="ناوبری پایین موبایل"]');if(!nav)return;const measure=()=>setBottomNavHeight(nav.getBoundingClientRect().height);const observer=new ResizeObserver(measure);observer.observe(nav);measure();return()=>observer.disconnect();},[]);
  useEffect(()=>{const target=heroRef.current;if(!target)return;const observer=new IntersectionObserver(([entry])=>setShowPriceBar(!entry.isIntersecting && entry.boundingClientRect.bottom < 0),{threshold:0});observer.observe(target);return()=>observer.disconnect();},[]);
  function scrollToSection(event: React.MouseEvent<HTMLAnchorElement>, id: string){const target=document.getElementById(id);if(!target)return;event.preventDefault();window.history.replaceState(null,'','#'+id);target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}
  const productId=campaign.productId || campaign.game?.id || campaign.gameId;
  useEffect(()=>{let alive=true;setAddonsLoading(true);fetch('/api/products/'+encodeURIComponent(productId || '')+'/addons').then(r=>r.json()).then(body=>{if(!alive)return;if(!body.success)throw new Error();setAddons(body.data || []);}).catch(()=>{if(alive)setAddonsError('دریافت افزودنی‌ها ناموفق بود.');}).finally(()=>{if(alive)setAddonsLoading(false);});return()=>{alive=false;};},[productId]);
  const supports=campaign.game?.installmentSupported ?? campaign.installmentSupported;
  const plans=buildPlanCatalog(supports?store.paymentPlans.filter(p=>!campaign.game?.paymentPlanIds || campaign.game.paymentPlanIds.includes(p.id)):[]);
  const plan=plans.find(p=>p.id===planId) || plans[0];
  const selectedAddons=addons.filter(a=>selected.includes(a.id)).map(a=>({addonId:a.id,titleFa:a.titleFa,priceToman:a.priceToman}));
  const tier=campaign.tiers?.find(t=>t.id===tierId);
  const base=campaign.game?.priceToman ?? campaign.basePriceToman;
  const price=tier?tier.priceToman:base+selectedAddons.reduce((a,i)=>a+i.priceToman,0);
  const breakdown=calculateInstallmentBreakdown(price*quantity,tier?undefined:plan);
  const original=tier?.originalPriceToman ?? campaign.game?.originalPriceToman ?? base;
  const saved=Math.max(0,original-(tier?tier.priceToman:base))*quantity;
  const cashback=Math.round(price*quantity*(campaign.cashbackPercent ?? campaign.game?.cashbackPercent ?? 0)/100);
  const available=campaign.status==='active' && !campaign.game?.isComingSoon && !!productId;
  function add(){if(!available)return;if(tier){store.pledge(campaign,tier);return;}store.preorder(campaign,selectedAddons,plan,quantity);}
  return <main className={`${s.main} ${d.campaignPage}`} style={{'--bottom-nav-height': bottomNavHeight + 'px', '--campaign-nav-top': navTop + 'px'} as React.CSSProperties}><nav className={s.breadcrumb}><Link href="/design-preview">خانه</Link><ChevronLeft size={13}/><Link href="/design-preview/kickstarter">پیش‌خرید</Link><ChevronLeft size={13}/><span>{campaign.titleFa}</span></nav><section className={s.product}><div className={s.gallery}><div className={s.stage}><LiveImage src={campaign.heroBanner} alt={campaign.titleFa} className={s.realImage}/></div><div className={s.thumbnails}>{campaign.prototypeImages.map((image,index)=><LiveImage src={image} alt={campaign.titleFa+' '+money(index+1)} key={image} className={s.realImage}/>)}</div></div><div className={s.info}><div className={s.category}><Flame size={15}/> پیش‌خرید · {campaign.vendor?.nameFa}</div><div className={s.titleRow}><h1>{campaign.titleFa}</h1><span>{campaign.titleEn}</span></div><p className={s.subtitle}>{campaign.summaryFa}</p><div ref={heroRef} className={s.facts}><div><small>حد نصاب تولید</small><strong>{campaign.targetQuotaCount ? `${money(campaign.targetQuotaCount)} نسخه` : 'اعلام نشده'}</strong></div><div><small>پیش‌سفارش ثبت‌شده</small><strong>{money(campaign.preordersCount ?? 0)} نسخه</strong></div><div><small>حامیان</small><strong>{money(campaign.backersCount)}</strong></div><div><small>پایان پروژه</small><strong>{new Date(campaign.endDate).toLocaleDateString('fa-IR')}</strong></div></div>
    <div className={s.purchase} id="purchase"><div className={s.editionHeading}><h2>انتخاب خرید</h2></div>{!!campaign.tiers?.length&&<><label className={s.edition}><input type="radio" name="tier" checked={!tierId} onChange={()=>setTierId('')}/><span>بازی پایه و افزودنی‌ها</span></label>{campaign.tiers.map(t=><label className={s.edition} key={t.id}><input type="radio" name="tier" checked={tierId===t.id} disabled={t.remainingCount===0} onChange={()=>setTierId(t.id)}/><span><strong>{t.titleFa}</strong><small>{t.descriptionFa} · {money(t.priceToman)} تومان · تحویل: {t.estimatedDeliveryFa || t.estimatedDelivery}</small>{t.includes.map(i=><small key={i}>{i}</small>)}</span></label>)}</>}
    {!tier&&<><div className={s.editionHeading}><h2>افزودنی‌های اختیاری</h2></div>{addonsLoading?<p role="status">دریافت افزودنی‌ها…</p>:addonsError?<p role="alert">{addonsError}</p>:!addons.length?<p>افزودنی‌ای ثبت نشده است.</p>:addons.map(a=><label className={s.edition} key={a.id}><input type="checkbox" checked={selected.includes(a.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,a.id]:ids.filter(id=>id!==a.id))}/><span><strong>{a.titleFa} · {money(a.priceToman)} تومان</strong><small>{a.descriptionFa}</small></span></label>)}<div className={s.editionHeading}><h2>روش پرداخت</h2></div>{plans.map(p=><label className={s.edition} key={p.id}><input type="radio" name="campaign-plan" checked={p.id===plan.id} onChange={()=>setPlanId(p.id)}/><span><strong>{p.title}</strong><small>{p.descriptionFa}</small></span></label>)}{plan.installmentCount>1&&<details><summary>زمان‌بندی اقساط</summary>{breakdown.stages.map(stage=><p key={stage.stageNumber}>{stage.stageName} · {stage.dueDateDescription} · {money(stage.amountToman)} تومان</p>)}</details>}</>}
    {(saved>0 || cashback>0)&&<section className={s.offers}><div className={s.offerHeading}><strong>مزایای این خرید</strong></div><div className={s.offerCards}>{saved>0&&<div className={`${s.offerCard} ${s.discountCard}`}><span>تخفیف این خرید</span><strong>{money(saved)} <small>تومان</small></strong></div>}{cashback>0&&<div className={`${s.offerCard} ${s.cashbackCard}`}><span>کش‌بک خرید بعدی</span><strong>{money(cashback)} <small>تومان</small></strong></div>}</div>{cashback>0&&<p className={s.offerNote}>کش‌بک پس از تأیید پرداخت به کیف پول اضافه می‌شود.</p>}</section>}
    <div className={s.priceRow}><span className={s.stock}>{available?'پیش‌خرید فعال':'فعلاً قابل سفارش نیست'}</span><div><strong className={s.price}>{money(breakdown.advancePayableTodayToman)} <small>تومان امروز</small></strong><p>مجموع: {money(breakdown.totalPayableToman)} تومان</p></div></div><div className={s.buyRow}>{!tier&&<div className={s.quantity}><button disabled={quantity<=1} aria-label="کاهش تعداد" onClick={()=>setQuantity(q=>q-1)}><Minus size={17}/></button><output>{money(quantity)}</output><button disabled={quantity>=99} aria-label="افزایش تعداد" onClick={()=>setQuantity(q=>q+1)}><Plus size={17}/></button></div>}<button className={s.buy} disabled={!available || (!tier && (addonsLoading || !!addonsError))} onClick={add}><ShoppingBag size={19}/> افزودن پیش‌خرید به سبد</button></div><p className={s.purchaseNote}>زمان تحویل و شرایط پروژه را پیش از خرید بخوان.</p></div></div></section>
    <section className={d.quota} id="campaign-quota" aria-labelledby="quota-title">
      <div className={d.quotaIntro}><span className={d.eyebrow}>هر نسخه، یک قدم نزدیک‌تر به تولید</span><h2 id="quota-title">با هم به حد نصاب می‌رسیم</h2><p>پیشرفت این پروژه با تعداد نسخه‌های پیش‌خریدشده سنجیده می‌شود.</p></div>
      <div className={d.quotaNumbers}><div><strong>{money(campaign.preordersCount ?? 0)}</strong><span>نسخه پیش‌خریدشده</span></div><span className={d.quotaDivider}>از</span><div><strong>{campaign.targetQuotaCount ? money(campaign.targetQuotaCount) : '—'}</strong><span>نسخه حد نصاب تولید</span></div></div>
      <div className={d.quotaTrack}><progress max={campaign.targetQuotaCount || 1} value={Math.min(campaign.preordersCount ?? 0,campaign.targetQuotaCount || 0)} aria-label="پیشرفت حد نصاب تولید"/><div className={d.quotaCaption}><span>{campaign.targetQuotaCount ? `${money(Math.min(100,Math.round((campaign.preordersCount ?? 0)/campaign.targetQuotaCount*100)))}٪ از حد نصاب` : 'حد نصاب هنوز اعلام نشده'}</span><span>{campaign.targetQuotaCount ? (campaign.preordersCount ?? 0)>=campaign.targetQuotaCount ? 'حد نصاب تکمیل شد' : `${money(campaign.targetQuotaCount-(campaign.preordersCount ?? 0))} نسخه تا تکمیل` : 'در انتظار اعلام ناشر'}</span></div></div>
      {campaign.productionTargetFa && <div className={d.quotaNote}><RichText text={campaign.productionTargetFa}/></div>}
    </section>
    {!!campaign.stretchGoals.length&&<section className={d.goals}><div className={d.goalsHeader}><span className={d.eyebrow}>پاداش پیشرفت</span><h2>هدف‌های پروژه</h2><p>جزئیات هر هدف را با انتخاب عنوان آن ببینید.</p></div><div className={d.goalsList}>{campaign.stretchGoals.map(goal=><details key={goal.id} className={d.goal}><summary><span className={goal.isUnlocked ? d.goalUnlocked : d.goalPending}>{goal.isUnlocked ? 'باز شده' : 'در انتظار'}</span><strong>{goal.titleFa}</strong><Plus size={18}/></summary><div className={d.goalBody}><RichText text={goal.descriptionFa}/></div></details>)}</div></section>}
    {campaign.featuredVideoUrl&&<p><a className={s.back} href={campaign.featuredVideoUrl} target="_blank" rel="noreferrer">تماشای ویدئوی پروژه <ArrowLeft size={16}/></a></p>}

    <div ref={navMarkerRef} aria-hidden="true" /><nav className={d.sectionNav} data-campaign-nav-docked={navDocked} aria-label="بخش‌های پیش‌خرید">{[['purchase','انتخاب و خرید'],['campaign-quota','پیشرفت'],['campaign-story','درباره پروژه'],['campaign-timeline','مسیر تولید'],['campaign-updates','گزارش‌های ناشر'],['campaign-terms','شرایط و قوانین'],['campaign-faq','پرسش و پاسخ']].map(([id,label])=><a key={id} href={'#'+id} onClick={event=>scrollToSection(event,id)}>{label}</a>)}</nav>
    <section className={d.story} id="campaign-story"><span className={d.eyebrow}>این پروژه را بهتر بشناسید</span><h2>داستان و معرفی پروژه</h2><RichText text={campaign.storyFa}/></section>
    <section className={d.timeline} id="campaign-timeline"><div><span className={d.eyebrow}>قدم‌به‌قدم، تا تحویل</span><h2>مسیر ساخت و تولید</h2><p>مراحل و زمان‌بندی اعلام‌شده توسط تولیدکننده</p></div>
      {campaign.productionTimelineFa.length > 0 ? <ol>{campaign.productionTimelineFa.map((step,index)=><li key={index} data-done={step.done}><span className={d.stepNumber}>{step.done ? <Check size={18} aria-hidden/> : money(index+1)}</span><div><span className={d.stepDate}>{step.month}</span><h3>{step.title}</h3><p>{step.desc}</p><small>{step.done ? 'تکمیل شده' : 'برنامه‌ریزی‌شده'}</small></div></li>)}</ol> : <p className={d.empty}>زمان‌بندی تفصیلی هنوز توسط ناشر اعلام نشده است؛ آخرین خبرها را در گزارش‌های تولید دنبال کنید.</p>}
      {campaign.productionProcessFa && <RichText text={campaign.productionProcessFa}/>}
      {campaign.orderingGuideFa && <div className={d.orderingGuide}><h3>راهنمای ثبت پیش‌خرید</h3><RichText text={campaign.orderingGuideFa}/></div>}
    </section>
    <div className={d.community}><CampaignCommunity campaign={campaign}/></div>
    <div className={`${d.stickyPrice} ${showPriceBar ? d.stickyPriceVisible : ''}`} aria-hidden={!showPriceBar}>
      <div className={d.stickyPriceInner}><div className={d.stickyPriceAmount}><span>پرداخت امروز</span><strong>{money(breakdown.advancePayableTodayToman)} <small>تومان</small></strong><small>مجموع {money(breakdown.totalPayableToman)} تومان</small></div><button type="button" disabled={!available || (!tier && (addonsLoading || !!addonsError))} onClick={add}><ShoppingBag size={18}/> ثبت پیش‌خرید <ArrowLeft size={17}/></button></div>
    </div>
  </main>;
}
