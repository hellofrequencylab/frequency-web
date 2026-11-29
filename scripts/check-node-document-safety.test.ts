import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { checkNodeDocumentSafety, documentProblems, integrityProblems } from './check-node-document-safety.mjs'
import { upgradeLayout, allNodes, type NodeLayout } from '../lib/entity-blocks/node-tree'

const corpusPath = 'scripts/entity-layout-corpus.json'
const fixturePath = 'scripts/fixtures/node-document-safety/unknown-nested.json'
const manifest = JSON.parse(readFileSync('scripts/node-document-safety-manifest.json', 'utf8'))
const read = (file: string) => readFileSync(file, 'utf8')
const fixture = () => JSON.parse(read(fixturePath))
const mutate = (change: (doc: NodeLayout) => void) => (input: unknown) => {
  const doc = upgradeLayout(input)
  if (doc) change(doc)
  return doc
}

describe('node document safety gate', () => {
  it('runs the real pinned structural archive and adversarial fixture', () => {
    expect(checkNodeDocumentSafety()).toEqual([])
  })

  it('does not accept a recaptured corpus without a reviewed hash', () => {
    expect(integrityProblems(manifest, (file: string) => file === corpusPath ? read(file) + ' ' : read(file), ['unknown-nested.json'])).toContain(`${corpusPath}: sha256 changed; recapture with reason`)
  })

  it('fails missing input, orphan fixture and an empty input manifest', () => {
    expect(integrityProblems(manifest, () => { throw new Error('missing') }, ['orphan.json']).join('\n')).toContain('missing input')
    expect(integrityProblems(manifest, read, ['orphan.json']).join('\n')).toContain('orphan fixture')
    expect(integrityProblems({ ...manifest, inputs: [] }, read, []).join('\n')).toContain('manifest inputs missing')
  })

  it('does not permit a fixture path to leave the declared scope', () => {
    const outside = { ...manifest, inputs: [...manifest.inputs, { ...manifest.inputs[1], path: 'scripts/fixtures/node-document-safety/../other.json' }] }
    expect(integrityProblems(outside, read, ['unknown-nested.json']).join('\n')).toContain('outside fixture scope')
  })

  it('detects deleted unknown authored bytes, including nested bytes', () => {
    const lossy = mutate((doc) => {
      const node = allNodes(doc).find((n) => n.type === 'unknown-retired-type')!
      node.content = { text: 'normalized away' }
    })
    expect(documentProblems(fixture(), lossy)).toContain('unknown-retired-type.content: authored bytes lost')
  })

  it('detects lost stored bench content and style', () => {
    const lossy = mutate((doc) => { doc.bench = [] })
    expect(documentProblems(fixture(), lossy)).toContain('unknown-benched-type.content: authored bytes lost')
    expect(documentProblems(fixture(), lossy)).toContain('unknown-benched-style.style: authored bytes lost')
  })

  it('detects removal of a duplicate placement even when all content survives', () => {
    const dedupe = mutate((doc) => { doc.rows[0].cells[0] = doc.rows[0].cells[0].filter((node, index) => index !== 2) })
    expect(documentProblems(fixture(), dedupe)).toContain('placement types or duplicates were lost or reordered')
  })

  it('detects identity collision, mutation and nondeterministic identity', () => {
    expect(documentProblems(fixture(), mutate((doc) => { for (const n of allNodes(doc)) n.nid = 'nabcdef' }))).toContain('unstable or duplicate node ids')
    const raw = fixture()
    expect(documentProblems(raw, (input: unknown) => { (input as Record<string, unknown>).template = 'mutated'; return upgradeLayout(input) })).toContain('upgrade mutated its input')
    let next = 0
    expect(documentProblems(fixture(), mutate((doc) => { doc.rows[0].cells[0][0].nid = `nabcdef${next++}` }))).toContain('node ids are not deterministic')
  })
})

// PROG-E0D: the save, load, save arm. The writers are the shipped write guards; each mutant below is one
// way a save path could lose author work, and the arm has to name it.
describe('save, load, save round trip', async () => {
  const { checkLegacyRoundTrip, roundTripReport, LEGACY_WRITER_QUARANTINE } = await import('./check-node-document-safety.mjs')
  const { sanitizeEntityLayout, parseEntityLayout } = await import('../lib/entity-blocks/layout')
  const { sanitizeNodeLayout } = await import('../lib/entity-blocks/node-ops')
  const { sanitizeBlockContent, sanitizeBlockStyle } = await import('../lib/entity-blocks/block-content')
  const { entityBlockById } = await import('../lib/entity-blocks/registry')
  const real = {
    saveNodes: sanitizeNodeLayout, saveLegacy: sanitizeEntityLayout, load: parseEntityLayout,
    cleanContent: sanitizeBlockContent, cleanStyle: sanitizeBlockStyle,
    known: (type: string) => entityBlockById(type) !== null,
  }
  const authored = () => JSON.parse(read('scripts/fixtures/node-document-safety/legacy-benched-authored.json'))

  it('holds over every pinned input with the shipped write guards', () => {
    const arm = checkLegacyRoundTrip(real)
    expect(arm.problems).toEqual([])
    expect(arm.total.documents).toBeGreaterThanOrEqual(39)
    expect(arm.total.benchBags).toBeGreaterThan(0)
    expect(arm.notes).toHaveLength(LEGACY_WRITER_QUARANTINE.length)
  })

  it('keeps the benched bags of the authored fixture byte for byte through both writers', () => {
    const raw = authored()
    const nodes = sanitizeNodeLayout(raw, 'space')!
    const legacy = sanitizeEntityLayout(raw, 'space')!
    for (const type of ['about', 'story']) {
      expect(JSON.stringify(nodes.bench.find((n) => n.type === type)?.content)).toBe(JSON.stringify(raw.content[type]))
      expect(JSON.stringify(legacy.content?.[type])).toBe(JSON.stringify(raw.content[type]))
    }
    expect(JSON.stringify(nodes.bench.find((n) => n.type === 'heading')?.style)).toBe(JSON.stringify(raw.style.heading))
    expect(JSON.stringify(legacy.style?.heading)).toBe(JSON.stringify(raw.style.heading))
  })

  it('names a node writer that drops the bench', () => {
    const lossy = { ...real, saveNodes: (raw: unknown, kind: 'space') => { const out = sanitizeNodeLayout(raw, kind); return out ? { ...out, bench: [] } : out } }
    const problems = roundTripReport(authored(), 'space', lossy).problems
    expect(problems).toContain('node save: benched about was lost')
    expect(problems).toContain('node save: about.content authored bytes lost')
  })

  it('names a node writer that rewrites an unknown block', () => {
    const lossy = { ...real, saveNodes: (raw: unknown, kind: 'space') => {
      const out = sanitizeNodeLayout(raw, kind)
      for (const node of out ? allNodes(out) : []) if (node.type === 'unknown-retired-type') node.content = { text: 'normalized' }
      return out
    } }
    expect(roundTripReport(fixture(), 'space', lossy).problems).toContain('node save: unknown unknown-retired-type changed')
  })

  it('names a save that is not stable across a reload', () => {
    let saves = 0
    const drifting = { ...real, saveLegacy: (raw: unknown, kind: 'space') => { const out = sanitizeEntityLayout(raw, kind); return out && saves++ ? { ...out, hidden: undefined } : out } }
    expect(roundTripReport(authored(), 'space', drifting).problems).toContain('legacy save: the second save differs from the first')
  })

  it('fails an undeclared legacy drop and a quarantine entry that no longer happens', () => {
    expect(checkLegacyRoundTrip(real, process.cwd(), []).problems).toContain(`${fixturePath}: legacy save dropped content.unknown-benched-type (undeclared)`)
    const stale = [{ ...LEGACY_WRITER_QUARANTINE[0], drops: [...LEGACY_WRITER_QUARANTINE[0].drops, 'content.text'] }]
    expect(checkLegacyRoundTrip(real, process.cwd(), stale).problems).toContain(`${fixturePath}: quarantined drop content.text no longer happens; remove it from LEGACY_WRITER_QUARANTINE`)
    const lossy = { ...real, saveLegacy: (raw: unknown, kind: 'space') => { const out = sanitizeEntityLayout(raw, kind); if (out?.content) delete out.content.about; return out } }
    expect(roundTripReport(authored(), 'space', lossy).legacyDrops).toEqual(['content.about'])
  })

  it('holds the quarantine at one entry: it may shrink, not grow', () => {
    expect(LEGACY_WRITER_QUARANTINE.length).toBeLessThanOrEqual(1)
  })
})
