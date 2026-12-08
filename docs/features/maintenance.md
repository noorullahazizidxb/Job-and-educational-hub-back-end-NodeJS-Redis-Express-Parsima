# Maintenance

`src/routes/maintenance.js` → `src/services/maintenance.controller.js`. Cron auth uses `CRON_SECRET`.

```mermaid
flowchart TD
  cron[Vercel cron 02:30 UTC]
  admin[Admin POST /reindex-all]
  cron --> cleanup[GET or POST /cleanup-expired]
  cleanup --> guard[Bearer CRON_SECRET or admin]
  admin --> role[requireAdmin]
  guard --> job[delete rows past closingDate, skipping seeds inside retention]
  role --> es[reindex when search is on]
```

`CLEANUP_DRY_RUN=true` lists without deleting. On a VPS the repeatable job is `src/queue/cleanupScheduler.js` instead of Vercel Cron. Reindex is a no-op while `SEARCH_ENABLED` is forced off.

## Seed retention

Rows created by `prisma/seed.js` carry `seededAt` (null means real user content). Every cleanup path — the cron endpoint and the BullMQ daily cleanup (close phase, purge phase and its notifications) — skips a seeded job or service until 365 days after `seededAt`. Real user content follows the rules above unchanged. The rule lives in `src/lib/seedRetention.js` and the where-clauses in `src/lib/cleanupCriteria.js`. Dry-run responses include `seedRetention.protectsSeededAfter`.

The seed is idempotent and safe on production: it finds each record by its natural key (slug, email, title), refreshes seed rows in place or creates missing ones, and never touches real user content. Each run stamps `seededAt` with the run start, republishes seeded jobs and services and sets `closingDate` to `seededAt + 365 days`. Existing seed accounts keep their passwords. The run ends with created / updated / unchanged counts per model.

