#!/usr/bin/env node
// SCAN-1496: the required `test` check runs as three parallel shards and still covers every test.
import { existsSync, readFileSync } from 'node:fs'

const ci = existsSync('.github/workflows/ci.yml') ? readFileSync('.github/workflows/ci.yml', 'utf8') : null
const runner = existsSync('scripts/ci-test-suites.mjs') ? readFileSync('scripts/ci-test-suites.mjs', 'utf8') : null
if (!ci || !runner) process.exit(79)
const bad = []
const job = ci.split('  test:\n')[1]?.split('\n  checks:')[0] ?? ''
if (!/part: \[unit-1, unit-2, backlog\]/.test(job)) bad.push('the test job is not a matrix over unit-1, unit-2 and backlog')
if (!job.includes('fail-fast: false')) bad.push('one failing shard would cancel the others and hide their results')
if (!job.includes('run: node scripts/ci-test-suites.mjs ${{ matrix.part }}')) bad.push('the shards do not run the suite runner with their part')
if (!/test-result:\n\s+name: test\n\s+needs: test\n\s+if: \$\{\{ always\(\) \}\}/.test(job)) bad.push('no always-running job reports under the required name `test`')
if (!job.includes('test "${{ needs.test.result }}" = success')) bad.push('the `test` result does not require every shard to succeed')
if (!runner.includes("'--shard=1/2'") || !runner.includes("'--shard=2/2'")) bad.push('the unit partition is not split into two vitest shards')
if (!/const partitions = part \? PARTS\[part\] : all/.test(runner)) bad.push('a run with no part no longer runs both partitions')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('SCAN-1496: required `test` runs as three parallel shards covering every test')
