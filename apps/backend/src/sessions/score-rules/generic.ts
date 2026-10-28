import type { ScoringRules } from './types';
export const genericRules: ScoringRules = {
  id: 'generic', version: 1, players: { min: 1, max: 12 }, fields: null,
  initial: () => 0, range: () => ({ min: -999999, max: 999999 }),
  score: (state, id) => Object.values(state.values[id]).reduce((a, b) => a + b, 0),
  winners: (state, totals) => {
    const best = (state.lowerWins ? Math.min : Math.max)(...totals.map(t => t.score));
    return totals.filter(t => t.score === best).map(t => t.seatId);
  },
};
