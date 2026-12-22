import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

// LIVE-4636 (PROG-E8): Vera's questions-only block coach sits on the selected section of a real website page. Runs the
// real rule module (which fields of a website block she may ask about, sample words read as empty) and reads the
// wiring: the server action fixes the fields from the block type, is owner-only, dark behind EDITOR_CANVAS and spends
// through the one coach seam (coachNewBlock); the editor page reads the switch on the server; the shell mounts the
// shared VeraBlockCoach inside the inspector only when handed onCoach. Fails on a tree without the mount.
const root = process.cwd()
const require = createRequire(path.join(root, 'package.json'))
const ts = require('typescript')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const rule = 'lib/sites/editor/vera-block-coach.ts'
assert.ok(fs.existsSync(path.join(root, rule)), `${rule} exists`)
const code = ts.transpileModule(read(rule), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
const mod = { exports: {} }
new vm.Script(`(function(require,module,exports){${code}\n})`).runInNewContext({ Object, Array, String })(() => ({}), mod, mod.exports)
const { websiteCoachFields, websiteCoachValues } = mod.exports
const config = { components: { Hero: { fields: { title: { type: 'text', label: 'Headline' }, body: { type: 'textarea' }, href: { type: 'select' }, items: { type: 'array' } }, defaultProps: { title: 'Sample' } } } }
const fields = websiteCoachFields(config, 'Hero')
assert.equal(JSON.stringify(fields.map((f) => f.key)), '["title","body"]', 'only text and textarea fields are coached')
assert.equal(fields[0].label, 'Headline')
assert.equal(websiteCoachFields(config, 'constructor').length, 0, 'an inherited key is not a block')
assert.equal(JSON.stringify(websiteCoachValues({ title: 'Sample', body: 'Mine', href: '/x' }, fields, config.components.Hero.defaultProps)), '{"title":"","body":"Mine"}', 'sample words read as empty; non-coach fields dropped')

const actions = read('lib/sites/editor/actions.ts')
const body = actions.slice(actions.indexOf('export async function askVeraAboutWebsiteBlock'))
assert.ok(body.length > 0 && actions.includes('export async function askVeraAboutWebsiteBlock'), 'the website coach action exists')
const fn = body.slice(0, body.indexOf('\n}\n'))
for (const needle of ["envFlag('EDITOR_CANVAS')", 'authorizeWebsiteEditor(host)', 'websiteCoachFields(config, input.blockType)', 'veraMayCoachBlock(', 'coachNewBlock(']) assert.ok(fn.includes(needle), `askVeraAboutWebsiteBlock calls ${needle}`)
assert.ok(!/completeRaw|completeText|anthropic/i.test(fn), 'no second model path: the one coach seam spends')

assert.ok(read('components/sites/editor/editor-page.tsx').includes("veraCoach={envFlag('EDITOR_CANVAS')}"), 'the editor page reads the switch on the server')
assert.ok(read('components/sites/editor/website-editor.tsx').includes('onCoach={veraCoach ? coach : undefined}'), 'the connected editor hands onCoach only while the switch is on')
const shell = read('components/sites/editor/shell.tsx')
assert.ok(/import\('@\/components\/builder\/inspector\/vera-block-coach'\)/.test(shell), 'the shell loads the shared coach component lazily')
assert.ok(/coach=\{onCoach && selectedId \? <VeraBlockCoach[^\n]*fresh=\{selectedId === createdId\}/.test(shell), 'the shell mounts the coach on the selected section, fresh only on the section this tab added')
assert.ok(read('components/sites/editor/inspector.tsx').includes('{coach}'), 'the inspector draws the coach beside its fields')
assert.ok(read('components/builder/inspector/vera-block-coach.tsx').includes('askOverride ? askOverride('), 'the shared coach takes a surface action')
console.log('LIVE-4636 ✓ Vera block coach on the selected website section (dark behind EDITOR_CANVAS)')
