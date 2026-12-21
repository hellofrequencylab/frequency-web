import { execFileSync } from 'node:child_process'

execFileSync(process.execPath, [
  'node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=1',
  'components/settings/vera-memory-refresh.test.tsx',
  'components/settings/vera-memory-panel.test.tsx',
  'app/(main)/settings/notifications/memory-actions.test.ts',
], { stdio: 'inherit' })
