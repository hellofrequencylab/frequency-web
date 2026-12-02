import { describe, it, expect } from 'vitest'
import { diffAdvisors, findLints, formatReport } from './advisor-diff.mjs'

// Self-test for the stateful advisor diff (docs/MAINTENANCE-AUTOMATION.md Phase 2). Proves it
// silences the accepted-risk classes and surfaces genuinely new findings — so the weekly sweep
// stays quiet-by-default AND can never swallow a new WARN/ERROR.

const accepted = {
  acceptedByName: {
    extension_in_public: 'ADR-507',
    rls_enabled_no_policy: 'deny-all fail-closed',
    unused_index: 'pre-traffic noise',
  },
  acceptedByTarget: {
    rls_disabled_in_public: ['spatial_ref_sys'],
  },
}

const lint = (name: string, level: string, target?: string) => ({
  name,
  level,
  metadata: target ? { name: target } : {},
})

describe('diffAdvisors', () => {
  it('silences accepted-by-name advisories', () => {
    const payload = { lints: [lint('extension_in_public', 'WARN'), lint('unused_index', 'INFO')] }
    const diff = diffAdvisors([payload], accepted)
    expect(diff.fresh).toEqual([])
    expect(diff.accepted).toBe(2)
    expect(diff.hasBlocking).toBe(false)
  })

  it('accepts a target-scoped advisory only for the listed target', () => {
    const payload = {
      lints: [
        lint('rls_disabled_in_public', 'ERROR', 'spatial_ref_sys'), // accepted (PostGIS)
        lint('rls_disabled_in_public', 'ERROR', 'brand_new_table'), // NEW — must surface
      ],
    }
    const diff = diffAdvisors([payload], accepted)
    expect(diff.fresh.map((l) => l.metadata.name)).toEqual(['brand_new_table'])
    expect(diff.hasBlocking).toBe(true)
  })

  it('surfaces a genuinely new finding and flags it blocking at WARN/ERROR', () => {
    const payload = { lints: [lint('auth_allow_anonymous_sign_ins', 'WARN')] }
    const diff = diffAdvisors([payload], accepted)
    expect(diff.fresh).toHaveLength(1)
    expect(diff.hasBlocking).toBe(true)
    expect(formatReport(diff)).toContain('auth_allow_anonymous_sign_ins')
  })

  it('reports a new INFO finding but does not block on it', () => {
    const payload = { lints: [lint('some_new_info_lint', 'INFO')] }
    const diff = diffAdvisors([payload], accepted)
    expect(diff.fresh).toHaveLength(1)
    expect(diff.hasBlocking).toBe(false)
  })

  it('merges multiple payloads (security + performance) and locates nested lints', () => {
    const security = { result: { lints: [lint('extension_in_public', 'WARN')] } }
    const performance = { lints: [lint('unused_index', 'INFO'), lint('a_new_perf_lint', 'WARN')] }
    const diff = diffAdvisors([security, performance], accepted)
    expect(diff.totalLints).toBe(3)
    expect(diff.fresh.map((l) => l.name)).toEqual(['a_new_perf_lint'])
  })

  it('findLints tolerates a bare array payload', () => {
    expect(findLints([lint('x', 'INFO')])).toHaveLength(1)
    expect(findLints({})).toEqual([])
  })

  // SCAN-1500 / ADR-2003: hand-made snapshot tables in ops_backup have no key by design.
  it('accepts a schema-scoped advisory only for that advisory on that schema', () => {
    const scoped = { ...accepted, acceptedBySchema: { no_primary_key: ['ops_backup'] } }
    const at = (name: string, level: string, schema: string, table: string) => ({
      name,
      level,
      metadata: { name: table, schema, type: 'table' },
    })
    const diff = diffAdvisors(
      [
        {
          lints: [
            at('no_primary_key', 'INFO', 'ops_backup', 'circles_20261201_tg'), // accepted
            at('no_primary_key', 'INFO', 'public', 'brand_new_table'), // NEW: a real table
            at('rls_disabled_in_public', 'ERROR', 'ops_backup', 'circles_20261201_tg'), // NEW: other advisory
          ],
        },
      ],
      scoped,
    )
    expect(diff.fresh.map((l) => `${l.name}:${l.metadata.name}`)).toEqual([
      'no_primary_key:brand_new_table',
      'rls_disabled_in_public:circles_20261201_tg',
    ])
    expect(diff.hasBlocking).toBe(true)
  })

  it('names the objects behind each new finding, not only a count', () => {
    const diff = diffAdvisors(
      [{ lints: [{ name: 'no_primary_key', level: 'INFO', metadata: { name: 'brand_new_table', schema: 'public' } }] }],
      accepted,
    )
    expect(formatReport(diff)).toContain('`no_primary_key` × 1: `public.brand_new_table`')
  })

  it('the real allowlist silences the twelve snapshot tables and nothing in public but the one named', async () => {
    const real = JSON.parse(
      (await import('node:fs')).readFileSync('scripts/maintenance/accepted-advisories.json', 'utf8'),
    )
    const npk = (schema: string, name: string) => ({ name: 'no_primary_key', level: 'INFO', metadata: { schema, name } })
    const diff = diffAdvisors(
      [
        {
          lints: [
            npk('ops_backup', 'events_20261201_tg'),
            npk('public', 'zz_backup_danieltyack_site_20261116'),
            npk('public', 'events'),
          ],
        },
      ],
      real,
    )
    expect(diff.fresh.map((l) => l.metadata.name)).toEqual(['events'])
  })
})
