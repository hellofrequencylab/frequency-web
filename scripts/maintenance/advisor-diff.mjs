#!/usr/bin/env node
// advisor-diff — the STATEFUL half of the scheduled maintenance sweep (docs/MAINTENANCE-AUTOMATION.md
// Phase 2). Takes a Supabase advisor payload (security and/or performance, as fetched by CI with a
// SUPABASE_ACCESS_TOKEN) and the accepted-risk allowlist, and returns only the NEW findings — the
// ones not consciously accepted. This is what keeps the weekly sweep quiet-by-default: it never
// re-reports the ~196 by-design advisories, so a genuinely new WARN/ERROR stands out instead of
// drowning. Exit 1 when there is a new WARN/ERROR (so the workflow opens an issue); new INFO is
// reported but non-fatal.
//
// Usage: node scripts/maintenance/advisor-diff.mjs <advisors.json> [more.json ...]
// Each file is a get_advisors payload (or an array of lints). No DB access here — the fetch is a
// separate, token-gated CI step; this consumes its output.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * One advisory as `get_advisors` returns it.
 *
 * @typedef {object} Lint
 * @property {string} name the advisory rule, e.g. `rls_disabled_in_public`
 * @property {string} [level] ERROR | WARN | INFO — defaulted to INFO when absent
 * @property {Record<string, string>} metadata the object it points at, however the payload spells it
 * @property {string} [target] an older spelling of the same thing
 */

/**
 * Robustly locate the lints array in a get_advisors payload (it has been seen wrapped a few ways).
 *
 * @param {unknown} payload
 * @returns {Lint[]}
 */
export function findLints(payload) {
  if (Array.isArray(payload)) return payload[0]?.name ? payload : []
  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.lints)) return payload.lints
    for (const v of Object.values(payload)) {
      const found = findLints(v)
      if (found.length) return found
    }
  }
  return []
}

/** The object/table an advisory points at, however the payload spells it. */
function targetOf(lint) {
  return lint.metadata?.name ?? lint.metadata?.entity ?? lint.target ?? null
}

/** The schema the object lives in, when the payload says. */
function schemaOf(lint) {
  return lint.metadata?.schema ?? null
}

/**
 * PURE diff (testable): given one or more advisor payloads and the accepted-risk allowlist,
 * return the fresh (non-accepted) lints grouped by level.
 *
 * @param {unknown[]} payloads
 * `acceptedBySchema` is scoped by BOTH the advisory name and the schema: `{ no_primary_key:
 * ['ops_backup'] }` silences a missing key on a hand-made snapshot table and nothing else, so a
 * different advisory on the same schema still surfaces.
 *
 * @param {{ acceptedByName?: Record<string, string>, acceptedByTarget?: Record<string, string[]>, acceptedBySchema?: Record<string, string[]> }} accepted
 */
export function diffAdvisors(payloads, accepted) {
  const acceptedByName = accepted.acceptedByName ?? {}
  const acceptedByTarget = accepted.acceptedByTarget ?? {}
  const acceptedBySchema = accepted.acceptedBySchema ?? {}
  const lints = payloads.flatMap(findLints)

  const isAccepted = (l) => {
    if (l.name in acceptedByName) return true
    const targets = acceptedByTarget[l.name]
    if (targets) {
      const t = targetOf(l)
      if (t && targets.includes(t)) return true
    }
    const schemas = acceptedBySchema[l.name]
    if (schemas) {
      const s = schemaOf(l)
      if (s && schemas.includes(s)) return true
    }
    return false
  }

  const fresh = lints.filter((l) => !isAccepted(l))
  const level = (l) => (l.level ?? 'INFO').toUpperCase()
  const byLevel = { ERROR: [], WARN: [], INFO: [] }
  for (const l of fresh) (byLevel[level(l)] ??= []).push(l)

  return {
    totalLints: lints.length,
    accepted: lints.length - fresh.length,
    fresh,
    byLevel,
    hasBlocking: (byLevel.ERROR?.length ?? 0) + (byLevel.WARN?.length ?? 0) > 0,
  }
}

/** A short, dedup-by-(name) markdown report for an issue body or the CI log. */
export function formatReport(diff) {
  if (!diff.fresh.length) {
    return `✓ No new Supabase advisories. (${diff.accepted}/${diff.totalLints} accepted by allowlist.)`
  }
  const lines = [`⚠️ ${diff.fresh.length} new Supabase advisory finding(s) not on the accepted-risk allowlist:\n`]
  for (const lvl of ['ERROR', 'WARN', 'INFO']) {
    const group = diff.byLevel[lvl] ?? []
    if (!group.length) continue
    const byName = new Map()
    for (const l of group) {
      const entry = byName.get(l.name) ?? { n: 0, targets: [] }
      entry.n += 1
      const t = targetOf(l)
      if (t) entry.targets.push(schemaOf(l) ? `${schemaOf(l)}.${t}` : t)
      byName.set(l.name, entry)
    }
    lines.push(`**${lvl}**`)
    // Name the objects, so the reader can act without re-running the advisor (the 2026-11-30
    // sweep said "no_primary_key × 2" and nothing else). Capped so a broad class stays readable.
    for (const [name, { n, targets }] of byName) {
      const shown = targets.slice(0, 8).map((t) => `\`${t}\``).join(', ')
      const more = targets.length > 8 ? `, +${targets.length - 8} more` : ''
      lines.push(`- \`${name}\` × ${n}${shown ? `: ${shown}${more}` : ''}`)
    }
    lines.push('')
  }
  lines.push('_Fix it, or (if it is a conscious trade-off) add it to `scripts/maintenance/accepted-advisories.json` with a rationale + ADR ref._')
  return lines.join('\n')
}

function main() {
  const files = process.argv.slice(2)
  if (!files.length) {
    console.error('usage: advisor-diff.mjs <advisors.json> [more.json ...]')
    process.exit(2)
  }
  const accepted = JSON.parse(readFileSync(join('scripts', 'maintenance', 'accepted-advisories.json'), 'utf8'))
  const payloads = files.map((f) => JSON.parse(readFileSync(f, 'utf8')))
  const diff = diffAdvisors(payloads, accepted)
  console.log(formatReport(diff))
  if (diff.hasBlocking) process.exit(1)
}

import { invokedDirectly } from '../lib/invoked-directly.mjs'
if (invokedDirectly(import.meta.url)) main()
