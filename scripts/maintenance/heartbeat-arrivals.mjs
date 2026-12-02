#!/usr/bin/env node
// heartbeat-arrivals — are the dead-man's-switch pings for the MONITORED crons actually ARRIVING?
//
// ── WHY THIS EXISTS ─────────────────────────────────────────────────────────────────────────
// scripts/cron-freshness.mjs proves the wiring from the tree (every cron is wrapped in
// withCronHeartbeat under its own name) and says, correctly, that coverage is NOT ESTABLISHED from
// any machine that is not the deployment: it cannot see whether a check exists for a job, or
// whether pings land. Until 2026-12-02 nothing in the repo could, so every sweep printed "NOT
// ESTABLISHED" and the question stayed open forever (maintenance issue #2555, SCAN-1502).
//
// This answers it from the monitor's side. The Healthchecks.io v3 API, called with a READ-ONLY
// key, lists every check with its status. For each job in CRON_MONITORED (lib/observability/
// slos.ts, the jobs whose silence is supposed to page) this asks: is there a check for it, and is
// it up? A monitored job with no check, a check that has never been pinged, or a check that is
// down is a red finding, because each of them means the job can die without anyone being told.
//
// ── WHERE IT RUNS ───────────────────────────────────────────────────────────────────────────
// The weekly maintenance sweep, on the ledger-parity pattern: a secret-gated shell step fetches the
// JSON and this script consumes it, so it never holds a key and is testable without one. The key
// is the owner's to create (Healthchecks → project Settings → API Access → read-only key) and to
// store as the HEALTHCHECKS_API_KEY repository secret. Without it the step says exactly that.
//
// Usage:
//   node scripts/maintenance/heartbeat-arrivals.mjs <checks.json>   # report, exit 1 on a red

import { readFileSync } from 'node:fs'
import { invokedDirectly } from '../lib/invoked-directly.mjs'

/** Statuses that mean the switch is live and recently fed. `grace` is late but not yet down. */
const ALIVE = new Set(['up', 'grace'])

/**
 * Parse the v3 `GET /api/v3/checks/` response. Anything that is not an object with a `checks`
 * array is a FAILED READ (a bad key answers `{"error": ...}`), and throws with the API's words, so
 * a broken fetch can never pass for "every check is up" (ADR-970).
 *
 * @param {unknown} payload
 * @returns {Array<{ name: string, slug: string, status: string, lastPing: string | null }>}
 */
export function parseChecks(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.checks)) {
    const said = payload && typeof payload === 'object' ? (payload.error ?? payload.detail ?? payload.message) : undefined
    throw new Error(said ? `Healthchecks read failed: ${String(said)}` : 'Healthchecks payload has no checks array')
  }
  return payload.checks.map((c) => ({
    name: String(c.name ?? ''),
    slug: String(c.slug ?? ''),
    status: String(c.status ?? 'unknown'),
    lastPing: c.last_ping ?? null,
  }))
}

/**
 * PURE (testable). The heartbeat URL is CRON_HEARTBEAT_BASE_URL + "/" + job name, which is a
 * Healthchecks ping-key URL addressed by SLUG, so a check is matched on its slug, then its name.
 *
 * @param {string[]} monitored  CRON_MONITORED
 * @param {ReturnType<typeof parseChecks>} checks
 */
export function assessArrivals(monitored, checks) {
  if (monitored.length === 0) throw new Error('the monitored set is empty — the partition read is broken')
  const bySlug = new Map(checks.map((c) => [c.slug, c]))
  const byName = new Map(checks.map((c) => [c.name, c]))
  const rows = monitored.map((job) => {
    const check = bySlug.get(job) ?? byName.get(job)
    if (!check) return { job, verdict: 'missing', detail: 'no check with this slug or name' }
    if (check.status === 'new') return { job, verdict: 'never', detail: 'check exists but has never received a ping' }
    if (check.status === 'paused') return { job, verdict: 'paused', detail: `paused (last ping ${check.lastPing ?? 'never'})` }
    if (!ALIVE.has(check.status)) return { job, verdict: 'down', detail: `${check.status} (last ping ${check.lastPing ?? 'never'})` }
    return { job, verdict: 'up', detail: `${check.status}, last ping ${check.lastPing ?? 'unknown'}` }
  })
  const red = rows.filter((r) => r.verdict === 'missing' || r.verdict === 'never' || r.verdict === 'down')
  const paused = rows.filter((r) => r.verdict === 'paused')
  return { rows, red, paused, up: rows.length - red.length - paused.length, total: rows.length, checks: checks.length }
}

/** Markdown for the sweep issue. A clean run still says what it checked. */
export function formatArrivals(a) {
  const out = [`${a.up} of ${a.total} monitored crons have a live check (Healthchecks lists ${a.checks} checks).`, '']
  if (a.red.length) {
    out.push('🔴 **Paging-blind** (this job can stop and nobody is told):')
    for (const r of a.red) out.push(`- \`${r.job}\`: ${r.detail}`)
    out.push('')
    out.push('Create or re-pin the check in Healthchecks under the job name as its slug, or move the job to CRON_UNMONITORED with a reason (lib/observability/slos.ts).')
    out.push('')
  }
  if (a.paused.length) {
    out.push('⚠️ Paused checks (silenced by hand; they will not page):')
    for (const r of a.paused) out.push(`- \`${r.job}\`: ${r.detail}`)
    out.push('')
  }
  if (!a.red.length && !a.paused.length) out.push('✅ Every monitored cron has a check that is up, so its pings are arriving.')
  return out.join('\n').trimEnd()
}

async function main() {
  const file = process.argv[2]
  if (!file) {
    console.error('usage: heartbeat-arrivals.mjs <checks.json>')
    process.exit(2)
  }
  const { loadPartition } = await import('../cron-freshness.mjs')
  const { monitored } = loadPartition()
  const a = assessArrivals(monitored, parseChecks(JSON.parse(readFileSync(file, 'utf8'))))
  console.log(formatArrivals(a))
  if (a.red.length) process.exit(1)
}

if (invokedDirectly(import.meta.url)) {
  main().catch((e) => {
    console.error(`🔴 heartbeat-arrivals could not run: ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  })
}
