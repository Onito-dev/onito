'use client';

import { CatalogImage } from './CatalogImage';
import { type SearchItem } from '../lib/search-client';
import { useState } from 'react';

export function SearchArtwork({ item, className = '' }: { item: SearchItem; className?: string }) {
  const [failed, setFailed] = useState(false);
  return <CatalogImage src={failed ? '/placeholder-game.svg' : item.logoUrl || item.coverUrl || item.heroBannerUrl || undefined} onError={() => setFailed(true)} alt="" width={480} height={360} loading="lazy" className={`h-full w-full ${item.nameFa ? 'object-contain p-3' : 'object-cover'} ${className}`} />;
}
export function SearchHighlight({ text, query }: { text: string; query: string }) {
  const normalize = (value: string) => value.toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
  const q = normalize(query.trim());
  const index = q ? normalize(text).indexOf(q) : -1;
  if (index < 0) return <>{text}</>;
  return <>{text.slice(0, index)}<mark className="rounded bg-purple-500/15 px-0.5 text-inherit">{text.slice(index, index + q.length)}</mark>{text.slice(index + q.length)}</>;
}
