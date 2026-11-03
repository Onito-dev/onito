'use client';
import { useState, useEffect } from 'react';
import { CatalogImage } from '@/src/components/CatalogImage';
import { ImageOff } from 'lucide-react';
import type { CSSProperties } from 'react';
import artwork from '../preview.module.css';
import s from './image-fallback.module.css';
export function LiveImage({ src, alt, className }: { src?: string; alt: string; className?: string }) {
  const [failed,setFailed] = useState(false);
  useEffect(()=>setFailed(false),[src]);
  if (!src || failed) {
    const title = alt.toLowerCase();
    const index = /cascadia|کاسکادیا/.test(title) ? 0 : /azul|آزول/.test(title) ? 1 : /scythe|سایث/.test(title) ? 2 : /blood rage|بلاد ریج/.test(title) ? 3 : -1;
    return index >= 0 ? <div role="img" aria-label={`تصویر مفهومی ${alt}؛ عکس محصول در دسترس نیست`} className={`${artwork.art} ${s.concept} ${className || ''}`} style={{ '--art-x': index % 2 ? '100%' : '0%', '--art-y': index > 1 ? '100%' : '0%' } as CSSProperties}><span>تصویر مفهومی</span></div>
      : <div className={`${s.missing} ${className || ''}`} role="img" aria-label={`عکس ${alt} در دسترس نیست`}><ImageOff size={26}/><span>عکس محصول در دسترس نیست</span></div>;
  }
  return <CatalogImage src={src} alt={alt} className={className} width={256} height={256} onError={()=>setFailed(true)} />;
}
