#!/usr/bin/env node
// LIVE-871: protect the existing entity node upgrade, not the still-lossy legacy write path.
// Census fixtures retain real storage shapes; authored field values are synthetic markers.
// This gate cannot claim the E1 registry's up/down contract, Puck coverage, or raw legacy roundtrip.
// PROG-E0D: the three lines above describe the FIRST arm, which is unchanged. A second arm below runs
// the save, load, save round trip through the two real write guards (sanitizeNodeLayout and
// sanitizeEntityLayout) over the same pinned inputs. Still not claimed by either arm: the Puck catalog
// (lib/page-editor: a .tsx registry plain Node cannot load, a types-only census, no stored-document
// corpus, no sanitize step on its save path) and the E1 registry's up/down contract.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { upgradeLayout, allNodes, NODE_ID_RE } from '../lib/entity-blocks/node-tree.ts'
import { invokedDirectly } from './lib/invoked-directly.mjs'

const MANIFEST = 'scripts/node-document-safety-manifest.json'
const FIXTURES = 'scripts/fixtures/node-document-safety'
const CENSUS = 'scripts/entity-layout-corpus.json'
export const INDETERMINATE = 79
const sha = (value) => createHash('sha256').update(value).digest('hex')

export function integrityProblems(manifest, read, files) {
  const problems = []
  if (manifest.version !== 1 || !manifest.capturedAt || !manifest.scope) problems.push('manifest metadata missing')
  if (!Array.isArray(manifest.inputs) || manifest.inputs.length < 2) return [...problems, 'manifest inputs missing']
  const paths = manifest.inputs.map((entry) => entry.path)
  if (new Set(paths).size !== paths.length) problems.push('duplicate manifest input')
  if (!paths.includes(CENSUS)) problems.push('real structural census is missing')
  for (const entry of manifest.inputs) {
    if (!entry.source || !entry.whyIncluded || !/^[a-f0-9]{64}$/.test(entry.sha256 ?? '')) problems.push(`${entry.path}: incomplete provenance`)
    if (entry.path !== CENSUS && (!entry.path.startsWith(`${FIXTURES}/`) || entry.path.includes('..'))) {
      problems.push(`${entry.path}: input outside fixture scope`)
      continue
    }
    try { if (sha(read(entry.path)) !== entry.sha256) problems.push(`${entry.path}: sha256 changed; recapture with reason`) }
    catch { problems.push(`${entry.path}: missing input`) }
  }
  for (const file of files) if (!paths.includes(`${FIXTURES}/${file}`)) problems.push(`${file}: orphan fixture`)
  return problems
}

export function rehydrateCensus(entry) {
  const bag = (fields, type) => Object.fromEntries(fields.map((field) => [field, `${type}.${field}`]))
  return {
    rows: entry.rows,
    content: Object.fromEntries(Object.entries(entry.contentKeys).map(([type, fields]) => [type, bag(fields, type)])),
    style: Object.fromEntries(Object.entries(entry.styleKeys).map(([type, fields]) => [type, bag(fields, type)])),
    hidden: entry.hidden,
  }
}

export function documentProblems(raw, upgrade = upgradeLayout) {
  const problems = []
  const before = JSON.stringify(raw)
  const nodes = upgrade(raw)
  if (!nodes) return ['upgrade discarded an object document']
  if (JSON.stringify(raw) !== before) problems.push('upgrade mutated its input')
  if (!isDeepStrictEqual(upgrade(nodes), nodes)) problems.push('upgrade is not idempotent')
  if (!isDeepStrictEqual(upgrade(JSON.parse(JSON.stringify(nodes))), nodes)) problems.push('serialized node document changed on read')
  const flat = allNodes(nodes)
  const ids = flat.map((node) => node.nid)
  if (ids.some((id) => !NODE_ID_RE.test(id)) || new Set(ids).size !== ids.length) problems.push('unstable or duplicate node ids')
  if (!isDeepStrictEqual(upgrade(raw), nodes)) problems.push('node ids are not deterministic')
  const types = (raw.rows ?? []).flatMap((row) => (row.cells ?? []).flat()).map((entry) => typeof entry === 'string' ? entry : entry.type)
  const placed = nodes.rows.flatMap((row) => row.cells.flat()).map((node) => node.type)
  if (!isDeepStrictEqual(placed, types)) problems.push('placement types or duplicates were lost or reordered')
  for (const field of ['content', 'style']) {
    for (const [type, value] of Object.entries(raw[field] ?? {})) {
      if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) continue
      const owner = flat.find((node) => node.type === type && node[field] !== undefined)
      if (!owner || JSON.stringify(owner[field]) !== JSON.stringify(value)) problems.push(`${type}.${field}: authored bytes lost`)
    }
  }
  for (const type of raw.hidden ?? []) if (!flat.some((node) => node.type === type && node.hidden === true)) problems.push(`${type}: hidden author work lost`)
  return problems
}

export function checkNodeDocumentSafety(root = process.cwd()) {
  const read = (file) => readFileSync(path.join(root, file), 'utf8')
  const manifest = JSON.parse(read(MANIFEST))
  const problems = integrityProblems(manifest, read, readdirSync(path.join(root, FIXTURES)))
  if (problems.length) return problems
  const census = JSON.parse(read(CENSUS))
  // Three historic stores, including the subsequently dropped email_templates seed batch.
  // Keep that archive until an explicit, explained corpus recapture; do not silently truncate it.
  if (census.documents.length < 37 || new Set(census.documents.map((d) => d.store)).size < 3) problems.push('structural census was truncated')
  for (const entry of census.documents) problems.push(...documentProblems(rehydrateCensus(entry)).map((p) => `${entry.id}: ${p}`))
  for (const entry of manifest.inputs.filter((input) => input.path !== CENSUS)) problems.push(...documentProblems(JSON.parse(read(entry.path))).map((p) => `${entry.path}: ${p}`))
  return problems
}

// ── The save, load, save arm (PROG-E0D, E0 task 4's round-trip half) ───────────────────────────────
// WHAT IT RUNS. Each pinned document, in its stored legacy shape, goes through the real write guard,
// is serialized, read back by the real reader (parseEntityLayout) and saved again. Both guards a
// save action can pick are run: the node writer (what a save takes once a surface's render path is
// on) and the legacy type-keyed writer (what a string-cell save still takes).
// WHAT IT PROVES. R1 the second save is byte-identical to the first. R2 no node is lost: every node
// the upgrade mints (placed or benched) is still there under the same id, in the same place, and a
// benched block still holds its bags (the sibling map is the only storage a benched block's content
// has, ADR-1129). R3 a type the registry does not know survives the node writer byte for byte.
// R4 an authored bag that is already in the writer's own canonical form comes back byte for byte
// from both writers. R5 the legacy writer drops nothing that is not declared in the quarantine below.
// CANNOT SEE: a stored value the field sanitizers rewrite on purpose (the census holds synthetic
// markers, so most of its bags are compared against the block's own sanitizer, not the raw bytes);
// a database round trip (jsonb reorders keys; this compares what the guard returns); the Puck catalog.

const bytes = (value) => JSON.stringify(value)
const isBag = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0
const placedIds = (layout) => layout.rows.map((row) => row.cells.map((stack) => stack.map((node) => node.nid)))

/** Losses the LEGACY writer is known to make, printed on every run. An undeclared drop fails; so does
 *  an entry that no longer happens (remove it). The list may shrink and must not grow. */
export const LEGACY_WRITER_QUARANTINE = [
  {
    input: `${FIXTURES}/unknown-nested.json`,
    drops: [
      'rows.unknown-retired-type', 'rows.future-widget',
      'content.unknown-retired-type', 'content.future-widget', 'content.unknown-benched-type',
      'style.unknown-retired-type', 'style.unknown-benched-style',
      'hidden.unknown-hidden-type',
    ],
    reason: 'sanitizeEntityLayout writes through the registry allowlist, so a type the registry does not know is deleted with its bags. The node writer keeps it (ADR-978).',
    ref: 'PROG-E0D',
  },
]

/** The real write guards and the readers they share. Plain Node cannot resolve this repo's `@/` alias or
 *  an extensionless relative import, so the resolver hook is registered first (a resolver, not a transform:
 *  what runs is the shipped file). A test passes the same shape built from its own imports. */
export async function loadWriters() {
  await import('./probe-ts.mjs')
  const [layout, ops, content, registry] = await Promise.all([
    import('../lib/entity-blocks/layout.ts'), import('../lib/entity-blocks/node-ops.ts'),
    import('../lib/entity-blocks/block-content.ts'), import('../lib/entity-blocks/registry.ts'),
  ])
  return {
    saveNodes: ops.sanitizeNodeLayout, saveLegacy: layout.sanitizeEntityLayout, load: layout.parseEntityLayout,
    cleanContent: content.sanitizeBlockContent, cleanStyle: content.sanitizeBlockStyle,
    known: (type) => registry.entityBlockById(type) !== null,
  }
}

/** One document through both writers. `problems` fail the gate; `legacyDrops` is what the legacy writer
 *  deleted (the caller checks it against the quarantine); `tally` counts what was actually compared. */
export function roundTripReport(raw, kind, w) {
  const problems = []
  const legacyDrops = []
  const tally = { nodes: 0, exactBags: 0, benchBags: 0 }
  const before = bytes(raw)
  const types = (raw.rows ?? []).flatMap((row) => (row.cells ?? []).flat()).map((entry) => typeof entry === 'string' ? entry : entry.type)
  const placedTypes = new Set(types)
  const clean = (field, type, bag) => !w.known(type) ? bag : field === 'content' ? w.cleanContent(type, bag) : w.cleanStyle(bag)
  const bags = ['content', 'style'].flatMap((field) => Object.entries(raw[field] ?? {}).filter(([, bag]) => isBag(bag)).map(([type, bag]) => ({ field, type, bag })))
  const canonical = ({ field, type, bag }) => bytes(clean(field, type, bag)) === bytes(bag)
  const count = (entry) => { tally.exactBags++; if (!placedTypes.has(entry.type)) tally.benchBags++ }

  // The node writer.
  const minted = upgradeLayout(raw)
  const first = w.saveNodes(raw, kind)
  if (!first) problems.push('node save: cleared the document')
  else {
    const stored = bytes(first)
    const reread = w.load(JSON.parse(stored))
    if (bytes(reread?.nodes ? w.saveNodes(reread.nodes, kind) : null) !== stored) problems.push('node save: the second save differs from the first')
    if (bytes(placedIds(first)) !== bytes(placedIds(minted))) problems.push('node save: placed nodes were lost, moved or re-minted')
    const benched = new Set(first.bench.map((node) => node.nid))
    for (const node of minted.bench) if (!benched.has(node.nid)) problems.push(`node save: benched ${node.type} was lost`)
    const kept = new Map(allNodes(first).map((node) => [node.nid, node]))
    for (const node of allNodes(minted)) {
      const got = kept.get(node.nid)
      if (!got) continue // already named by one of the two checks above
      tally.nodes++
      if (!w.known(node.type)) { if (bytes(got) !== bytes(node)) problems.push(`node save: unknown ${node.type} changed`) }
      else if (bytes(got.content) !== bytes(w.cleanContent(node.type, node.content)) || bytes(got.style) !== bytes(w.cleanStyle(node.style)) || got.hidden !== node.hidden) problems.push(`node save: ${node.type} lost a bag or its hidden mark`)
    }
    for (const entry of bags.filter(canonical)) {
      const owner = allNodes(first).find((node) => node.type === entry.type && node[entry.field] !== undefined)
      if (!owner || bytes(owner[entry.field]) !== bytes(entry.bag)) problems.push(`node save: ${entry.type}.${entry.field} authored bytes lost`)
      else count(entry)
    }
  }

  // The legacy type-keyed writer.
  const legacy = w.saveLegacy(raw, kind)
  if (legacy) {
    const stored = bytes(legacy)
    if (Object.hasOwn(legacy, 'nodes')) problems.push('legacy save: stored the read-path nodes projection')
    const reread = w.load(JSON.parse(stored))
    if (bytes(reread ? w.saveLegacy(reread, kind) : null) !== stored) problems.push('legacy save: the second save differs from the first')
  }
  const keptTypes = (legacy?.rows ?? []).flatMap((row) => row.cells.flat())
  let at = 0
  for (const type of types) { if (keptTypes[at] === type) at++; else legacyDrops.push(`rows.${type}`) }
  if (at !== keptTypes.length) problems.push('legacy save: placements were reordered or invented')
  for (const entry of bags) {
    const want = clean(entry.field, entry.type, entry.bag)
    if (want === undefined) continue // the block's own sanitizer empties it (a synthetic census marker)
    const got = legacy?.[entry.field]?.[entry.type]
    if (got === undefined || bytes(got) !== bytes(want)) legacyDrops.push(`${entry.field}.${entry.type}`)
    else if (canonical(entry)) count(entry)
  }
  for (const type of raw.hidden ?? []) if (!(legacy?.hidden ?? []).includes(type)) legacyDrops.push(`hidden.${type}`)

  if (bytes(raw) !== before) problems.push('a save mutated its input')
  return { problems, legacyDrops, tally }
}

/** The arm over every pinned input. Returns the problems, the quarantine lines to print, and the totals. */
export function checkLegacyRoundTrip(w, root = process.cwd(), quarantine = LEGACY_WRITER_QUARANTINE) {
  const read = (file) => readFileSync(path.join(root, file), 'utf8')
  const manifest = JSON.parse(read(MANIFEST))
  const inputs = [
    ...JSON.parse(read(CENSUS)).documents.map((entry) => ({ name: entry.id, kind: entry.kind, raw: rehydrateCensus(entry) })),
    ...manifest.inputs.filter((input) => input.path !== CENSUS).map((input) => ({ name: input.path, kind: input.kind ?? 'space', raw: JSON.parse(read(input.path)) })),
  ]
  const problems = []
  const notes = []
  const total = { documents: inputs.length, nodes: 0, exactBags: 0, benchBags: 0 }
  for (const { name, kind, raw } of inputs) {
    const report = roundTripReport(raw, kind, w)
    problems.push(...report.problems.map((problem) => `${name}: ${problem}`))
    for (const key of Object.keys(report.tally)) total[key] += report.tally[key]
    const declared = quarantine.find((entry) => entry.input === name)
    const allowed = new Set(declared?.drops ?? [])
    for (const drop of report.legacyDrops) if (!allowed.has(drop)) problems.push(`${name}: legacy save dropped ${drop} (undeclared)`)
    for (const drop of allowed) if (!report.legacyDrops.includes(drop)) problems.push(`${name}: quarantined drop ${drop} no longer happens; remove it from LEGACY_WRITER_QUARANTINE`)
    if (declared) notes.push(`QUARANTINE ${name}: the legacy writer deletes ${declared.drops.join(', ')}. ${declared.reason} (${declared.ref})`)
  }
  for (const entry of quarantine) if (!inputs.some((input) => input.name === entry.input)) problems.push(`${entry.input}: quarantine entry names no pinned input`)
  // A round trip that compared nothing is green over nothing.
  if (!total.nodes || !total.exactBags || !total.benchBags) problems.push('round trip compared no nodes, no authored bags or no benched bags')
  return { problems, notes, total }
}

if (invokedDirectly(import.meta.url)) {
  try {
    const problems = checkNodeDocumentSafety()
    if (problems.length) { console.error(`✗ node-document-safety:\n${problems.join('\n')}`); process.exitCode = 1 }
    else console.log('✓ node-document-safety: pinned census + fixtures preserve node identity, duplicate placements, unknown authored bags and stored bench')
    if (!problems.length) {
      const arm = checkLegacyRoundTrip(await loadWriters())
      for (const note of arm.notes) console.log(note)
      if (arm.problems.length) { console.error(`✗ node-document-safety, save/load/save:\n${arm.problems.join('\n')}`); process.exitCode = 1 }
      else console.log(`✓ node-document-safety, save/load/save: ${arm.total.documents} documents saved, loaded and saved again byte-identical through both write guards; ${arm.total.nodes} nodes kept, ${arm.total.exactBags} authored bags byte for byte (${arm.total.benchBags} on benched blocks)`)
    }
  } catch (error) { console.error(`node-document-safety could not inspect its inputs: ${error.message}`); process.exitCode = INDETERMINATE }
}
