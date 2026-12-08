import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expiredBeforeWhere, closableWhere, purgeableWhere } from '../src/lib/cleanupCriteria.js';
import { matchesWhere } from './helpers/matchesWhere.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-08T02:30:00.000Z');
const daysAgo = (days) => new Date(now.getTime() - days * DAY_MS);

// Every row below closed 20 days ago, so only the seed retention rule decides.
const closed = { closingDate: daysAgo(20), status: 'published' };
const realRow = { ...closed, seededAt: null };
const recentSeed = { ...closed, seededAt: daysAgo(10) };
const oldSeed = { ...closed, seededAt: daysAgo(366) };

const cases = [
  ['maintenance endpoint (expiredBeforeWhere)', expiredBeforeWhere(now, now)],
  ['daily close phase (closableWhere)', closableWhere(now)],
  ['daily purge phase (purgeableWhere)', purgeableWhere(daysAgo(15), now)],
];

for (const [name, where] of cases) {
  test(`${name}: excludes recent seeds, includes expired seeds and real rows`, () => {
    assert.equal(matchesWhere(recentSeed, where), false);
    assert.equal(matchesWhere(oldSeed, where), true);
    assert.equal(matchesWhere(realRow, where), true);
  });
}

test('real rows keep the existing rules', () => {
  const open = { closingDate: new Date(now.getTime() + DAY_MS), status: 'published', seededAt: null };
  assert.equal(matchesWhere(open, expiredBeforeWhere(now, now)), false);
  assert.equal(matchesWhere({ ...realRow, closingDate: now }, expiredBeforeWhere(now, now)), true);
  assert.equal(matchesWhere({ ...realRow, status: 'closed' }, closableWhere(now)), false);
  assert.equal(matchesWhere({ ...realRow, closingDate: daysAgo(10) }, purgeableWhere(daysAgo(15), now)), false);
  assert.equal(matchesWhere({ ...realRow, closingDate: null }, expiredBeforeWhere(now, now)), false);
});

test('explicit `before` does not bypass seed protection', () => {
  const future = new Date(now.getTime() + 400 * DAY_MS);
  assert.equal(matchesWhere(recentSeed, expiredBeforeWhere(future, now)), false);
});

test('builders produce the documented query shape', () => {
  assert.deepEqual(closableWhere(now), {
    AND: [
      { closingDate: { lt: now }, status: { not: 'closed' } },
      { OR: [{ seededAt: null }, { seededAt: { lte: daysAgo(365) } }] },
    ],
  });
});
