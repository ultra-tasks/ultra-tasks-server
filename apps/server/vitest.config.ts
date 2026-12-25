import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 15000,
    maxWorkers: 4,
    setupFiles: ['./tests/setup.ts'],
    // Skip legacy tests that need migration from SQLite to Prisma
    // These tests were written for the old SQLite-based implementation
    // and need to be updated to work with async Prisma methods
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      'tests/ultra-accounts.browser.spec.ts',
      'tests/ultra-sync.browser.spec.ts',
      'tests/private.browser.spec.ts',
      'tests/calendar-publication.browser.spec.ts',
      'tests/better-auth.browser.spec.ts',
      'tests/browser-login.browser.spec.ts',
      'tests/better-auth-refresh.integration.spec.ts',
      // Cross-repository application parity has its own required client job.
      'tests/sync-fuzz-server-parity.pglite.spec.ts',
      'tests/sync-fuzz-server-full-state-parity.pglite.spec.ts',
      // Legacy tests that use synchronous SQLite patterns
      // These tests need to be migrated to async Prisma patterns
      'tests/sync.routes.spec.ts',
      'tests/auth-flows.spec.ts',
      'tests/registration-api.spec.ts',
      'tests/api.routes.spec.ts',
      // Tests internal impl details that no longer match current service
      'tests/snapshot-skip-optimization.spec.ts',
      'tests/integration/multi-client-sync.integration.spec.ts',
      'tests/integration/snapshot-skip-optimization.integration.spec.ts',
      // Integration test that requires real PostgreSQL (run with vitest.integration.config.ts)
      'tests/integration/registration-races.integration.spec.ts',
      'tests/integration/clean-slate-atomicity-sql.integration.spec.ts',
      'tests/integration/snapshot-vector-clock-sql.integration.spec.ts',
      'tests/integration/conflict-detection-sql.integration.spec.ts',
      'tests/integration/batch-conflict-plan.integration.spec.ts',
      'tests/integration/repair-causality.integration.spec.ts',
      'tests/integration/health-alert-db-probe.integration.spec.ts',
      'tests/integration/migrate-deploy-db-timeout.integration.spec.ts',
      'tests/integration/migrate-deploy-lock-retry.integration.spec.ts',
      'tests/integration/migrate-deploy-orphan-cleanup.integration.spec.ts',
      'tests/integration/capture-claim-race.integration.spec.ts',
      // Real socket test supplies its own auth mocks, without default setup.
      'tests/integration/websocket-ticket.integration.spec.ts',
    ],
  },
});
