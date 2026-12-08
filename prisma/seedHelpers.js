import { seedRetentionEnd } from "../src/lib/seedRetention.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * URL-safe slug used as the natural key of seeded companies, categories, jobs and services.
 * @param {string} s
 */
export function toSlug(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * @param {Date} date
 * @param {number} days
 * @returns {Date}
 */
export function addDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

/**
 * Where-clause that finds a seeded row by its deterministic slug. Earlier seed runs appended
 * a random suffix to bulk slugs (`<slug>-<n>-<digits>`), so those rows are matched by their
 * exact label plus the slug prefix and refreshed in place instead of being duplicated.
 * @param {string} slug
 * @param {string} labelField - `title` for jobs/services, `name` for companies
 * @param {string} label
 */
export function seedSlugWhere(slug, labelField, label) {
  return { OR: [{ slug }, { [labelField]: label, slug: { startsWith: `${slug}-` } }] };
}

/**
 * Lifecycle fields every (re)seeded job and service gets, so it stays open for the
 * whole retention window.
 * @param {Date} runStart
 * @returns {{ seededAt: Date, closingDate: Date }}
 */
export function seedLifecycle(runStart) {
  return { seededAt: runStart, closingDate: seedRetentionEnd(runStart) };
}

/**
 * Counts created / updated / unchanged rows per model for the end-of-run summary.
 */
export function createSeedTally() {
  const counts = new Map();
  return {
    record(model, outcome) {
      const entry = counts.get(model) ?? { created: 0, updated: 0, unchanged: 0 };
      entry[outcome] += 1;
      counts.set(model, entry);
    },
    lines() {
      return [...counts].map(
        ([model, c]) => `${model}: created ${c.created}, updated ${c.updated}, unchanged ${c.unchanged}`,
      );
    },
  };
}

/**
 * Builds the find-then-update-or-create helper the seed uses for every model.
 * `ensure(model, where, { create, update })` returns the existing row untouched when no
 * `update` is given, updates it by `id` otherwise, or creates it from `create`. Composite-key
 * link rows (no `id` column) must therefore be create-only, which never reads `id`.
 * @param {object} prisma - Prisma client (injected so tests can pass a fake)
 * @param {ReturnType<typeof createSeedTally>} tally
 */
export function createEnsure(prisma, tally) {
  return async function ensure(model, where, { create, update }) {
    const delegate = prisma[model];
    const existing = await delegate.findFirst({ where });
    if (!existing) {
      tally.record(model, "created");
      return delegate.create({ data: create });
    }
    if (!update) {
      tally.record(model, "unchanged");
      return existing;
    }
    tally.record(model, "updated");
    return delegate.update({ where: { id: existing.id }, data: update });
  };
}
