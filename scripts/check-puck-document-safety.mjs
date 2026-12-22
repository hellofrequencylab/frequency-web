#!/usr/bin/env node
// check:puck-document-safety (LIVE-4632, PROG-E0 task 4, the Puck half).
//
// THE QUESTION. check:node-document-safety saves, loads and saves again the ENTITY catalog's documents. Nothing did the
// same for the Puck catalog (lib/page-editor/config.tsx): its census (scripts/stored-block-types.json) holds block TYPES
// only, and the registry is .tsx, which plain Node cannot load. This gate is that round trip.
//
// THE CORPUS. scripts/fixtures/puck-document-safety/, pinned by SHA-256 in scripts/puck-document-safety-manifest.json:
// every block the registry held on the capture day, each with its own defaultProps (the registry-defaults-* files), a
// nested document (Columns inside Container, Columns inside Columns, SpaceLayout slots, a legacy `zones` area, parked
// blocks, a visible block carrying `hidden: false` and `readOnly`), and a document of types the registry does not know
// (at the root, in a slot, two slots deep, parked, and in a zone). Defaults and synthetic copy only, no tenant text.
// `node scripts/check-puck-document-safety.mjs --capture` rewrites them from the live registry; a recapture changes the
// manifest hashes, which is the reviewable trace.
//
// THE WRITERS. The three save paths a Puck document takes today, each run through its real pure guards:
//   pages    /edit publishPage (app/(main)/edit/actions.ts): no write guard; `data` is stored as sent. Read back through
//            isWellFormed, the gate every published marketing route applies before it falls to its template.
//   space    publishSpaceLanding (app/(main)/spaces/[slug]/edit-page/actions.ts): isWellFormedSpaceDoc, then
//            withParkedBlocks(readPageDoc(stored), doc) and withPageDoc. Read back through readPageDoc then
//            withVisibleBlocks, which is what the full editor loads (so the round trip is the real edit cycle).
//   website  saveWebsiteDraft (lib/sites/editor/actions.ts): validWebsiteSnapshot, then nextWebsiteState (publishing).
//            Read back through readWebsiteEditor.
// WHAT IT PROVES, per writer and document. R1 the second save is byte-identical to the first. R2 every block keeps its
// id and its place in document order (slots and zones walked). R3 a block whose type the registry does not know comes
// back byte for byte. R4 nothing else changes: every difference between the stored document and the pinned one is a
// declared entry in PUCK_WRITER_QUARANTINE, printed on every run. An undeclared change fails; so does a declared one that
// no longer happens.
// CANNOT SEE: a database round trip (jsonb reorders keys; this compares what the guards return); the client editors
// between load and save; AssetRef refresh on read (the corpus has no refs, the case where the refresh returns its input);
// the E1 registry's up/down migrations (D6).
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { invokedDirectly } from './lib/invoked-directly.mjs'
import { registerTsxLoader } from './lib/tsx-loader.mjs'

const MANIFEST = 'scripts/puck-document-safety-manifest.json'
const FIXTURES = 'scripts/fixtures/puck-document-safety'
const INDETERMINATE = 79
const MIN_REGISTRY_BLOCKS = 300
const sha = (value) => createHash('sha256').update(value).digest('hex')
const bytes = (value) => JSON.stringify(value)
const record = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const isBlock = (v) => record(v) && typeof v.type === 'string' && record(v.props)
const isBlockList = (v) => Array.isArray(v) && v.length > 0 && v.every(isBlock)

/** Unknown types the corpus places on purpose. Each must stay unknown to the registry, or the fixture tests nothing. */
const UNKNOWN_TYPES = ['RetiredZigZag', 'FutureWidget', 'RetiredBand', 'ParkedRetired', 'ZoneOnlyWidget']

/** Changes a writer is known to make, printed on every run. The list may shrink and must not grow. */
export const PUCK_WRITER_QUARANTINE = [
  {
    writer: 'space',
    input: `${FIXTURES}/nested-slots.json`,
    drops: ['changed Heading#visible-flagged'],
    reason: 'withVisibleBlocks (the full editor\'s loader) rebuilds a top-level block that carries a `hidden` key as { type, props }, so `hidden: false` and any other block-level key on it (here `readOnly`) are gone after the first save. Props and position survive.',
    ref: 'LIVE-4632',
  },
]

/** Every block in document order (content, slots depth first, then each zone), with its own bytes: its slot lists are
 *  replaced by their child ids, so a change deep in a tree is named once, on the block it happened to. */
export function walk(doc) {
  const out = []
  const visit = (list, where) => {
    for (const block of list) {
      if (!isBlock(block)) { out.push({ key: `malformed@${where}`, type: null, own: bytes(block), block }); continue }
      const props = Object.fromEntries(Object.entries(block.props).map(([k, v]) => [k, isBlockList(v) ? v.map((c) => c.props.id) : v]))
      out.push({ key: `${block.type}#${block.props.id}`, type: block.type, own: bytes({ ...block, props }), block })
      for (const [k, v] of Object.entries(block.props)) if (isBlockList(v)) visit(v, `${block.props.id}.${k}`)
    }
  }
  visit(Array.isArray(doc?.content) ? doc.content : [], 'content')
  for (const [zone, list] of Object.entries(record(doc?.zones) ? doc.zones : {})) if (Array.isArray(list)) visit(list, `zone:${zone}`)
  return out
}

/** What differs between the pinned document and the stored one, in the words the quarantine uses. */
export function differences(pinned, stored) {
  if (!stored) return ['document lost']
  const out = []
  if (bytes(pinned.root) !== bytes(stored.root)) out.push('root changed')
  const before = walk(pinned)
  const after = walk(stored)
  const kept = new Map(after.map((n) => [n.key, n]))
  for (const node of before) {
    const got = kept.get(node.key)
    if (!got) out.push(`lost ${node.key}`)
    else if (got.own !== node.own) out.push(`changed ${node.key}`)
  }
  const had = new Set(before.map((n) => n.key))
  for (const node of after) if (!had.has(node.key)) out.push(`invented ${node.key}`)
  const order = (list) => list.map((n) => n.key).filter((k) => had.has(k) && kept.has(k))
  if (bytes(order(before)) !== bytes(order(after))) out.push('blocks reordered')
  if (bytes(Object.keys(pinned.zones ?? {})) !== bytes(Object.keys(stored.zones ?? {}))) out.push('zones changed')
  return out
}

/** The real guards. Plain Node cannot load the .tsx registry, so the transform hook goes first. */
export async function loadWriters() {
  await registerTsxLoader()
  const [{ config }, wellFormed, spaceDoc, spaceBlocks, pages, state] = await Promise.all([
    import('../lib/page-editor/config.tsx'), import('../lib/page-editor/templates/well-formed.ts'), import('../lib/page-editor/templates/space-doc.ts'),
    import('../lib/page-editor/templates/space-blocks.ts'), import('../lib/spaces/profile-pages.ts'), import('../lib/sites/editor/state.ts'),
  ])
  const NOW = '2026-12-22T00:00:00.000Z'
  const known = (type) => Object.hasOwn(config.components, type)
  const writers = {
    pages: {
      initial: (doc) => doc,
      save: (doc) => doc,
      load: (stored) => (wellFormed.isWellFormed(stored) ? stored : null),
      doc: (stored) => stored,
    },
    space: {
      // Before the first save the Space's preferences hold the pinned document as the page's doc.
      initial: (doc) => pages.withPageDoc({}, 'home', doc),
      save: (doc, before) => spaceDoc.isWellFormedSpaceDoc(doc) ? pages.withPageDoc(before, 'home', spaceBlocks.withParkedBlocks(pages.readPageDoc(before, 'home'), doc)) : null,
      load: (stored) => { const doc = pages.readPageDoc(stored, 'home'); return doc ? spaceBlocks.withVisibleBlocks(doc) : null },
      doc: (stored) => pages.readPageDoc(stored, 'home'),
    },
    website: {
      // Nothing stored yet: the editor opens the pinned document as a new draft.
      initial: () => null,
      save: (doc, before) => {
        const draft = before?.draft
          ? { ...before.draft, pages: before.draft.pages.map((p) => (p.slug === 'home' ? { ...p, doc } : p)) }
          : { theme: 'DAWN', pages: [{ slug: 'home', label: 'Home', doc, seo: { title: 'Home', description: '' }, comments: [] }] }
        if (!state.validWebsiteSnapshot(draft)) return null
        const current = before ?? { v: 1, revision: 0, draft, published: null, versions: [] }
        return state.nextWebsiteState(current, draft, true, 'Gate', NOW)
      },
      load: (stored) => state.readWebsiteEditor({ websiteEditor: stored })?.draft.pages.find((p) => p.slug === 'home')?.doc ?? null,
      // The draft and published snapshots are the documents; revision and versions move on every save by design.
      doc: (stored) => stored?.draft.pages.find((p) => p.slug === 'home')?.doc ?? null,
      compare: (stored) => bytes([stored?.draft, stored?.published]),
    },
  }
  return { writers, known, registryTypes: Object.keys(config.components), config }
}

/** One document through one writer: save, serialize, load, save again. */
export function roundTrip(writer, pinned) {
  const problems = []
  const before = bytes(pinned)
  const start = writer.initial(pinned)
  // The first save is what the editor sends after opening the stored document and changing nothing.
  const opened = start === null ? pinned : writer.load(JSON.parse(bytes(start)))
  if (!opened) return { problems: ['the stored document did not load'], diffs: ['document lost'], first: null }
  const first = writer.save(structuredClone(opened), start)
  if (!first) return { problems: [], diffs: ['save refused the document'], first: null }
  const stored = JSON.parse(bytes(first))
  const reopened = writer.load(stored)
  if (!reopened) problems.push('the saved document did not load back')
  else {
    const second = writer.save(structuredClone(reopened), stored)
    const key = writer.compare ?? bytes
    if (!second || key(second) !== key(first)) problems.push('the second save differs from the first')
  }
  if (bytes(pinned) !== before) problems.push('a save mutated its input')
  return { problems, diffs: differences(pinned, writer.doc(stored)), first: writer.doc(stored) }
}

export function integrityProblems(manifest, read, files) {
  const problems = []
  if (manifest.version !== 1 || !manifest.capturedAt || !manifest.scope) problems.push('manifest metadata missing')
  if (!Array.isArray(manifest.inputs) || manifest.inputs.length < 3) return [...problems, 'manifest inputs missing']
  const paths = manifest.inputs.map((e) => e.path)
  if (new Set(paths).size !== paths.length) problems.push('duplicate manifest input')
  for (const entry of manifest.inputs) {
    if (!entry.whyIncluded || !/^[a-f0-9]{64}$/.test(entry.sha256 ?? '')) problems.push(`${entry.path}: incomplete provenance`)
    if (!entry.path.startsWith(`${FIXTURES}/`) || entry.path.includes('..')) { problems.push(`${entry.path}: input outside fixture scope`); continue }
    try { if (sha(read(entry.path)) !== entry.sha256) problems.push(`${entry.path}: sha256 changed; recapture with --capture and say why`) }
    catch { problems.push(`${entry.path}: missing input`) }
  }
  for (const file of files) if (!paths.includes(`${FIXTURES}/${file}`)) problems.push(`${file}: orphan fixture`)
  return problems
}

export function checkPuckDocumentSafety(w, root = process.cwd(), quarantine = PUCK_WRITER_QUARANTINE) {
  const read = (file) => readFileSync(path.join(root, file), 'utf8')
  const manifest = JSON.parse(read(MANIFEST))
  const problems = integrityProblems(manifest, read, readdirSync(path.join(root, FIXTURES)))
  if (problems.length) return { problems, notes: [], total: null }
  const inputs = manifest.inputs.map((entry) => ({ name: entry.path, doc: JSON.parse(read(entry.path)) }))
  const notes = []
  const total = { documents: inputs.length, writers: Object.keys(w.writers).length, blocks: 0, registryTypes: new Set(), unknown: 0, slotted: 0 }
  for (const { name, doc } of inputs) {
    const nodes = walk(doc)
    total.blocks += nodes.length
    for (const n of nodes) { if (n.type && w.known(n.type)) total.registryTypes.add(n.type); if (n.type && !w.known(n.type)) total.unknown++ }
    total.slotted += nodes.length - (doc.content?.length ?? 0)
    for (const [writer, impl] of Object.entries(w.writers)) {
      const report = roundTrip(impl, doc)
      problems.push(...report.problems.map((p) => `${writer} ${name}: ${p}`))
      const declared = quarantine.find((q) => q.writer === writer && q.input === name)
      const allowed = new Set(declared?.drops ?? [])
      for (const diff of report.diffs) if (!allowed.has(diff)) problems.push(`${writer} ${name}: ${diff} (undeclared)`)
      for (const drop of allowed) if (!report.diffs.includes(drop)) problems.push(`${writer} ${name}: quarantined ${drop} no longer happens; remove it from PUCK_WRITER_QUARANTINE`)
      if (declared) notes.push(`QUARANTINE ${writer} ${name}: ${declared.drops.join(', ')}. ${declared.reason} (${declared.ref})`)
      // R3, stated on its own: an unknown block that changed is named even when the change was declared.
      if (report.first) {
        const kept = new Map(walk(report.first).map((n) => [n.key, n.own]))
        for (const n of nodes) if (n.type && !w.known(n.type) && kept.get(n.key) !== n.own && !allowed.has(`changed ${n.key}`) && !allowed.has(`lost ${n.key}`)) problems.push(`${writer} ${name}: unknown ${n.key} did not survive byte for byte`)
      }
    }
  }
  for (const q of quarantine) if (!inputs.some((i) => i.name === q.input) || !w.writers[q.writer]) problems.push(`${q.writer} ${q.input}: quarantine entry names no pinned input or writer`)
  for (const type of UNKNOWN_TYPES) if (w.known(type)) problems.push(`${type} is now a registry type; the unknown fixture no longer tests an unknown block`)
  // A round trip over nothing is green over nothing.
  if (total.registryTypes.size < MIN_REGISTRY_BLOCKS || total.unknown < UNKNOWN_TYPES.length || total.slotted < 5) problems.push(`corpus too thin: ${total.registryTypes.size} registry types, ${total.unknown} unknown blocks, ${total.slotted} nested blocks`)
  return { problems, notes, total: { ...total, registryTypes: total.registryTypes.size, registrySize: w.registryTypes.length } }
}

// ── Capture: rebuild the corpus from the live registry ─────────────────────────────────────────────────────────────
const block = (config, type, id, extra = {}) => ({ type, props: { ...JSON.parse(bytes(config.components[type]?.defaultProps ?? {})), id, ...extra } })

function capture(w) {
  const { config, registryTypes } = w
  const docs = {}
  const CHUNK = 100
  for (let i = 0; i * CHUNK < registryTypes.length; i++) {
    docs[`registry-defaults-${i + 1}.json`] = {
      why: `Every registry block from ${i * CHUNK + 1} to ${Math.min((i + 1) * CHUNK, registryTypes.length)} in registry order, each with its own defaultProps and a stable id. Split at ${CHUNK} so each fits the website editor's 200-block page limit.`,
      doc: { root: { props: { title: `Registry defaults ${i + 1}` } }, content: registryTypes.slice(i * CHUNK, (i + 1) * CHUNK).map((type) => block(config, type, `${type}-default`)) },
    }
  }
  const h = (id, title) => block(config, 'Heading', id, { title })
  const t = (id) => block(config, 'Text', id)
  docs['nested-slots.json'] = {
    why: 'Slots three deep (Container > Columns > Columns), SpaceLayout main and side, a legacy zones area, parked blocks at two top-level places, and a visible block carrying hidden:false and readOnly.',
    doc: {
      root: { props: { title: 'Nested' } },
      content: [
        h('top-heading', 'Top'),
        { ...h('parked-one', 'Parked one'), hidden: true },
        block(config, 'Container', 'outer-container', { content: [
          block(config, 'Columns', 'outer-columns', { count: '3', col1: [h('c1-heading', 'Column one')], col2: [block(config, 'Columns', 'inner-columns', { col1: [t('inner-text')], col2: [h('inner-heading', 'Deep')] })], col3: [] }),
          t('container-text'),
        ] }),
        { ...h('visible-flagged', 'Visible with a flag'), hidden: false, readOnly: { title: true } },
        { ...block(config, 'SpaceLayout', 'space-layout', { main: [t('main-text'), h('main-heading', 'Main')], side: [h('side-heading', 'Side')] }), hidden: true },
        block(config, 'Spacer', 'bottom-spacer'),
      ],
      zones: { 'legacy-drop-zone:area': [h('zone-heading', 'In a zone'), t('zone-text')] },
    },
  }
  docs['unknown-types.json'] = {
    why: 'Types the registry does not know: at the root, in a slot, two slots deep, parked, and in a zone, each with authored props the writers cannot read.',
    doc: {
      root: { props: { title: 'Unknown' } },
      content: [
        { type: 'RetiredZigZag', props: { id: 'retired-root', kicker: 'Old', tone: 'sand', rows: [{ a: 1 }] } },
        block(config, 'Columns', 'unknown-host', { col1: [{ type: 'FutureWidget', props: { id: 'future-slot', mode: 'beta', nested: { deep: [1, 2] } } }], col2: [block(config, 'Container', 'unknown-deep-host', { content: [{ type: 'RetiredBand', props: { id: 'retired-deep', image: 'https://example.com/a.jpg' } }] })] }),
        h('known-sibling', 'A known sibling'),
        { type: 'ParkedRetired', props: { id: 'parked-unknown', title: 'Parked' }, hidden: true },
      ],
      zones: { 'legacy:zone': [{ type: 'ZoneOnlyWidget', props: { id: 'zone-unknown', label: 'Zoned' } }] },
    },
  }
  mkdirSync(FIXTURES, { recursive: true })
  for (const file of readdirSync(FIXTURES)) if (!docs[file]) throw new Error(`${file}: remove the stale fixture first`)
  const inputs = Object.entries(docs).map(([file, { why, doc }]) => {
    const text = `${JSON.stringify(doc, null, 1)}\n`
    writeFileSync(path.join(FIXTURES, file), text)
    return { path: `${FIXTURES}/${file}`, sha256: sha(text), blocks: walk(doc).length, whyIncluded: why }
  })
  const manifest = {
    version: 1,
    capturedAt: new Date().toISOString().slice(0, 10),
    scope: 'The Puck catalog (lib/page-editor/config.tsx) and its three save paths: /edit publishPage, publishSpaceLanding, saveWebsiteDraft. Registry defaults and synthetic copy only; no tenant text.',
    recapture: 'node scripts/check-puck-document-safety.mjs --capture, then commit the new hashes with the reason.',
    inputs,
  }
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`captured ${inputs.length} documents, ${inputs.reduce((n, i) => n + i.blocks, 0)} blocks`)
}

if (invokedDirectly(import.meta.url)) {
  try {
    const w = await loadWriters()
    if (process.argv.includes('--capture')) capture(w)
    else {
      const { problems, notes, total } = checkPuckDocumentSafety(w)
      for (const note of notes) console.log(note)
      if (problems.length) { console.error(`✗ puck-document-safety:\n${problems.join('\n')}`); process.exitCode = 1 }
      else console.log(`✓ puck-document-safety: ${total.documents} pinned documents (${total.blocks} blocks, ${total.registryTypes} of ${total.registrySize} registry types, ${total.slotted} nested, ${total.unknown} unknown) saved, loaded and saved again through ${total.writers} writers; every second save byte-identical, ids and order kept, unknown blocks byte for byte`)
    }
  } catch (error) { console.error(`puck-document-safety could not inspect its inputs: ${error.stack ?? error.message}`); process.exitCode = INDETERMINATE }
}
