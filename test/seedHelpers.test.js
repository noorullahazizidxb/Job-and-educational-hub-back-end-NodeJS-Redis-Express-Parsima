import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, createEnsure, createSeedTally, seedLifecycle, seedSlugWhere, toSlug } from '../prisma/seedHelpers.js';
import { seedRetentionEnd } from '../src/lib/seedRetention.js';
import { closableWhere, purgeableWhere, expiredBeforeWhere } from '../src/lib/cleanupCriteria.js';
import { matchesWhere } from './helpers/matchesWhere.js';

const runStart = new Date('2026-12-08T10:00:00.000Z');

test('toSlug builds the deterministic natural key', () => {
  assert.equal(toSlug('Bulk Seed Job 12'), 'bulk-seed-job-12');
  assert.equal(toSlug('Seed Job 3-acme'), 'seed-job-3-acme');
});

test('seedLifecycle stamps seededAt and keeps rows open for the full retention window', () => {
  const lifecycle = seedLifecycle(runStart);
  assert.deepEqual(lifecycle, { seededAt: runStart, closingDate: seedRetentionEnd(runStart) });
  assert.deepEqual(lifecycle.closingDate, addDays(runStart, 365));
});

test('freshly seeded rows are untouched by every cleanup path for the whole window', () => {
  const row = { ...seedLifecycle(runStart), status: 'published' };
  const lastDay = addDays(runStart, 364);
  assert.equal(matchesWhere(row, expiredBeforeWhere(lastDay, lastDay)), false);
  assert.equal(matchesWhere(row, closableWhere(lastDay)), false);
  assert.equal(matchesWhere(row, purgeableWhere(addDays(lastDay, -15), lastDay)), false);
});

test('seedSlugWhere matches the deterministic slug and legacy suffixed slugs with the same label', () => {
  const where = seedSlugWhere('bulk-seed-job-12', 'title', 'Bulk Seed Job 12');
  assert.equal(matchesWhere({ slug: 'bulk-seed-job-12', title: 'anything' }, where), true);
  assert.equal(matchesWhere({ slug: 'bulk-seed-job-12-12-4821', title: 'Bulk Seed Job 12' }, where), true);
  assert.equal(matchesWhere({ slug: 'bulk-seed-job-120-120-4821', title: 'Bulk Seed Job 120' }, where), false);
  assert.equal(matchesWhere({ slug: 'bulk-seed-job-12-12-4821', title: 'Real job' }, where), false);
});

test('createSeedTally summarises outcomes per model', () => {
  const tally = createSeedTally();
  tally.record('job', 'created');
  tally.record('job', 'updated');
  tally.record('job', 'updated');
  tally.record('user', 'unchanged');
  assert.deepEqual(tally.lines(), [
    'job: created 1, updated 2, unchanged 0',
    'user: created 0, updated 0, unchanged 1',
  ]);
});

// Fake delegate shaped like a composite-key model (no `id`): like Prisma, it rejects any
// attempt to select or update by `id`.
function compositeKeyDelegate(rows) {
  const calls = [];
  return {
    calls,
    async findFirst(args) {
      calls.push(['findFirst', args]);
      if (args.select?.id) throw new Error('Unknown field id for select statement');
      return rows.find((row) => Object.entries(args.where).every(([k, v]) => row[k] === v)) ?? null;
    },
    async create(args) {
      calls.push(['create', args]);
      rows.push(args.data);
      return args.data;
    },
    async update() {
      throw new Error('composite-key rows have no id to update by');
    },
  };
}

test('ensure creates and then reuses composite-key rows without touching an id', async () => {
  const link = compositeKeyDelegate([]);
  const tally = createSeedTally();
  const ensure = createEnsure({ link }, tally);
  const key = { jobId: 1, categoryId: 2 };
  assert.deepEqual(await ensure('link', key, { create: key }), key);
  assert.deepEqual(await ensure('link', key, { create: key }), key);
  assert.deepEqual(tally.lines(), ['link: created 1, updated 0, unchanged 1']);
  assert.equal(link.calls.filter(([name]) => name === 'create').length, 1);
});

test('ensure updates an existing row by id when update data is given', async () => {
  const updates = [];
  const delegate = {
    findFirst: async () => ({ id: 7, title: 'old' }),
    update: async (args) => { updates.push(args); return { id: 7, ...args.data }; },
  };
  const tally = createSeedTally();
  const row = await createEnsure({ item: delegate }, tally)('item', { title: 'old' }, { create: {}, update: { title: 'new' } });
  assert.deepEqual(updates, [{ where: { id: 7 }, data: { title: 'new' } }]);
  assert.deepEqual(row, { id: 7, title: 'new' });
  assert.deepEqual(tally.lines(), ['item: created 0, updated 1, unchanged 0']);
});
