import type { BoardGame } from '../types';
import { categorySlug } from './storefront-paths';
export const normalizeCatalogText = (value: string) => value.normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').toLocaleLowerCase().trim();
export function filterCatalog(games: BoardGame[], params: URLSearchParams, pathCategory = '') {
  const category = pathCategory || params.get('category') || '';
  const number = (key: string) => { const raw = (params.get(key) || '').replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))); const n=Number(raw); return raw && Number.isFinite(n) && n>=0 ? n : undefined; };
  const min=number('min'),max=number('max'),players=number('players'),minutes=number('minutes');
  const query=normalizeCatalogText(params.get('q') || '');
  return games.filter(game => (!query || normalizeCatalogText(`${game.titleFa} ${game.titleEn} ${game.vendor?.nameFa || ''}`).includes(query))
    && (!category || game.categories.some(c=>categorySlug(c)===category || c===category))
    && (!params.get('publisher') || game.vendorId===params.get('publisher'))
    && (!params.get('mechanism') || game.mechanisms.includes(params.get('mechanism')!))
    && (params.get('available')!=='1' || game.inStock && !game.isComingSoon)
    && (params.get('installments')!=='1' || game.installmentSupported)
    && (min===undefined || game.priceToman>=min) && (max===undefined || game.priceToman<=max)
    && (players===undefined || game.minPlayers<=players && game.maxPlayers>=players)
    && (minutes===undefined || (game.maxPlaytime || game.minPlaytime)>0 && (game.maxPlaytime || game.minPlaytime)<=minutes))
    .sort((a,b)=>{
      switch(params.get('sort')) {
        case 'priceAsc': return a.priceToman-b.priceToman || a.id.localeCompare(b.id);
        case 'priceDesc': return b.priceToman-a.priceToman || a.id.localeCompare(b.id);
        case 'rating': return b.rating-a.rating || a.id.localeCompare(b.id);
        case 'newest': return b.yearPublished-a.yearPublished || a.id.localeCompare(b.id);
        default: return (a.bggRank || Number.MAX_SAFE_INTEGER)-(b.bggRank || Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id);
      }
    });
}
