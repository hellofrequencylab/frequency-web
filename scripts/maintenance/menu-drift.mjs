#!/usr/bin/env node
// menu-drift — the PUBLIC `header` menu the database serves, against the code defaults it was
// seeded from.
//
// ── WHY THIS EXISTS ─────────────────────────────────────────────────────────────────────────
// The header a visitor reads is DB rows (public.menus + menu_items), not the code registry.
// The two are joined by one inserts-only sync (lib/menus/actions.ts::syncMenuFromDefaults):
// it adds a default page that is absent AND not in `synced_default_keys`, it never deletes, and
// it never resurrects. That is the right policy — an operator's delete has to stick — but it
// means the DB can silently stop matching the code and NOTHING says so.
//
// On 2026-08-24 it had, in three ways at once, and only one of them was even visible:
//   • `/spaces/directory` had been synced then removed, so it sat in `synced_default_keys` and
//     the engine could never bring it back. The Spaces directory had no path from the header.
//   • A row labelled "Spaces directory" pointed at `/spaces`, the marketing page. A visitor
//     following the obvious label reached the wrong destination. NO count-based check can see
//     this: the item is present, the href is a real page, the totals agree.
//   • Five hrefs in the baseline (`/for/coaches`, `/for/product-businesses`,
//     `/for/service-businesses`, `/classifieds`, `/market`) name defaults that no longer exist.
//
// So this reports FOUR findings, and the MISLABEL is the one worth the file: a DB row whose
// LABEL matches a code default but whose HREF does not is a link that says one thing and lands
// somewhere else. That is a member-facing defect, and it is invisible to every gate the repo had.
//
// ── WHERE IT RUNS, AND WHY NOT IN CI ────────────────────────────────────────────────────────
// The scheduled maintenance sweep (.github/workflows/maintenance.yml), on the ledger-parity
// pattern exactly: a token-gated shell step performs the read and feeds this script the JSON, so
// the script itself never touches a database and is testable without one. It does NOT belong in
// the ci.yml guard array — CI has no database credentials, so it could only pass vacuously, and a
// gate that cannot fire honestly is a gate people route around (ADR-970).
//
// It is READ-ONLY. Every finding names the repair; none of them is applied here.
//
// ⚠️ SCOPED TO `header` ON PURPOSE. docs/BUILD-BACKLOG.json HYG-010 asked for this check against
// `admin_header`, and `admin_header` has ZERO DB rows — that check would have guarded an empty
// set forever and read as coverage. `header` is the surface that was actually drifting.
//
// Usage:
//   node scripts/maintenance/menu-drift.mjs --print-query   # emit the SQL for the fetch step
//   pnpm maintenance:menu-drift <menu.json>                 # compare, report, exit 1 on drift

import { readFileSync } from 'node:fs'
import { invokedDirectly } from '../lib/invoked-directly.mjs'
import ts from 'typescript'
import { compare } from '../../lib/menus/drift-core.mjs'

const SURFACE = 'header'
const REGISTRY = 'lib/nav/registry.ts'

/**
 * The read. A plain SELECT of the live surface: every leaf row (label + href) and every baseline
 * key, as ONE json payload so the workflow step needs a single request.
 *
 * `space_id is null` pins the GLOBAL header (a Space-scoped menu is a different surface with a
 * different code default and is deliberately out of scope here).
 *
 * ALWAYS ONE ROW (SCAN-1501). The left join on `(select 1)` means a missing header row comes back
 * as `stored: false`, not as zero rows. That keeps two states apart that used to read the same:
 *   · no stored header — deliberate since LIVE-2230 deleted it (migration 20270346029900), and
 *     the reader (lib/menus/read.ts::resolveMenu) then serves the code default verbatim, so the
 *     live header IS the code and there is nothing to drift;
 *   · no answer at all — an API error, an auth failure, a renamed column. That is still a
 *     failure, loudly, because an empty payload can no longer mean "no row".
 */
export const MENU_QUERY = `
select json_build_object(
  'stored', m.id is not null,
  'items', coalesce((
    select json_agg(json_build_object('label', mi.label, 'href', mi.href) order by mi.position, mi.id)
      from public.menu_items mi where mi.menu_id = m.id
  ), '[]'::json),
  'syncedDefaultKeys', coalesce(m.synced_default_keys, '[]'::jsonb)
) as menu
  from (select 1) as one
  left join lateral (
    select id, synced_default_keys from public.menus
     where surface_key = '${SURFACE}' and space_id is null
     limit 1
  ) m on true;
`.trim()

// ── The CODE side ───────────────────────────────────────────────────────────────────────────
// Read straight out of lib/nav/registry.ts's HEADER_TRIGGER_SEEDS with the TypeScript parser,
// rather than importing lib/menus/defaults.ts. Not a shortcut: defaults.ts reaches through `@/`
// aliases into NAV_AREAS and ADMIN_NAV, so importing it from a plain .mjs means a bundler or a
// loader shim, and this instrument must stay a pure function of two inputs.
//
// The projection MIRRORS defaults.ts::headerMenu — a trigger with sub-links contributes its
// sub-links; a trigger without them contributes its own landing. A drift between that function
// and this reader would show up as spurious findings, which is loud, not silent.

/** The code header as TRIGGERS: `{label, href, items: [{label, href}]}`, in nav order.
 *
 *  Exported alongside `codeLeaves` because two invariants live at the trigger level and vanish once
 *  the tree is flattened: a dropdown must contain its OWN landing (or that page has no path from
 *  the header at all), and no header node may point at a robots-disallowed app-shell twin. The
 *  LIVE-107 backlog probe reads this. */
export function codeTriggers(source) {
  const file = ts.createSourceFile(REGISTRY, source, ts.ScriptTarget.Latest, true)
  let seeds = null
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'HEADER_TRIGGER_SEEDS'
    ) {
      let init = node.initializer
      while (init && (ts.isAsExpression(init) || ts.isParenthesizedExpression(init))) init = init.expression
      if (init && ts.isArrayLiteralExpression(init)) seeds = init
    }
    if (!seeds) ts.forEachChild(node, visit)
  }
  visit(file)
  if (!seeds) throw new Error(`HEADER_TRIGGER_SEEDS not found in ${REGISTRY}`)

  const str = (obj, key) => {
    const p = obj.properties.find(
      (x) => ts.isPropertyAssignment(x) && ts.isIdentifier(x.name) && x.name.text === key,
    )
    return p && ts.isStringLiteralLike(p.initializer) ? p.initializer.text : undefined
  }

  const out = []
  for (const el of seeds.elements) {
    if (!ts.isObjectLiteralExpression(el)) continue
    const label = str(el, 'label')
    const href = str(el, 'href')
    if (!label || !href) continue
    const itemsProp = el.properties.find(
      (x) => ts.isPropertyAssignment(x) && ts.isIdentifier(x.name) && x.name.text === 'items',
    )
    const items = []
    if (itemsProp && ts.isArrayLiteralExpression(itemsProp.initializer)) {
      for (const it of itemsProp.initializer.elements) {
        if (!ts.isObjectLiteralExpression(it)) continue
        const l = str(it, 'label')
        const h = str(it, 'href')
        if (l && h) items.push({ label: l, href: h })
      }
    }
    out.push({ label, href, items })
  }
  if (out.length === 0) throw new Error(`${REGISTRY} yielded no header triggers — reader is broken`)
  return out
}

/** Every leaf {label, href} the code default for `header` would render, in nav order. MIRRORS
 *  defaults.ts::headerMenu: a trigger with sub-links contributes its sub-links, a trigger without
 *  them contributes its own landing. */
export function codeLeaves(source) {
  return codeTriggers(source).flatMap((t) => (t.items.length > 0 ? t.items : [{ label: t.label, href: t.href }]))
}

/** Parse the Supabase query response into {stored, items, syncedDefaultKeys}.
 *
 *  `stored: false` is a real answer (no global header row, so the code default is served). Anything
 *  that is not one row with an items array is a FAILED READ and throws, with the API's own message
 *  when it sent one, so a broken fetch can never pass for a checked surface (ADR-970). */
export function parseMenu(payload) {
  const rows = Array.isArray(payload) ? payload : (payload?.result ?? payload?.rows ?? [])
  const menu = rows[0]?.menu ?? rows[0]
  if (!menu || !Array.isArray(menu.items)) {
    const apiSaid = !Array.isArray(payload) && payload && typeof payload === 'object'
      ? (payload.message ?? payload.error ?? payload.msg)
      : undefined
    throw new Error(
      apiSaid
        ? `menu read failed: ${String(apiSaid)}`
        : 'menu payload has no items array — the surface may not be materialized',
    )
  }
  return {
    stored: menu.stored !== false,
    items: menu.items.map((i) => ({ label: String(i.label ?? ''), href: String(i.href ?? '') })),
    syncedDefaultKeys: (menu.syncedDefaultKeys ?? []).map(String),
  }
}

/** The report for a header with no stored row: not a pass on missing data, a statement of what the
 *  site serves. Exported so the test pins the wording the sweep posts. */
export function formatCodeDefaultReport() {
  return [
    `\`${SURFACE}\`: no stored row, so the public header renders its code default and there is nothing`,
    'in the database to drift. Deleted on purpose by LIVE-2230 (migration 20270346029900); the Menu',
    'manager re-creates the row from the code defaults when an operator edits it, and this check compares',
    'it again from that run on.',
  ].join('\n')
}

// ── The comparison ──────────────────────────────────────────────────────────────────────────
// It MOVED (ADR-1134). The four-finding comparison (mislabelled / unreachable / pending /
// staleBaseline) now lives in lib/menus/drift-core.mjs, because it grew a second consumer: the
// Menu manager's per-item drift derivation (lib/menus/drift.ts) classifies absent defaults as
// RETIRED / MISSING using exactly `unreachable` / `pending`. One source, two instruments — a
// second copy here is precisely the disagreement LIVE-111 forbids. Re-exported so this script's
// own test (menu-drift.test.ts) keeps proving the script consumes the shared comparison.
export { compare }

/** Markdown report. Silence means "checked and identical", so a clean run still says so. */
export function formatReport(r) {
  const out = [`\`${SURFACE}\`: ${r.counts.live} live rows against ${r.counts.code} code defaults.`, '']
  if (r.mislabelled.length) {
    out.push('🔴 **Mislabelled destination** (the link says one thing and lands on another):')
    for (const m of r.mislabelled) {
      out.push(`- "${m.label}" should point at \`${m.expected}\`, live row points at \`${m.actual}\``)
    }
    out.push('')
  }
  if (r.unreachable.length) {
    out.push('🔴 **Unreachable default** (absent from the DB and in the baseline, so the sync will never restore it):')
    for (const l of r.unreachable) out.push(`- "${l.label}" \`${l.href}\``)
    out.push('')
  }
  if (r.ok) {
    out.push('✅ Every code default is live and correctly labelled.')
    out.push('')
  } else {
    out.push('Repair in the Menu manager, or with a one-off script (model: `scripts/adr-1118-header-spaces-directory.sql`).')
    out.push('')
  }
  // Advisory, below the verdict, because neither of these changes what a visitor sees.
  if (r.staleBaseline.length) {
    out.push('⚠️ Advisory — stale baseline keys (name defaults that no longer exist, so they are inert):')
    out.push(`- ${r.staleBaseline.map((k) => `\`${k}\``).join(', ')}`)
    out.push('')
  }
  if (r.pending.length) {
    out.push('ℹ️ Advisory — pending injection (the next sync from defaults adds these):')
    for (const l of r.pending) out.push(`- "${l.label}" \`${l.href}\``)
    out.push('')
  }
  return out.join('\n').trimEnd()
}

function main() {
  const args = process.argv.slice(2)
  if (args[0] === '--print-query') {
    console.log(MENU_QUERY)
    return
  }
  const file = args[0]
  if (!file) {
    console.error('usage: menu-drift.mjs <menu.json>   |   menu-drift.mjs --print-query')
    process.exit(2)
  }
  const code = codeLeaves(readFileSync(REGISTRY, 'utf8'))
  const live = parseMenu(JSON.parse(readFileSync(file, 'utf8')))
  if (!live.stored) {
    console.log(`✅ ${formatCodeDefaultReport()}`)
    return
  }
  const result = compare(code, live)
  console.log(formatReport(result))
  if (!result.ok) process.exit(1)
}

if (invokedDirectly(import.meta.url)) {
  try {
    main()
  } catch (e) {
    // An unreadable registry or an unparseable payload is a FAILURE, not a quiet skip: the whole
    // point of this instrument is that silence must mean "checked and identical".
    console.error(`🔴 menu-drift could not run: ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  }
}
