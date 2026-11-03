'use client';

import { ArrowLeft, ArrowUp, ArrowUpLeft, Dices, Heart, MessageCircle, Phone, Send, ShieldCheck } from 'lucide-react';
import { OnitoLogo } from '@/src/components/OnitoLogo';
import { StorefrontLink as Link } from './live/storefront-navigation';
import s from './storefront-footer.module.css';

const enamadCode = 'zNDUvWqlOln6mddb13rof4f8WVqc5BtQ';
const browseLinks = [
  ['/design-preview/shop', 'فروشگاه بازی‌ها'],
  ['/design-preview/kickstarter', 'کمپین‌های پیش‌خرید'],
  ['/design-preview/vendors', 'ناشران بازی'],
  ['/design-preview/categories', 'دسته‌بندی بازی‌ها'],
];
const helpLinks = [
  ['/design-preview/orders', 'پیگیری سفارش'],
  ['/design-preview/profile', 'حساب کاربری'],
  ['/pages', 'راهنمای خرید و اطلاعات فروشگاه'],
  ['/blog', 'مجلهٔ اونیتو'],
];

export function StorefrontFooter() {
  return (
    <footer className={s.footer} aria-label="پایین صفحهٔ اونیتو">
      <div className={s.inner}>
        <section className={s.invitation} aria-labelledby="footer-invitation">
          <div className={s.invitationCopy}>
            <span className={s.dice}><Dices size={30} aria-hidden="true" /></span>
            <div><span className={s.eyebrow}>بازی، بهانهٔ با هم بودن</span><h2 id="footer-invitation">دورهمی بعدی، از اینجا شروع می‌شه.</h2></div>
          </div>
          <a href="https://t.me/OnitoBG" target="_blank" rel="noopener noreferrer" className={s.join}>
            <Send size={18} aria-hidden="true" /> همراه اونیتو در تلگرام <ArrowUpLeft size={18} aria-hidden="true" />
          </a>
        </section>

        <div className={s.grid}>
          <div className={s.brand}>
            <Link href="/design-preview" aria-label="اونیتو، صفحهٔ اصلی" className={s.logo}><OnitoLogo variant="wordmark" size={60} decorative /></Link>
            <h2>یک بازی خوب، یک جمعِ خوب.</h2>
            <p>از کشف بازی‌های رومیزی تا همراهی با ناشران در پیش‌خرید؛ اونیتو کنار شماست تا بهانه‌های بیشتری برای دور هم بودن پیدا کنید.</p>
            <span className={s.signature}><Heart size={15} aria-hidden="true" /> برای دوست‌داران بازی‌های رومیزی</span>
          </div>

          <div className={s.navigation}>
            <nav aria-labelledby="footer-discover"><h3 id="footer-discover">کشف اونیتو</h3>{browseLinks.map(([href, title]) => <Link key={href} href={href}>{title}</Link>)}</nav>
            <nav aria-labelledby="footer-help"><h3 id="footer-help">همراه شما</h3>{helpLinks.map(([href, title]) => <Link key={href} href={href}>{title}</Link>)}</nav>
          </div>

          <address className={s.contact}>
            <h3>با ما در ارتباط باشید</h3>
            <a href="tel:09304505212" className={s.contactLink}><span className={s.contactIcon}><Phone size={19} aria-hidden="true" /></span><span><small>تماس با اونیتو</small><bdi className={s.number}>09304505212</bdi></span><ArrowUpLeft size={16} aria-hidden="true" /></a>
            <a href="https://t.me/OnitoBG" target="_blank" rel="noopener noreferrer" className={s.contactLink}><span className={s.contactIcon}><Send size={18} aria-hidden="true" /></span><span><small>تلگرام اونیتو</small><bdi>@OnitoBG</bdi></span><ArrowUpLeft size={16} aria-hidden="true" /></a>
            <a href="https://t.me/N22Arman" target="_blank" rel="noopener noreferrer" className={s.contactLink}><span className={s.contactIcon}><MessageCircle size={19} aria-hidden="true" /></span><span><small>ادمین تلگرام</small><bdi>@N22Arman</bdi></span><ArrowUpLeft size={16} aria-hidden="true" /></a>
          </address>

          <section className={s.trust} aria-labelledby="footer-trust">
            <h3 id="footer-trust"><ShieldCheck size={18} aria-hidden="true" /> اعتماد شما، اعتبار ما</h3>
            <a className={s.seal} referrerPolicy="origin" target="_blank" rel="noopener" href={`https://trustseal.enamad.ir/?id=644653&Code=${enamadCode}`} aria-label="مشاهده و استعلام نماد اعتماد الکترونیکی اونیتو">
              {/* The trust seal must load directly from Enamad with the origin referrer. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img referrerPolicy="origin" src={`https://trustseal.enamad.ir/logo.aspx?id=644653&Code=${enamadCode}`} alt="نماد اعتماد الکترونیکی اونیتو" width={110} height={120} loading="lazy" {...{ code: enamadCode }} />
              <span>استعلام اینماد <ArrowUpLeft size={13} aria-hidden="true" /></span>
            </a>
            <p>برای مشاهدهٔ مشخصات و اعتبار نماد، روی آن بزنید.</p>
          </section>
        </div>

        <div className={s.bottom}>
          <p>تمامی حقوق این وب‌سایت متعلق به اونیتو است.</p>
          <Link href="/design-preview/shop" className={s.explore}>بازی بعدی‌ات را پیدا کن <ArrowLeft size={15} aria-hidden="true" /></Link>
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}>بازگشت به بالا <ArrowUp size={16} aria-hidden="true" /></button>
        </div>
      </div>
    </footer>
  );
}
