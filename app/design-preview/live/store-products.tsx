'use client';
import type { CSSProperties } from 'react';
import { categoryLabelFa, formatNumberFa } from '@/src/lib/utils';
import type { BoardGame } from '@/src/types';
import type { Product } from '../catalog-data';
import { usePreviewStore } from './store-context';
import { LiveImage } from './live-image';
import s from '../preview.module.css';

export type StoreProduct = Product & { game: BoardGame };
export function useStoreProducts(): StoreProduct[] {
  return usePreviewStore().games.map((game, index) => ({
    id: game.id, title: game.titleFa, english: game.titleEn, subtitle: game.shortDescriptionFa,
    category: game.categories.map(categoryLabelFa).join('، '), price: game.priceToman,
    old: game.originalPriceToman || 0, rating: game.rating ? formatNumberFa(game.rating) : '—',
    players: `${formatNumberFa(game.minPlayers)} تا ${formatNumberFa(game.maxPlayers)} نفر`,
    time: `${formatNumberFa(game.minPlaytime)} تا ${formatNumberFa(game.maxPlaytime)} دقیقه`,
    art: index, tag: '', tint: ['#e9efe6','#e8edf5','#f0ebdf','#f0e6e8'][index % 4], game,
  }));
}
export function ProductArtwork({ product, className = '' }: { product: Product; className?: string }) {
  const { games } = usePreviewStore();
  const game = games.find(g => g.id === product.id);
  return <div className={`${s.art} ${className}`} style={{ backgroundImage: 'none', display: 'grid', placeItems: 'center' } as CSSProperties}><LiveImage src={game?.images.cover} alt={product.title} className={s.realProductImage} /></div>;
}
