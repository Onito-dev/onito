import type { ScoreField, ScoreState } from '../scoring-engine';
/** A new game provides a separate versioned pack; session lifecycle stays shared. */
export interface ScoringRules {
  id: 'generic' | 'catan-base'; version: 1; players: { min: number; max: number };
  fields: ScoreField[] | null;
  initial(field: string): number;
  range(field: string): { min: number; max: number };
  score(state: ScoreState, seatId: string, secret: number): number;
  afterUpdate?(state: ScoreState): void;
  upgrade?(state: ScoreState, seatId: string): void;
  winners(state: ScoreState, totals: { seatId: string; score: number }[], declared?: string): string[];
}
