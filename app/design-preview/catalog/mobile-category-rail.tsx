'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Castle, ChevronLeft, ChevronRight, Compass, Dices, Grid2X2, Handshake, Leaf, PawPrint, Puzzle, Rocket, Sparkles, Swords, Tags, Users, type LucideIcon } from 'lucide-react';
import s from './mobile-category-rail.module.css';

const icons = new Map<string, LucideIcon>([
  ['همهٔ بازی‌ها', Dices],
  ['همهٔ دسته‌بندی‌ها', Grid2X2],
  ['خانوادگی', Users],
  ['مهمانی', Users],
  ['استراتژی', Castle],
  ['استراتژیک', Castle],
  ['قلمرو‌سازی', Castle],
  ['نبرد', Swords],
  ['جنگی', Swords],
  ['مینیاتوری', Puzzle],
  ['پازل', Puzzle],
  ['مشارکتی', Handshake],
  ['ماجراجویی', Compass],
  ['علمی-تخیلی', Rocket],
  ['حیوانات', PawPrint],
  ['محیط زیست', Leaf],
  ['اساطیری', Sparkles],
  ['فانتزی', Sparkles],
]);

export function CategoryPillLabel({ name }: { name: string }) {
  const Icon = icons.get(name) ?? Tags;
  return <>
    <span className={s.icon}><Icon size={15} aria-hidden="true" /></span>
    <span className={s.label}>{name}</span>
  </>;
}

export function MobileCategoryRail({ children, navigation = false }: { children: ReactNode; navigation?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const trackId = useId();
  const [scroll, setScroll] = useState({ hasMore: false, atEnd: false });

  useEffect(() => {
    const element = track.current;
    const items = element?.firstElementChild;
    const rail = element?.parentElement;
    if (!element || !items || !rail) return;

    let positionCurrentLink = true;
    const updateScroll = () => {
      if (!element.clientWidth) return;
      const hasMore = element.scrollWidth > rail.clientWidth + 2;
      if (positionCurrentLink && (!hasMore || element.clientWidth < rail.clientWidth)) {
        positionCurrentLink = false;
        const current = items.querySelector('[aria-current="page"]');
        if (current) {
          const bounds = element.getBoundingClientRect();
          const link = current.getBoundingClientRect();
          if (link.left < bounds.left) element.scrollLeft += link.right - bounds.right;
        }
      }
      const atEnd = hasMore && Math.abs(element.scrollLeft) >= element.scrollWidth - element.clientWidth - 2;
      setScroll(previous => previous.hasMore === hasMore && previous.atEnd === atEnd ? previous : { hasMore, atEnd });
    };
    const observer = new ResizeObserver(updateScroll);
    observer.observe(element);
    observer.observe(items);
    element.addEventListener('scroll', updateScroll, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', updateScroll);
    };
  }, []);

  const move = () => {
    const element = track.current;
    if (!element) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (scroll.atEnd) element.scrollTo({ left: 0, behavior });
    else element.scrollBy({ left: -element.clientWidth * 0.8, behavior });
  };

  return <div className={s.rail} dir="rtl" role={navigation ? 'navigation' : 'group'} aria-label="دسته‌بندی بازی‌ها">
    <div className={s.track} ref={track} id={trackId}>
      <div className={s.items}>{children}</div>
    </div>
    {scroll.hasMore && <button type="button" className={s.advance} aria-controls={trackId} aria-label={scroll.atEnd ? 'ابتدای دسته‌بندی‌ها' : 'دسته‌بندی‌های بعدی'} onClick={move}>
      {scroll.atEnd ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronLeft size={18} aria-hidden="true" />}
    </button>}
  </div>;
}
