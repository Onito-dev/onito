import { jalaaliMonthLength, toGregorian, toJalaali } from "jalaali-js";

/**
 * Jalaali (Persian) calendar helpers for the installment schedule.
 *
 * The platform's publishers think and type in the Jalaali calendar, so a
 * per-product installment schedule is anchored on Jalaali days: an installment
 * due on the 15th of a Jalaali month stays on the 15th of every later month.
 * `jalaali-js` owns the (exact, Borkowski) calendar math; this module only adds
 * the instant/time-zone plumbing.
 */

/**
 * Iran has had no DST since 2022, so Tehran is a fixed UTC+03:30. The whole
 * country runs on this offset, which makes it the natural zone for a schedule
 * the publisher set in local time.
 */
const TEHRAN_OFFSET_MS = (3 * 60 + 30) * 60_000;

/** The instant of 00:00 Tehran on the day that contains `date`. */
export function startOfTehranDay(date: Date): Date {
  const local = new Date(date.getTime() + TEHRAN_OFFSET_MS);
  const midnightUtc = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate()
  );
  return new Date(midnightUtc - TEHRAN_OFFSET_MS);
}

/**
 * Add whole Jalaali calendar months to an instant, preserving the Jalaali day
 * of month. A day that does not exist in the target month (for example the 31st
 * landing on a 30-day month, or 30 Esfand in a common year) is clamped to that
 * month's last day. The time of day is kept.
 */
export function addJalaliMonths(date: Date, months: number): Date {
  if (!months) return new Date(date.getTime());

  const local = new Date(date.getTime() + TEHRAN_OFFSET_MS);
  const { jy, jm, jd } = toJalaali(
    local.getUTCFullYear(),
    local.getUTCMonth() + 1,
    local.getUTCDate()
  );

  // Month index since year 0 → target year/month, so `months` may be negative.
  const index = jy * 12 + (jm - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = ((index % 12) + 12) % 12 + 1;
  const targetDay = Math.min(jd, jalaaliMonthLength(targetYear, targetMonth));

  const g = toGregorian(targetYear, targetMonth, targetDay);
  const utcMs = Date.UTC(
    g.gy,
    g.gm - 1,
    g.gd,
    local.getUTCHours(),
    local.getUTCMinutes(),
    local.getUTCSeconds(),
    local.getUTCMilliseconds()
  );
  return new Date(utcMs - TEHRAN_OFFSET_MS);
}

/** The later of two instants. */
export function maxInstant(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}
