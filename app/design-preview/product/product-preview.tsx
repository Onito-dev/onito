'use client';

import { useEffect, useRef, useState } from 'react';
import { StorefrontLink as Link, useStorefrontRouter, useStorefrontBase } from '../live/storefront-navigation';
import { ArrowLeft, Award, BadgePercent, Check, ChevronLeft, Clock3, CreditCard, Heart, Leaf, Minus, PackageCheck, Plus, ShoppingBag, SlidersHorizontal, Star, Truck, Users, Wallet, X, ZoomIn } from 'lucide-react';
import s from './product.module.css';
import { DetailSections, DetailPriceBar } from './detail-docking';
import { usePreviewStore } from '../live/store-context';
import { LiveImage } from '../live/live-image';
import type { BoardGame, GameAddon, StorePaymentMethod } from '@/src/types';
import { buildPlanCatalog, cashPlan, CASH_PLAN_ID } from '@/src/lib/payment-plans';
import { calculateInstallmentBreakdown, categoryLabelFa, formatToman, mechanismLabelFa } from '@/src/lib/utils';
import { RichText } from '@/src/components/RichText';
import { ProductReviews } from '@/src/components/ProductReviews';
import { PaymentGatewayCard } from '@/src/components/PaymentGatewayCard';
import { productGatewayOptions } from '@/src/lib/product-gateways';

const money = (amount: number) => amount.toLocaleString('fa-IR');
export default function ProductPreview({initialGame, initialReviews}: {initialGame?: BoardGame; initialReviews?: import('@/src/lib/reviews').InitialReviews}) {
  const store = usePreviewStore();
  const game = initialGame || store.selectedGame;
  if (store.loading && !game) return <main className={s.main}><p role="status">دریافت بازی…</p></main>;
  if (!game) return <main className={s.main}><h1>بازی در دسترس نیست.</h1><Link href="/design-preview/shop">مشاهدهٔ بازی‌ها</Link></main>;
  return <ProductDetail key={game.id} game={game} initialReviews={initialReviews} />;
}
function ProductDetail({ game, initialReviews }: { game: BoardGame; initialReviews?: import('@/src/lib/reviews').InitialReviews }) {
  const store = usePreviewStore();
  const heroRef = useRef<HTMLDivElement>(null);
  const [addons, setAddons] = useState<GameAddon[]>([]);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [addonsLoading, setAddonsLoading] = useState(true);
  const [addonsError, setAddonsError] = useState(false);
  const [addonsAttempt, setAddonsAttempt] = useState(0);
  const [editionId, setEditionId] = useState(game.editions.find(e => e.inStock)?.id || '');
  const edition = game.editions.find(e => e.id === editionId);
  const available = game.inStock && !game.isComingSoon && (!game.editions.length || !!edition?.inStock);
  useEffect(() => {
    if (!available) return;
    const controller = new AbortController();
    setAddonsLoading(true);
    setAddonsError(false);
    fetch('/api/products/' + encodeURIComponent(game.id) + '/addons', { signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok || !body.success || !Array.isArray(body.data)) throw new Error('Invalid addons response');
        if (!controller.signal.aborted) setAddons(body.data);
      })
      .catch(() => { if (!controller.signal.aborted) setAddonsError(true); })
      .finally(() => { if (!controller.signal.aborted) setAddonsLoading(false); });
    return () => controller.abort();
  }, [available, game.id, addonsAttempt]);
  const selectedAddons = addons.filter(addon => selectedAddonIds.includes(addon.id))
    .map(addon => ({ addonId: addon.id, titleFa: addon.titleFa, priceToman: addon.priceToman }));
  const addonsTotal = selectedAddons.reduce((sum, addon) => sum + addon.priceToman, 0);
  const plans = game.installmentSupported && !game.isComingSoon ? buildPlanCatalog(store.paymentPlans.filter(p => !game.paymentPlanIds || game.paymentPlanIds.includes(p.id))) : [cashPlan()];
  const [paymentMethod, setPaymentMethod] = useState<StorePaymentMethod>('card_to_card');
  const [onitoPlanId, setOnitoPlanId] = useState(CASH_PLAN_ID);
  const [quantity, setQuantity] = useState(1);
  const price = game.priceToman + (edition?.priceModifierToman || 0);
  const baseToman = price * quantity + addonsTotal;
  const gatewayOptions = productGatewayOptions(game, baseToman);
  const gateway = gatewayOptions.find(option => option.id === paymentMethod);
  const plan = (!gateway && plans.find(p => p.id === onitoPlanId)) || plans[0];
  const originalPrice = game.originalPriceToman && game.originalPriceToman > game.priceToman ? game.originalPriceToman + (edition?.priceModifierToman || 0) : price;
  const cashbackPercent = plan.cashbackEnabled === false ? 0 : (game.cashbackPercent || 0);
  const canBuy = available && !addonsLoading && !addonsError;
  const [view, setView] = useState(0);
  const [reviewsCount, setReviewsCount] = useState(game.reviewsCount || 0);
  const discount = (originalPrice - price) * quantity;
  const cashback = Math.round((price * quantity + addonsTotal) * cashbackPercent / 100);
  const zoom = useRef<HTMLDialogElement>(null);
  const images = [game.images.cover, ...game.images.gallery].filter(Boolean);
  const art = <LiveImage src={images[view]} alt={game.titleFa} className={s.realImage} />;
  const breakdown = calculateInstallmentBreakdown(baseToman, plan);
  const displayPrice = gateway?.totalToman ?? breakdown.totalPayableToman;
  const paymentRadio = { name: 'product-payment-method', disabled: false };
  function add() {
    if (canBuy) store.addGame(game, edition, plan.installmentCount > 1 ? plan : undefined, quantity, selectedAddons, gateway?.id ?? 'card_to_card');
  }
  const displayOriginalPrice = originalPrice * quantity + addonsTotal;
  const displayDiscountPercent = displayOriginalPrice > displayPrice ? Math.round((1 - displayPrice / displayOriginalPrice) * 100) : 0;
  return <main className={`${s.main} ${s.productPage}`}>
    <nav className={s.breadcrumb} aria-label="مسیر صفحه"><Link href="/design-preview">خانه</Link><ChevronLeft size={13} /><Link href="/design-preview/shop">بازی‌های رومیزی</Link><ChevronLeft size={13} /><span aria-current="page">{game.titleFa}</span></nav>

    <section className={s.product} aria-labelledby="product-title">
      <div className={s.gallery}>
        <div className={s.stage}><button className={s.imageButton} onClick={() => zoom.current?.showModal()} aria-label="بزرگ‌نمایی تصویر جعبه">{art}<span><ZoomIn size={16} /> نگاه نزدیک‌تر</span></button><span className={s.galleryCaption}>{game.titleEn}</span></div>
        <div className={s.galleryBottom}><div className={s.thumbnails}>{images.map((image, index) => <button key={index} onClick={() => setView(index)} aria-pressed={view === index} className={view === index ? s.chosen : ''}><LiveImage src={image} alt={`${game.titleFa} · ${money(index + 1)}`} className={s.realImage} /></button>)}</div><p>تصاویر محصول</p></div>
      </div>
      <div className={s.info}>
        <div className={s.category}><Leaf size={15} /> {game.categories.map(categoryLabelFa).join("، ")} <span> / </span> {game.mechanisms.map(mechanismLabelFa).join("، ")}</div>
        <div className={s.titleRow}><h1 id="product-title">{game.titleFa}</h1><span lang="en">{game.titleEn}</span></div>
        <p className={s.subtitle}>{game.shortDescriptionFa}</p>
        <div className={s.rating}><Star size={15} fill="currentColor" /><strong>{money(game.rating || 0)}</strong><span>{money(reviewsCount)} دیدگاه</span></div>
        <div ref={heroRef} className={s.facts}>{[[Users, 'بازیکنان', `${money(game.minPlayers)} تا ${money(game.maxPlayers)} نفر`], [Clock3, 'زمان بازی', `${money(game.minPlaytime)} تا ${money(game.maxPlaytime)} دقیقه`], [SlidersHorizontal, 'پیچیدگی', money(game.complexityWeight)], [Leaf, 'سن پیشنهادی', `${money(game.minAge)} سال به بالا`]].map(([Icon, label, value]) => { const FactIcon = Icon as typeof Users; return <div key={String(label)}><FactIcon size={20}/><small>{String(label)}</small><strong>{String(value)}</strong></div>; })}</div>
        <div className={s.purchase} id="purchase">
          <div className={s.editionHeading}><h2>نسخهٔ بازی</h2><span>{money(game.editions.length)} گزینه</span></div>
          {game.editions.map(e => <label className={s.edition} key={e.id}><input type="radio" name="edition" checked={editionId === e.id} disabled={!e.inStock} onChange={() => setEditionId(e.id)}/><span><strong>{e.name}</strong><small>{[e.publisher, e.language, e.notes, !e.inStock && 'ناموجود'].filter(Boolean).join(' · ')}</small></span>{editionId === e.id && <Check size={18}/>}</label>)}
          {available && (addonsLoading || addonsError || addons.length > 0) && <section aria-labelledby="product-addons-title" aria-busy={addonsLoading}>
            <div className={s.editionHeading}><h2 id="product-addons-title">افزودنی‌های اختیاری</h2></div>
            {addonsLoading ? <p role="status">دریافت افزودنی‌ها…</p> : addonsError ? <div role="alert"><p>دریافت افزودنی‌ها ناموفق بود.</p><button type="button" onClick={() => setAddonsAttempt(attempt => attempt + 1)}>تلاش مجدد</button></div> : addons.map(addon => <label className={s.edition} key={addon.id}>
              <input type="checkbox" checked={selectedAddonIds.includes(addon.id)} onChange={event => setSelectedAddonIds(ids => event.target.checked ? [...ids, addon.id] : ids.filter(id => id !== addon.id))}/>
              <span><strong>{addon.titleFa} · {money(addon.priceToman)} تومان</strong>{addon.descriptionFa && <small>{addon.descriptionFa}</small>}</span>
            </label>)}
            {addonsTotal > 0 && <p className={s.purchaseNote}>جمع افزودنی‌ها: {money(addonsTotal)} تومان برای این ردیف سفارش</p>}
          </section>}
          {available && (discount > 0 || cashback > 0) && <section className={s.offers} aria-label="تخفیف و کش‌بک">
            <div className={s.offerHeading}><strong>این خرید، بیشتر می‌ارزه.</strong><span>{quantity > 1 ? `برای ${money(quantity)} نسخه` : 'برای یک نسخه'}</span></div>
            <div className={s.offerCards} aria-live="polite" aria-atomic="true">
              {discount > 0 && <div className={`${s.offerCard} ${s.discountCard}`}><div className={s.offerTop}><BadgePercent size={22} /><span>{money(Math.round((1 - price / originalPrice) * 100))}٪ تخفیف</span></div><strong>{money(discount)} <small>تومان</small></strong><h3>همین حالا کمتر پرداخت کن</h3><p>مستقیم از قیمت بازی کم شده</p></div>}
              {cashback > 0 && <div className={`${s.offerCard} ${s.cashbackCard}`}><div className={s.offerTop}><Wallet size={22} /><span>{money(cashbackPercent)}٪ کش‌بک</span></div><strong>{money(cashback)} <small>تومان</small></strong><h3>اعتبار خرید بعدی تو</h3><p>اعتبار کیف پول پس از تأیید پرداخت</p></div>}
            </div>
            <div className={s.offerTotal}><span>مجموع تخفیف و اعتبار برگشتی</span><strong>{money(discount + cashback)} <small>تومان</small></strong></div>
            <p className={s.offerNote}>کش‌بک از مبلغ پرداختی این سفارش کم نمی‌شود.</p>
          </section>}
          {available && <fieldset className={s.paymentOptions}>
            <legend><span><CreditCard size={16} aria-hidden="true" /> روش‌های پرداخت</span></legend>
            <div className={s.paymentChoices}>
              <PaymentGatewayCard gateway="card_to_card" selected={!gateway} totalToman={breakdown.totalPayableToman}
                radio={paymentRadio} onSelect={() => setPaymentMethod('card_to_card')} />
              {!gateway && plans.length > 1 && (
                <fieldset className={s.onitoPlans}>
                  <legend>شرایط کارت‌به‌کارت</legend>
                  {plans.map(option => (
                    <label className={s.edition} key={option.id}>
                      <input type="radio" name="onito-payment-plan" checked={plan.id === option.id}
                        onChange={() => setOnitoPlanId(option.id)} />
                      <span><strong>{option.title}</strong><small>{option.descriptionFa}</small></span>
                    </label>
                  ))}
                  {plan.installmentCount > 1 && (
                    <ol className={s.paymentSchedule} aria-label="مبلغ و زمان‌بندی اقساط">
                      {breakdown.stages.map(stage => (
                        <li key={stage.stageNumber}>
                          <span><strong>{stage.stageName}</strong> · {stage.dueDateDescription}</span>
                          <strong>{formatToman(stage.amountToman)}</strong>
                        </li>
                      ))}
                    </ol>
                  )}
                </fieldset>
              )}
              {gatewayOptions.map(option => <PaymentGatewayCard
                key={option.id}
                gateway={option.id}
                selected={gateway?.id === option.id}
                totalToman={option.totalToman}
                fee={{ percent: option.percent, amountToman: option.feeToman }}
                radio={paymentRadio}
                onSelect={() => setPaymentMethod(option.id)}
              />)}
            </div>
          </fieldset>}
          <div className={s.priceRow}>
            {available ? <>
              <span className={s.stock}><span /> موجود</span>
              <div aria-live="polite" aria-atomic="true">
                <span className={s.oldPrice}>
                  <del>{displayOriginalPrice > displayPrice ? money(displayOriginalPrice) : ''}</del>
                  {displayOriginalPrice > displayPrice && <b>{money(displayDiscountPercent)}٪</b>}
                </span>
                <strong className={s.price}>{money(displayPrice)} <small>تومان</small></strong>
              </div>
            </> : <strong className={s.price}>{game.isComingSoon ? 'به‌زودی' : 'ناموجود'}</strong>}
          </div>
          {available && <div className={s.buyRow}><div className={s.quantity}><button disabled={quantity <= 1} onClick={() => setQuantity(q => q - 1)} aria-label="کاهش تعداد"><Minus size={17} /></button><output aria-label="تعداد انتخاب‌شده" aria-live="polite">{money(quantity)}</output><button disabled={quantity >= (game.stockCount ?? 99)} onClick={() => setQuantity(q => q + 1)} aria-label="افزایش تعداد"><Plus size={17} /></button></div><button className={s.buy} disabled={!canBuy} onClick={add}><ShoppingBag size={19} /> افزودن به سبد <ArrowLeft size={17} /></button></div>}
          {available && <p className={s.purchaseNote}>قیمت برای {quantity === 1 ? 'یک' : money(quantity)} نسخه{addonsTotal > 0 ? ' به همراه افزودنی‌های انتخاب‌شده' : ''}{gateway ? ` با احتساب کارمزد ${gateway.name}` : breakdown.interestAmountToman > 0 ? ' با احتساب هزینهٔ طرح پرداخت' : ''} است. هزینهٔ ارسال در مرحلهٔ تحویل مشخص می‌شود.</p>}
        </div>
        <div className={s.assurances}><span><Truck size={18} /> ارسال به سراسر ایران</span><span><PackageCheck size={18} /> بررسی مشخصات پیش از خرید</span></div>
      </div>
    </section>
    <DetailSections label="اطلاعات محصول" items={[['purchase','قیمت و خرید'],['about-game','دربارهٔ بازی'],['game-specs','مشخصات'],['box-contents','داخل جعبه'],['game-reviews','دیدگاه‌ها']]} />
    <section className={s.about} id="about-game"><aside className={s.goodFor}><Leaf size={29}/><h3>ویژگی‌های بازی</h3><ul>{game.featuresFa.map(item => <li key={item}>{item}</li>)}</ul><span>مکانیزم‌ها: {game.mechanisms.map(mechanismLabelFa).join('، ')}</span></aside><div><span className={s.eyebrow}>دربارهٔ {game.titleFa}</span><h2>{game.titleFa}</h2><RichText text={game.descriptionFa} className={s.aboutCopy}/></div></section>
    <div className={s.detailsGrid}><section id="game-specs" className={s.specCard}><h2>بازی در یک نگاه</h2><dl>{[['تعداد بازیکنان', `${money(game.minPlayers)} تا ${money(game.maxPlayers)} نفر`], ['زمان بازی', `${money(game.minPlaytime)} تا ${money(game.maxPlaytime)} دقیقه`], ['سن پیشنهادی', `${money(game.minAge)}+`], ['ناشر', game.vendor?.nameFa || ''], ['نوع بازی', game.categories.map(categoryLabelFa).join('، ')]].map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl><Link href={'/design-preview/vendors/' + encodeURIComponent(game.vendor?.slug || game.vendorId)}>ویترین ناشر</Link></section><section id="box-contents" className={s.specCard}><h2>داخل جعبه چه خبر است؟</h2><ul className={s.contents}>{game.contentsListFa.map(item => <li key={item}><Check size={16}/>{item}</li>)}</ul></section></div>
    <section id="game-reviews" className={s.reviews}><ProductReviews productId={game.id} productSlug={game.slug} onReviewsCount={setReviewsCount} initial={initialReviews}/></section>
    {available && <DetailPriceBar trigger={heroRef} amount={gateway?.totalToman ?? breakdown.advancePayableTodayToman} total={displayPrice} originalAmount={displayOriginalPrice > displayPrice ? displayOriginalPrice : undefined} cashbackAmount={cashback} disabled={!canBuy} onBuy={add} label="افزودن به سبد" />}
    <dialog ref={zoom} className={s.zoom} aria-label={`تصویر بزرگ ${game.titleFa}`}><button className={s.zoomClose} aria-label="بستن تصویر" onClick={() => zoom.current?.close()}><X size={22} /></button>{art}<p>{game.titleFa}</p></dialog>
  </main>;
}
