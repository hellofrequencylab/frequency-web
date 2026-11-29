// PROG-E0D: the node-document-safety gate runs a legacy save, load, save round trip. Three consequences, each
// measured by running the real thing:
//   1. The gate, run the way CI runs it (the package script, in the guards list), exits 0 and reports the round
//      trip over every pinned document, with benched bags compared and the legacy writer's known loss printed.
//   2. Its first arm still prints the line it printed before (an arm was added, none was changed).
//   3. With the shipped write guards swapped for a lossy one, the arm names the loss: a node writer that drops
//      the bench, a writer that rewrites an unknown block, a save that drifts on the second pass, and a legacy
//      drop nobody declared. A gate that cannot fail measures nothing.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'

const bad = []
const GATE = 'scripts/check-node-document-safety.mjs'
const script = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts?.['check:node-document-safety'] ?? ''
const [bin, ...args] = script.split(/\s+/)
if (bin !== 'node' || args.at(-1) !== GATE) bad.push(`check:node-document-safety must run ${GATE}, got: ${script}`)
if (/\|\||;|--warn/.test(script)) bad.push('the package script holds something that can swallow the gate exit code')
const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8')
if (!/guards=\([^)]*\bnode-document-safety\b[^)]*\)/.test(ci)) bad.push('node-document-safety is not in the CI guards list')

const flags = args.slice(0, -1)
const run = (...rest) => spawnSync(process.execPath, [...flags, ...rest], { encoding: 'utf8' })

const gate = run(GATE)
if (gate.status !== 0) bad.push(`the gate must exit 0 on this tree, got ${gate.status}: ${(gate.stderr || gate.stdout).split('\n').slice(0, 4).join(' | ')}`)
if (!gate.stdout.includes('✓ node-document-safety: pinned census + fixtures preserve node identity, duplicate placements, unknown authored bags and stored bench')) bad.push('the first arm no longer prints its own line')
const line = /save\/load\/save: (\d+) documents saved, loaded and saved again byte-identical through both write guards; (\d+) nodes kept, (\d+) authored bags byte for byte \((\d+) on benched blocks\)/.exec(gate.stdout)
if (!line) bad.push('the gate does not report a save, load, save round trip')
else {
  const [documents, nodes, exact, bench] = line.slice(1).map(Number)
  if (documents < 39) bad.push(`the round trip must cover the 37 census documents and both fixtures, covered ${documents}`)
  if (!nodes || !exact || !bench) bad.push(`the round trip compared nothing somewhere: ${nodes} nodes, ${exact} bags, ${bench} benched`)
}
if (!/QUARANTINE .*unknown-nested\.json: the legacy writer deletes /.test(gate.stdout)) bad.push('the legacy writer\'s known loss is not printed')

const mutants = `
import { readFileSync } from 'node:fs'
import { loadWriters, roundTripReport, checkLegacyRoundTrip } from './${GATE}'
const real = await loadWriters()
const doc = (name) => JSON.parse(readFileSync('scripts/fixtures/node-document-safety/' + name, 'utf8'))
const noBench = { ...real, saveNodes: (raw, kind) => { const out = real.saveNodes(raw, kind); return out ? { ...out, bench: [] } : out } }
const rewrite = { ...real, saveNodes: (raw, kind) => { const out = real.saveNodes(raw, kind); for (const row of out?.rows ?? []) for (const stack of row.cells) for (const node of stack) if (node.type === 'future-widget') node.content = {}; return out } }
let saves = 0
const drift = { ...real, saveNodes: (raw, kind) => { const out = real.saveNodes(raw, kind); return out && saves++ ? { ...out, bench: out.bench.slice(1) } : out } }
console.log(JSON.stringify({
  clean: roundTripReport(doc('legacy-benched-authored.json'), 'space', real).problems,
  noBench: roundTripReport(doc('legacy-benched-authored.json'), 'space', noBench).problems,
  rewrite: roundTripReport(doc('unknown-nested.json'), 'space', rewrite).problems,
  drift: roundTripReport(doc('legacy-benched-authored.json'), 'space', drift).problems,
  undeclared: checkLegacyRoundTrip(real, process.cwd(), []).problems,
}))
`
const child = run('--input-type=module', '-e', mutants)
let out = null
try { out = JSON.parse(child.stdout) } catch { bad.push(`the arm could not be driven with a swapped writer: ${(child.stderr || child.stdout).split('\n').slice(0, 3).join(' | ')}`) }
if (out) {
  if (out.clean.length) bad.push(`the shipped writers must pass the authored fixture, got: ${out.clean[0]}`)
  if (!out.noBench.includes('node save: benched about was lost')) bad.push('a node writer that drops the bench was not named')
  if (!out.noBench.includes('node save: story.content authored bytes lost')) bad.push('a benched block\'s lost content was not named')
  if (!out.rewrite.includes('node save: unknown future-widget changed')) bad.push('a rewritten unknown block was not named')
  if (!out.drift.includes('node save: the second save differs from the first')) bad.push('a second save that differs was not named')
  if (!out.undeclared.some((p) => p.endsWith('legacy save dropped rows.unknown-retired-type (undeclared)'))) bad.push('an undeclared legacy drop was not named')
}

if (bad.length) { console.error(`PROG-E0D:\n- ${bad.join('\n- ')}`); process.exit(1) }
console.log(`PROG-E0D ok: ${line[1]} documents round trip through both write guards, ${line[4]} benched bags byte for byte; each lossy writer named`)
