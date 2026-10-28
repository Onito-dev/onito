/** Deterministic lifecycle shared by independently versioned game packs. */
import { genericRules } from './score-rules/generic';
import { catanBaseRules } from './score-rules/catan-base';
export { award } from './score-rules/catan-base';
export type RulesId = 'generic' | 'catan-base';
export type ScoreField = { id: string; label: string };
export type Seat = { id: string; name: string; color: string };
export type Board = { values: Record<string, Record<string, number>>; road: string | null; army: string | null; turn: number };
export type ScoreEvent = { at: number; actor: string; label: string };
export type ScoreState = Board & {
  rules: { id: RulesId; version: 1 }; fields: ScoreField[]; lowerWins: boolean; seats: Seat[];
  phase: 'lobby' | 'active' | 'paused' | 'finished'; selfEdit: boolean;
  secrets: Record<string, number>; undo: Board[]; events: ScoreEvent[];
  activeSince: number | null; elapsedMs: number; finishedAt: number | null;
  results: { seatId: string; score: number; winner: boolean }[];
};
export type ScoreAction =
  | { type: 'field'; seatId: string; field: string; value: number }
  | { type: 'secret'; seatId: string; value: number }
  | { type: 'upgrade'; seatId: string }
  | { type: 'start' | 'pause' | 'resume' | 'next' | 'undo' }
  | { type: 'finish'; winner?: string }
  | { type: 'permission'; value: boolean };
export const CATAN_FIELDS = catanBaseRules.fields!;
export const SCORING_PACKS = [genericRules, catanBaseRules] as const;
function rulesPack(id: string, version = 1) { const pack = SCORING_PACKS.find(p => p.id === id && p.version === version); if (!pack) throw new Error('نسخهٔ قوانین پشتیبانی نمی‌شود.'); return pack; }
function requireRule(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
export function createScoreState(rules: RulesId, seats: Seat[], fields: ScoreField[] = [{ id: 'score', label: 'امتیاز' }], lowerWins = false): ScoreState {
  requireRule(rules === 'generic' || rules === 'catan-base', 'قوانین بازی پشتیبانی نمی‌شود.');
  const pack = rulesPack(rules);
  requireRule(seats.length >= pack.players.min && seats.length <= pack.players.max, rules === 'catan-base' ? 'کتان پایه به ۳ یا ۴ بازیکن نیاز دارد.' : 'تعداد بازیکنان باید بین ۱ تا ۱۲ باشد.');
  requireRule(new Set(seats.map(s => s.id)).size === seats.length && seats.every(s => /^[a-z0-9-]{1,60}$/i.test(s.id) && s.name.trim().length > 0 && s.name.length <= 40 && /^#[a-f0-9]{6}$/i.test(s.color)), 'نام یا شناسهٔ بازیکن معتبر نیست.');
  const selected = pack.fields || fields;
  requireRule(selected.length > 0 && selected.length <= 8 && new Set(selected.map(f => f.id)).size === selected.length && selected.every(f => /^[a-z][a-z0-9-]{0,30}$/.test(f.id) && !['constructor', 'prototype', '__proto__'].includes(f.id) && f.label.trim().length > 0 && f.label.length <= 40), 'ستون‌های امتیاز معتبر نیستند.');
  return { rules: { id: rules, version: 1 }, fields: selected, lowerWins: rules === 'generic' && lowerWins, seats, values: Object.fromEntries(seats.map(s => [s.id, Object.fromEntries(selected.map(f => [f.id, pack.initial(f.id)]))])), secrets: Object.fromEntries(seats.map(s => [s.id, 0])), road: null, army: null, turn: 0, phase: 'lobby', selfEdit: false, undo: [], events: [], activeSince: null, elapsedMs: 0, finishedAt: null, results: [] };
}
export function totalScore(state: ScoreState, seatId: string, secret = 0) {
  const v = state.values[seatId]; if (!v) return 0;
  return rulesPack(state.rules.id, state.rules.version).score(state, seatId, secret);
}
export function applyScoreAction(input: ScoreState, action: ScoreAction, actor: string, now: number): ScoreState {
  requireRule(input.rules.version === 1, 'نسخهٔ قوانین پشتیبانی نمی‌شود.');
  const pack = rulesPack(input.rules.id, input.rules.version);
  requireRule(input.phase !== 'finished', 'این جلسه پایان یافته است.');
  const state = structuredClone(input);
  const before: Board = { values: structuredClone(state.values), road: state.road, army: state.army, turn: state.turn };
  let label = ''; let remember = false;
  if (action.type === 'start' || action.type === 'resume' || action.type === 'pause') {
    requireRule(action.type === 'start' ? state.phase === 'lobby' : action.type === 'resume' ? state.phase === 'paused' : state.phase === 'active', 'وضعیت جلسه تغییر کرده است.');
    if (action.type === 'pause') { state.elapsedMs += now - state.activeSince!; state.activeSince = null; state.phase = 'paused'; label = 'توقف بازی'; }
    else { state.activeSince = now; state.phase = 'active'; label = action.type === 'start' ? 'شروع بازی' : 'ادامهٔ بازی'; }
  } else if (action.type === 'permission') { state.selfEdit = action.value; label = action.value ? 'ویرایش امتیاز خود برای بازیکنان فعال شد' : 'ویرایش فقط توسط میزبان'; }
  else {
    requireRule(state.phase === 'active', 'ابتدا بازی را شروع یا ادامه بده.');
    if (action.type === 'field' || action.type === 'secret' || action.type === 'upgrade') {
      requireRule(state.seats.some(s => s.id === action.seatId), 'بازیکن پیدا نشد.');
      const v = state.values[action.seatId];
      if (action.type === 'secret') {
        requireRule(state.rules.id === 'catan-base' && Number.isInteger(action.value) && action.value >= 0 && action.value <= 5, 'تعداد کارت امتیاز باید بین صفر و پنج باشد.');
        state.secrets[action.seatId] = action.value;
        // Private changes never enter the shared audit log or shared undo stack.
        return state;
      }
      if (action.type === 'upgrade') {
        requireRule(pack.upgrade, 'این بازی فرمان ارتقا ندارد.'); pack.upgrade(state, action.seatId); label = 'ارتقای سکونتگاه به شهر';
      } else {
        requireRule(state.fields.some(f => f.id === action.field) && Number.isInteger(action.value), 'فیلد امتیاز معتبر نیست.');
        const range = pack.range(action.field);
        requireRule(action.value >= range.min && action.value <= range.max, 'مقدار از محدودهٔ بازی خارج است.');
        v[action.field] = action.value; label = `${state.seats.find(s => s.id === action.seatId)!.name} · ${state.fields.find(f => f.id === action.field)!.label}: ${action.value}`;
      }
      pack.afterUpdate?.(state);
      remember = true;
    } else if (action.type === 'next') { state.turn = (state.turn + 1) % state.seats.length; label = 'نوبت بعد'; remember = true; }
    else if (action.type === 'undo') {
      const previous = state.undo.pop(); requireRule(previous, 'تغییری برای برگشت وجود ندارد.'); Object.assign(state, previous); label = 'برگشت آخرین تغییر عمومی';
    } else if (action.type === 'finish') {
      const totals = state.seats.map(s => ({ seatId: s.id, score: totalScore(state, s.id, state.secrets[s.id] || 0) }));
      const winners = pack.winners(state, totals, action.winner);
      state.results = totals.map(t => ({ ...t, winner: winners.includes(t.seatId) }));
      state.elapsedMs += now - state.activeSince!; state.activeSince = null; state.phase = 'finished'; state.finishedAt = now; state.undo = []; label = 'پایان بازی و ثبت نتیجه';
    }
  }
  if (remember) state.undo = [...state.undo, before].slice(-100);
  state.events = [{ at: now, actor, label }, ...state.events].slice(0, 200);
  return state;
}
