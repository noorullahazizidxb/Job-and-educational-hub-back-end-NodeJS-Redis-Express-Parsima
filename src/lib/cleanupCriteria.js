import { withSeedRetention } from './seedRetention.js';

// Where-clauses shared by Job and Service cleanup. Kept pure so every cleanup path
// (Vercel cron endpoint and BullMQ daily cleanup) is testable without a database.

/**
 * Rows the maintenance endpoint deletes: closed on or before `before`.
 * @param {Date} before
 * @param {Date} now
 */
export function expiredBeforeWhere(before, now) {
  return withSeedRetention({ closingDate: { lte: before } }, now);
}

/**
 * Rows the daily cleanup marks closed: past their closing date and not closed yet.
 * @param {Date} now
 */
export function closableWhere(now) {
  return withSeedRetention({ closingDate: { lt: now }, status: { not: 'closed' } }, now);
}

/**
 * Rows the daily cleanup deletes permanently: closed before `purgeBefore`.
 * @param {Date} purgeBefore
 * @param {Date} now
 */
export function purgeableWhere(purgeBefore, now) {
  return withSeedRetention({ closingDate: { lt: purgeBefore } }, now);
}
