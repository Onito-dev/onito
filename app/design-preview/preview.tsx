'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { StorefrontLink as Link, useStorefrontRouter, useStorefrontBase } from './live/storefront-navigation';
import CampaignPreview, { CampaignList } from './product/campaign-preview';
import SearchPreview from './search/search-preview';
import { useSearch, useRecentSearches, searchGroups, searchHref, rememberSearch } from '@/src/lib/search-client';
import { LiveImage } from './live/live-image';
import ProductPreview from './product/product-preview';
import CatalogPreview from './catalog/catalog-preview';
import { CategoryPillLabel, MobileCategoryRail } from './catalog/mobile-category-rail';
import AccountPreview from './account/account-preview';
import OrdersPreview from './orders/orders-preview';
import VendorsPreview from './vendors/vendors-preview';
import CommercePreview, { ConnectedCartDrawer as PreviewCartDrawer } from './live/connected-commerce';
import type { Outcome } from './commerce/cart-context';
import { usePreviewStore } from './live/store-context';
import { useStoreProducts, ProductArtwork } from './live/store-products';
import { useAuth } from '@/src/context/AuthContext';
import { ArrowLeft, ArrowUpLeft, BookOpen, Building2, Check, Clock3, Dices, Flame, Heart, House, Menu, Moon, PackageCheck, Plus, Search, ShieldCheck, ShoppingBag, Sparkles, Star, Store, Sun, Truck, Users, UserRound, X } from 'lucide-react';
import { useTheme } from '@/src/context/ThemeContext';
import { categoryLabelFa } from '@/src/lib/utils';
import { OnitoLogo } from '@/src/components/OnitoLogo';
import s from './preview.module.css';
import { StorefrontFooter } from './storefront-footer';
import type { HeroConfig } from '@/src/lib/home-hero';

import { products as illustrationProducts, type Product } from './catalog-data';
const money = (value: number) => value.toLocaleString('fa-IR');

function HeroTitle({ title }: { title?: string }) {
  const text = title?.trim();
  if (!text) return <>یه بازی خوب،<br /><span>دورهمیِ بهتر.</span></>;
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length === 1) {
    const comma = text.search(/[،,]/);
    if (comma >= 0 && text.slice(comma + 1).trim()) lines.splice(0, 1, text.slice(0, comma + 1), text.slice(comma + 1).trim());
    else {
      const words = text.split(/\s+/);
      if (words.length > 1) {
        const middle = Math.ceil(words.length / 2);
        lines.splice(0, 1, words.slice(0, middle).join(' '), words.slice(middle).join(' '));
      }
    }
  }
  const emphasis = lines.pop();
  return <>{lines.map((line, index) => <span className={s.heroTitleLine} key={index}>{line}<br /></span>)}<span className={s.heroTitleAccent}>{emphasis}</span></>;
}

function HeroImage({ image, index = 0 }: { image: NonNullable<HeroConfig['images']>[number]; index?: number }) {
  const picture = <img src={image.url} alt={image.alt || ''} loading={index ? 'lazy' : 'eager'} fetchPriority={index ? 'auto' : 'high'} />;
  const link = image.link;
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') ? <a href={link}>{picture}</a> : picture;
}

function Artwork({ index, className = '' }: { index: number; className?: string }) {
  return <div role="img" aria-label={`تصویر مفهومی جعبهٔ ${illustrationProducts[index % illustrationProducts.length].title}`} className={`${s.art} ${className}`} style={{ '--art-x': index % 2 ? '100%' : '0%', '--art-y': index > 1 ? '100%' : '0%' } as CSSProperties} />;
}

function HeaderSearch({ onSearch, initialValue = '' }: { onSelect: (product: Product) => void; onSearch: (query: string) => void; initialValue?: string }) {
  const router = useStorefrontRouter();
  const [value,setValue]=useState(initialValue),[open,setOpen]=useState(false),[active,setActive]=useState(-1);
  const container=useRef<HTMLDivElement>(null);
  const {data,status,retry}=useSearch(value,1,5); const {recent,clear}=useRecentSearches();
  const matches=searchGroups.flatMap(group=>(data?.[group.key]||[]).map(item=>({item,group})));
  useEffect(()=>{if(!open)return;const close=(event:PointerEvent)=>{if(!container.current?.contains(event.target as Node))setOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[open]);
  function choose(index:number){const match=matches[index];if(!match)return;rememberSearch(value);setOpen(false);router.push('/design-preview'+match.group.path+'/'+encodeURIComponent(match.item.slug||match.item.id));}
  return <div className={s.headerSearch} ref={container} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}><form role="search" aria-label="جستجوی هدر" onSubmit={event=>{event.preventDefault();setOpen(false);rememberSearch(value);onSearch(value);}}><Search size={18}/><input role="combobox" aria-label="جستجوی بازی در هدر" aria-expanded={open} aria-autocomplete="list" aria-controls={open?'preview-search-results':undefined} aria-activedescendant={open&&active>=0?'preview-search-'+active:undefined} autoComplete="off" value={value} maxLength={100} placeholder="دنبال چه بازی‌ای می‌گردی؟" onFocus={()=>setOpen(true)} onChange={e=>{setValue(e.target.value);setOpen(true);setActive(-1);}} onKeyDown={e=>{if(e.key==='Escape')setOpen(false);if(['ArrowDown','ArrowUp'].includes(e.key)&&matches.length){e.preventDefault();setActive(i=>e.key==='ArrowDown'?(i+1)%matches.length:(i<=0?matches.length-1:i-1));}if(e.key==='Enter'&&open&&active>=0&&matches[active]){e.preventDefault();choose(active);}}}/>{value&&<button type="button" aria-label="پاک کردن جستجوی هدر" onClick={()=>{setValue('');setActive(-1);}}><X size={15}/></button>}<button type="submit" aria-label="نمایش نتایج جستجوی هدر"><ArrowLeft size={18}/></button></form>{open&&<div className={s.searchSuggestions}><div className={s.suggestionHeading}>{value.trim()?'نتایج جستجو':'جستجوهای اخیر'}</div><div id="preview-search-results" role="listbox" aria-label="پیشنهادهای جستجوی هدر">{matches.map(({item,group},index)=><button type="button" role="option" aria-selected={active===index} id={'preview-search-'+index} key={group.key+item.id} className={active===index?s.searchOptionActive:''} onClick={()=>choose(index)}><LiveImage src={item.coverUrl||item.heroBannerUrl||item.logoUrl||undefined} alt={item.titleFa||item.nameFa||''}/><span><strong>{item.titleFa||item.nameFa}</strong><small>{group.singular}</small></span><ArrowUpLeft size={16}/></button>)}</div>{status==='loading'&&<p className={s.searchNoResults} role="status">در حال جستجو…</p>}{status==='error'&&<button type="button" onClick={retry}>تلاش مجدد</button>}{status==='ready'&&!matches.length&&<p className={s.searchNoResults}>نتیجه‌ای پیدا نشد.</p>}{!value.trim()&&<div className={s.searchHelp}>{recent.map(q=><button type="button" key={q} onClick={()=>{setValue(q);onSearch(q);setOpen(false);}}>{q}</button>)}{!!recent.length&&<button type="button" onClick={clear}>پاک‌کردن جستجوهای اخیر</button>}</div>}<div className={s.searchHelp}>↑ ↓ انتخاب · Enter نمایش · Esc بستن</div></div>}</div>;
}

export default function DesignPreview({ productPage = false, catalogMode, catalogCategory = '', initialQuery = '', accountMode, ordersPage = false, orderId, vendorsPage = false, vendorSlug, commerceMode, paymentOutcome, campaignsPage = false, initialGame, initialReviews, hero }: { hero?: HeroConfig | null; initialGame?: import('@/src/types').BoardGame; initialReviews?: import('@/src/lib/reviews').InitialReviews; campaignsPage?: boolean; productPage?: boolean; catalogMode?: 'shop' | 'categories' | 'category' | 'search'; catalogCategory?: string; initialQuery?: string; accountMode?: 'login' | 'register' | 'account'; ordersPage?: boolean; orderId?: string; vendorsPage?: boolean; vendorSlug?: string; commerceMode?: "cart" | "checkout" | "payment" | "result"; paymentOutcome?: Outcome }) {
  const router = useStorefrontRouter();
  const store = usePreviewStore();
  const isPreview = !!useStorefrontBase();
  const products = useStoreProducts();
  const { isAuthenticated } = useAuth();
  const { mode, toggleMode } = useTheme();
  const [slide, setSlide] = useState(0);
  const heroImages = Array.isArray(hero?.images)
    ? hero.images.filter(image => image && typeof image.url === 'string' && /^(https?:\/\/|\/(?!\/))/i.test(image.url)).slice(0, 8)
    : [];
  const singleHeroImage = hero?.mode === 'image' ? heroImages[0] : undefined;
  const [query, setQuery] = useState('');
  useEffect(() => { setQuery(new URLSearchParams(window.location.search).get('search') || ''); }, []);
  const [category, setCategory] = useState('همهٔ بازی‌ها');
  const featuredCategories = ['همهٔ بازی‌ها', ...new Set(products.flatMap(p => p.game.categories.map(categoryLabelFa)))].slice(0, 6);

  const [menu, setMenu] = useState(false);
  const { cartOpen, setCartOpen } = store;
  const toast = '';
  const count = store.items.reduce((a, b) => a + b.quantity, 0);
  const visible = products.filter(p => (category === 'همهٔ بازی‌ها' || p.game.categories.map(categoryLabelFa).includes(category)) && `${p.title} ${p.english} ${p.category}`.toLowerCase().includes(query.trim().toLowerCase()));
  function add(product: Product) {
    store.selectGame(product.id);
  }
  function openProduct(product: Product) { store.selectGame(product.id); }

  function openCart() { setCartOpen(true); }

  return <div className={`${s.page} ${productPage ? s.productPage : ''}`} data-design-preview>
    {isPreview && !commerceMode && <div className={s.previewNotice}>پیش‌نمایش طراحی جدید <span>— متصل به فروشگاه اونیتو</span><Link href="/">مقایسه با سایت فعلی <ArrowUpLeft size={13} /></Link></div>}
    {commerceMode ? <header className={s.purchaseHeader}><Link href="/design-preview" className={s.brand} aria-label="اونیتو، صفحهٔ اصلی"><OnitoLogo size={36} decorative /><strong>اونیتو</strong></Link><span>خرید از فروشگاه اونیتو</span><button className={s.iconButton} onClick={toggleMode} aria-label={mode === 'dark' ? 'فعال کردن تم روشن' : 'فعال کردن تم تاریک'}>{mode === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button></header> : <><header className={s.header}>
      <div className={s.headerInner}>
        <Link href="/design-preview" className={s.brand} aria-label="اونیتو، صفحهٔ اصلی"><OnitoLogo size={52} decorative /><strong>اونیتو</strong></Link>
        <HeaderSearch key={initialQuery} initialValue={initialQuery} onSelect={openProduct} onSearch={value => router.push(`/design-preview/search?q=${encodeURIComponent(value.trim())}`)} />
        <div className={s.headerActions}><button className={s.iconButton} onClick={toggleMode} aria-label={mode === 'dark' ? 'فعال کردن تم روشن' : 'فعال کردن تم تاریک'} title={mode === 'dark' ? 'تم روشن' : 'تم تاریک'}>{mode === 'dark' ? <Sun size={20} /> : <Moon size={20} />}</button><Link href={isAuthenticated ? "/design-preview/account" : "/design-preview/login"} className={s.account} aria-label={isAuthenticated ? "حساب کاربری" : "ورود یا ثبت‌نام"}><UserRound size={19} /><span>{isAuthenticated ? "حساب من" : "ورود / ثبت‌نام"}</span></Link><span className={s.actionDivider} /><button className={s.iconButton} aria-label={`سبد خرید، ${count} کالا`} onClick={openCart}><ShoppingBag size={21} />{count > 0 && <span className={s.cartCount}>{money(count)}</span>}</button><button className={`${s.iconButton} ${s.menuButton}`} aria-label={menu ? 'بستن منو' : 'باز کردن منو'} aria-expanded={menu} aria-controls="preview-mobile-menu" onClick={() => setMenu(!menu)}>{menu ? <X size={22} /> : <Menu size={22} />}</button></div>
      </div>
      <div className={s.navbar}><nav className={s.desktopNav} aria-label="منوی اصلی"><Link href="/design-preview" className={productPage || campaignsPage || catalogMode || accountMode || ordersPage || vendorsPage || commerceMode ? undefined : s.current} aria-current={productPage || campaignsPage || catalogMode || accountMode || ordersPage || vendorsPage || commerceMode ? undefined : "page"}><House size={16} />خانه</Link><Link href="/design-preview/shop" className={productPage || campaignsPage || catalogMode && catalogMode !== "categories" ? s.current : undefined}><Store size={16} />فروشگاه بازی‌ها</Link><Link href="/design-preview/kickstarter"><Flame size={16} />پیش‌خرید <span className={s.navDot} /></Link><Link href="/design-preview/categories">دسته‌بندی‌ها</Link><Link href="/design-preview/vendors" className={vendorsPage ? s.current : undefined}><Building2 size={16} />ناشران</Link><Link href="/blog"><BookOpen size={16} />مجلهٔ اونیتو</Link></nav><Link href="/design-preview/orders" className={s.trackOrder}><PackageCheck size={15} />پیگیری سفارش</Link></div>
      {menu && <nav className={s.mobileMenu} id="preview-mobile-menu" aria-label="منوی موبایل"><Link href="/design-preview" onClick={() => setMenu(false)}>خانه</Link><Link href="/design-preview/shop" onClick={() => setMenu(false)}>فروشگاه بازی‌ها</Link><Link href="/design-preview/kickstarter" onClick={() => setMenu(false)}>پیش‌خرید</Link><Link href="/design-preview/categories">دسته‌بندی‌ها</Link><Link href="/design-preview/vendors">ناشران</Link><Link href="/blog">مجلهٔ اونیتو</Link><Link href="/design-preview/orders">پیگیری سفارش</Link></nav>}
    </header></>}

    {store.loading && (productPage || campaignsPage || !!catalogMode || vendorsPage) && !commerceMode && !accountMode && !ordersPage ? <main className={s.container}><p role="status">در حال دریافت اطلاعات فروشگاه…</p></main> : store.catalogError && (productPage || campaignsPage || !!catalogMode || vendorsPage) && !commerceMode && !accountMode && !ordersPage ? <main className={s.container}><p role="alert">دریافت اطلاعات فروشگاه ممکن نشد.</p><button className={s.primary} onClick={() => window.location.reload()}>تلاش مجدد</button></main> : store.selectedCampaign ? <CampaignPreview /> : campaignsPage ? <CampaignList standalone /> : commerceMode ? <CommercePreview /> : vendorsPage ? <VendorsPreview key={vendorSlug || "directory"} slug={vendorSlug} onSelect={id => { const p = products.find(item => item.id === id); if (p) openProduct(p); }} onAdd={id => { const p = products.find(item => item.id === id); if (p) add(p); }} /> : ordersPage ? <OrdersPreview orderId={orderId} /> : accountMode ? <AccountPreview key={accountMode} mode={accountMode} /> : productPage ? <ProductPreview initialGame={initialGame} initialReviews={initialReviews} /> : catalogMode === "search" ? <SearchPreview query={initialQuery} /> : catalogMode ? <CatalogPreview key={`${catalogMode}-${catalogCategory}-${initialQuery}`} mode={catalogMode} category={catalogCategory} initialQuery={initialQuery} onSelect={id => { const p = products.find(item => item.id === id); if (p) openProduct(p); }} onAdd={id => { const p = products.find(item => item.id === id); if (p) add(p); }} /> : <main className={s.container}>
      <section className={`${s.hero} ${hero?.layout === 'reverse' ? s.heroReverse : hero?.layout === 'centered' ? s.heroCentered : ''} ${singleHeroImage ? s.heroSingle : ''}`} aria-labelledby="hero-title">
        {singleHeroImage && <div className={`${s.heroVisual} ${s.heroBanner}`}><HeroImage image={singleHeroImage} /></div>}
        <div className={s.heroCopy}>
          <span className={s.eyebrow}><span /> برای لحظه‌هایی که کنار همیم</span>
          <h1 id="hero-title"><HeroTitle title={hero?.title} /></h1>
          <p>{hero?.description || <>گوشی‌ها کنار، بازی‌ها روی میز!<br />بازی بعدی دورهمی‌ات رو از اونیتو پیدا کن.</>}</p>
          <div className={s.heroActions}><Link href={hero?.buttonUrl?.startsWith('/') && !hero.buttonUrl.startsWith('//') ? hero.buttonUrl : "/design-preview/shop"} className={s.primary}>{hero?.buttonText || "بازی‌ات رو پیدا کن"} <ArrowLeft size={18} /></Link><Link href="/design-preview/kickstarter" className={s.textLink}>کشف پیش‌خریدها <ArrowUpLeft size={17} /></Link></div>
          <div className={s.heroFootnote}><span className={s.miniDice}><Dices size={16} /></span> از اولین بازی تا رقابت‌های جدی، کنار هم.</div>
        </div>
        {!singleHeroImage && <div className={s.heroVisual}>
          <span className={s.orbitOne} /><span className={s.orbitTwo} />
          <span className={s.heroStar}><Sparkles size={30} strokeWidth={1.2} /></span>
          {hero?.mode === 'slider' && heroImages.length > 0 ? <div className={s.heroSlides} aria-label="تصاویر معرفی">
            {heroImages.map((image, index) => <div key={index} hidden={index !== slide} className={s.heroSlide}><HeroImage image={image} index={index} /></div>)}
            {heroImages.length > 1 && <div className={s.heroDots} aria-label="انتخاب تصویر">{heroImages.map((_, index) => <button key={index} type="button" aria-label={`تصویر ${index + 1}`} aria-pressed={slide === index} onClick={() => setSlide(index)}>{index + 1}</button>)}</div>}
          </div> : <><div className={s.backBox}>{hero?.productImages?.[1]?.url ? <img className={s.heroProductImage} src={hero.productImages[1].url} alt={hero.productImages[1].alt || ''} width="243" height="243" /> : hero?.products?.[1]?.coverUrl ? <a href={'/shop/' + encodeURIComponent(hero.products[1].slug)}><img className={s.heroProductImage} src={hero.products[1].coverUrl} alt={hero.products[1].titleFa} width="243" height="243" /></a> : <Artwork index={1} />}</div><div className={s.frontBox}>{hero?.productImages?.[0]?.url ? <img className={s.heroProductImage} src={hero.productImages[0].url} alt={hero.productImages[0].alt || ''} width="243" height="243" fetchPriority="high" /> : hero?.products?.[0]?.coverUrl ? <a href={'/shop/' + encodeURIComponent(hero.products[0].slug)}><img className={s.heroProductImage} src={hero.products[0].coverUrl} alt={hero.products[0].titleFa} width="243" height="243" fetchPriority="high" /></a> : <Artwork index={0} />}</div></>}
          <div className={s.floatingLabel}><span><Heart size={16} fill="currentColor" /></span><div><strong>خاطره بساز، هر بار یه جور</strong><small>انتخاب‌های کوچک، لحظه‌های ماندگار</small></div></div>
          <span className={s.visualCaption}>GOOD GAMES. GREAT COMPANY.</span>
        </div>}
      </section>

      <div className={s.promises}><span><Truck size={18} /> ارسال به سراسر ایران</span><span><PackageCheck size={18} /> مشخصات کامل هر بازی</span><span><ShieldCheck size={18} /> همکاری مستقیم با ناشران</span><Link href="/design-preview/kickstarter"><Flame size={18} /> پیش‌خرید با پرداخت مرحله‌ای <ArrowLeft size={14} /></Link></div>

      <section id="games" className={s.gamesSection} aria-labelledby="games-title">
        <div className={s.sectionHeading}><div><span className={s.kicker}>انتخاب بعدیِ میز بازی تو</span><h2 id="games-title">بازی خوب، اینجاست<span>.</span></h2></div><Link href="/design-preview/shop" className={s.viewAll}>همهٔ بازی‌ها <ArrowLeft size={17} /></Link></div>
        <div className={s.toolbar}>
          <div className={s.tabs} role="group" aria-label="دسته‌بندی بازی‌ها">
            {featuredCategories.map(name => <button key={name} onClick={() => setCategory(name)} aria-pressed={category === name} className={category === name ? s.activeTab : ''}>{name}</button>)}
          </div>
          {featuredCategories.length > 1 && <MobileCategoryRail>
            {featuredCategories.map(name => <button type="button" key={name} onClick={() => setCategory(name)} aria-pressed={category === name}><CategoryPillLabel name={name} /></button>)}
            <Link href="/design-preview/categories"><CategoryPillLabel name="همهٔ دسته‌بندی‌ها" /></Link>
          </MobileCategoryRail>}
          <label className={s.search}><Search size={18} /><input aria-label="جستجو در بازی‌ها" value={query} onChange={e => setQuery(e.target.value)} placeholder="دنبال چه بازی‌ای می‌گردی؟" />{query && <button aria-label="پاک کردن جستجو" onClick={() => setQuery('')}><X size={16} /></button>}</label>
        </div>
        <div className={s.productGrid}>
          {visible.slice(0, 4).map(product => <article className={s.product} key={product.id}>
            <Link className={s.productArt} style={{ background: product.tint }} href={"/design-preview/shop/" + encodeURIComponent(product.game.slug || product.id)} aria-label={`مشاهدهٔ ${product.title}`}><ProductArtwork product={product} />{product.game.inStock && !product.game.isComingSoon && product.old > 0 && <span className={s.discount}>{money(Math.round((1 - product.price / product.old) * 100))}٪</span>}<span className={s.productArtArrow}><ArrowUpLeft size={18} /></span></Link>
            <div className={s.productBody}><div className={s.productMeta}><span>{product.category}</span><span className={s.rating}><Star size={13} fill="currentColor" />{product.rating}</span></div><h3><Link href={"/design-preview/shop/" + encodeURIComponent(product.game.slug || product.id)}>{product.title}</Link></h3><p className={s.productSubtitle}>{product.subtitle}</p><div className={s.specs}><span><Users size={14} />{product.players}</span><span><Clock3 size={14} />{product.time}</span></div><div className={s.productBottom}><div className={s.price}>{product.game.isComingSoon ? <strong>به‌زودی</strong> : !product.game.inStock ? <strong>ناموجود</strong> : <>{product.old > 0 ? <del>{money(product.old)}</del> : <span className={s.inStock}><span /> موجود</span>}<strong>{money(product.price)} <small>تومان</small></strong></>}</div><button className={s.addButton} disabled={!product.game.inStock || product.game.isComingSoon} onClick={() => add(product)} aria-label={`انتخاب نسخه و پرداخت ${product.title}`}><Plus size={21} /></button></div></div>
          </article>)}
        </div>
        {visible.length === 0 && <div className={s.empty}><Search size={28} /><p>بازی‌ای برای این انتخاب پیدا نشد.</p><button onClick={() => { setQuery(''); setCategory('همهٔ بازی‌ها'); }}>نمایش همهٔ بازی‌ها</button></div>}
      </section>

      <section className={s.campaign} id="preorder" aria-labelledby="preorder-title"><div className={s.campaignCopy}><span className={s.campaignBadge}><Flame size={15} /> دنیای پیش‌خرید اونیتو</span><h2 id="preorder-title">در ساختن بازی بعدی،<br /><span>تو هم سهیم باش.</span></h2><p>بازی‌های تازه را زودتر کشف کن، مستقیم از ناشر حمایت کن<br className={s.desktopBreak} /> و با پرداخت مرحله‌ای، به جمع اولین بازیکن‌ها بپیوند.</p><Link href="/design-preview/kickstarter" className={s.campaignLink}>کشف پروژه‌های پیش‌خرید <ArrowLeft size={18} /></Link><span className={s.campaignNote}><ShieldCheck size={14} /> شرایط و زمان تحویل، شفاف در صفحهٔ هر پروژه</span></div><div className={s.campaignVisual}><Artwork index={3} /><span className={s.campaignSticker}><Sparkles size={19} /><strong>قصهٔ بعدی<br />از اینجا شروع می‌شه</strong></span></div></section>

      <section className={s.guide}><span className={s.guideIcon}><BookOpen size={26} /></span><div><h2>هنوز نمی‌دونی کدوم بازی رو انتخاب کنی؟</h2><p>توی مجلهٔ اونیتو، بازی مناسب جمع خودت رو پیدا کن.</p></div><Link href="/blog">بریم سراغ راهنمای بازی <ArrowLeft size={17} /></Link></section>
    </main>}

    {!commerceMode && <StorefrontFooter />}

    {!productPage && !commerceMode && <nav className={s.bottomNav} aria-label="ناوبری پایین موبایل"><Link href="/design-preview" aria-current={!catalogMode && !campaignsPage && !accountMode && !ordersPage && !vendorsPage && !commerceMode ? "page" : undefined} className={!catalogMode && !campaignsPage && !accountMode && !ordersPage && !vendorsPage && !commerceMode ? s.bottomActive : undefined}><House size={21} /><span>خانه</span></Link><Link href="/design-preview/kickstarter"><Flame size={21} /><span>پیش‌خرید</span></Link><Link href="/design-preview/shop" className={s.bottomShop}><span className={s.bottomShopIcon}><Store size={22} /></span><span>فروشگاه</span></Link><Link href="/design-preview/vendors" className={vendorsPage ? s.bottomActive : undefined}><Building2 size={21} /><span>ناشران</span></Link><Link href="/design-preview/account" className={accountMode || ordersPage ? s.bottomActive : undefined} aria-current={accountMode === "account" ? "page" : undefined}><UserRound size={21} /><span>پروفایل</span></Link></nav>}

    <div className={`${s.toast} ${(store.toast || toast) ? s.toastVisible : ''}`} role="status" aria-live="polite">{(store.toast || toast) && <><Check size={18} />{store.toast || toast}</>}</div>
    <PreviewCartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />

  </div>;
}
