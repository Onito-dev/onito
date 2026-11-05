'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { ArrowLeft, ShoppingBag } from 'lucide-react';
import s from './detail-docking.module.css';

export function DetailSections({ items, label }: { items: [string, string][]; label: string }) {
  const marker = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const [position, setPosition] = useState({ top: 0, docked: false, mobile: false, left: 0, width: 0, height: 0 });
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-design-preview] > header');
    if (!header) return;
    const search = header.querySelector<HTMLElement>('form[aria-label="جستجوی هدر"]');
    let frame = 0;
    const measure = () => {
      frame = 0;
      const mobile = window.matchMedia('(max-width:760px)').matches;
      const top = mobile && search
        ? search.getBoundingClientRect().top - header.getBoundingClientRect().top - 6
        : header.getBoundingClientRect().height;
      const bounds = marker.current?.getBoundingClientRect();
      if (!bounds) return;
      const next = { top, docked: bounds.top <= top, mobile, left: bounds.left, width: bounds.width, height: nav.current?.offsetHeight || 0 };
      setPosition(previous => Object.keys(next).every(key => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const observer = new ResizeObserver(schedule);
    observer.observe(header);
    if (nav.current) observer.observe(nav.current);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    measure();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); };
  }, []);

  return <div ref={marker} className={s.sectionSlot} style={{ height: position.height || undefined }}><nav ref={nav} className={`${s.sections} ${position.docked ? s.docked : ''}`} style={position.docked ? { top: position.top, left: position.left, width: position.width } : undefined} data-detail-nav-docked={position.docked && position.mobile} aria-label={label}>
    {items.map(([id, text]) => <a key={id} href={'#' + id} onClick={event => {
      const target = document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      window.history.replaceState(null, '', '#' + id);
      window.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - position.top - (nav.current?.offsetHeight || 0) - 12), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }}>{text}</a>)}
  </nav></div>;
}

export function DetailPriceBar({ trigger, amount, total, originalAmount, cashbackAmount, disabled, onBuy, label }: {
  trigger: RefObject<HTMLDivElement | null>; amount: number; total: number; originalAmount?: number; cashbackAmount?: number; disabled: boolean; onBuy: () => void; label: string;
}) {
  const [visible, setVisible] = useState(false);
  const [bottom, setBottom] = useState(0);
  useEffect(() => {
    if (!trigger.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(!entry.isIntersecting && entry.boundingClientRect.bottom < 0));
    observer.observe(trigger.current);
    return () => observer.disconnect();
  }, [trigger]);
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('nav[aria-label="ناوبری پایین موبایل"]');
    if (!nav) return;
    const observer = new ResizeObserver(() => setBottom(nav.getBoundingClientRect().height));
    observer.observe(nav);
    setBottom(nav.getBoundingClientRect().height);
    return () => observer.disconnect();
  }, []);
  return <div className={`${s.priceBar} ${visible ? s.visible : ''}`} style={{ bottom }} data-bottom-nav={bottom > 0} aria-hidden={!visible}>
    <div className={s.priceInner}><div className={s.amount}><span>پرداخت امروز</span><strong>{amount.toLocaleString('fa-IR')} <small>تومان</small></strong>{total !== amount && <small>مجموع {total.toLocaleString('fa-IR')} تومان</small>}{originalAmount != null && <small>قیمت اصلی <del>{originalAmount.toLocaleString('fa-IR')} تومان</del></small>}{!!cashbackAmount && <small className={s.gift}>هدیه اونیتو: {cashbackAmount.toLocaleString('fa-IR')} تومان</small>}</div><button type="button" disabled={disabled} onClick={onBuy}><ShoppingBag size={18} />{label}<ArrowLeft size={17} /></button></div>
  </div>;
}
