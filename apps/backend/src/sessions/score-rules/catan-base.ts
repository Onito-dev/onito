import type { ScoringRules } from './types';
/** Ties retain a qualifying holder; without one, tied leaders hold no award. */
export function award(values: Record<string, Record<string, number>>, field: string, minimum: number, holder: string | null): string | null {
  const maximum = Math.max(0, ...Object.values(values).map(v => v[field]));
  if (maximum < minimum) return null;
  const leaders = Object.keys(values).filter(id => values[id][field] === maximum);
  return holder && leaders.includes(holder) ? holder : leaders.length === 1 ? leaders[0] : null;
}
export const catanBaseRules: ScoringRules = {
  id: 'catan-base', version: 1, players: { min: 3, max: 4 },
  fields: [{ id: 'settlements', label: 'سکونتگاه' }, { id: 'cities', label: 'شهر' }, { id: 'route', label: 'طول مسیر پیوسته' }, { id: 'knights', label: 'شوالیهٔ بازی‌شده' }],
  initial: field => field === 'settlements' ? 2 : 0,
  range: field => ({ min: 0, max: ({ settlements: 5, cities: 4, route: 15, knights: 14 }[field] ?? 0) }),
  score: (state, id, secret) => state.values[id].settlements + state.values[id].cities * 2 + (state.road === id ? 2 : 0) + (state.army === id ? 2 : 0) + secret,
  afterUpdate: state => { state.road = award(state.values, 'route', 5, state.road); state.army = award(state.values, 'knights', 3, state.army); },
  upgrade: (state, id) => {
    const v = state.values[id];
    if (v.settlements <= 0 || v.cities >= 4) throw new Error('برای ارتقا به شهر باید سکونتگاه داشته باشی و کمتر از چهار شهر ساخته باشی.');
    v.settlements--; v.cities++;
  },
  winners: (state, totals, declared) => {
    if (declared !== state.seats[state.turn].id || (totals.find(t => t.seatId === declared)?.score ?? 0) < 10) throw new Error('برندهٔ کتان باید در نوبت خودش حداقل ده امتیاز داشته باشد.');
    return [declared];
  },
};
