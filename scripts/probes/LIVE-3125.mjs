// LIVE-3125: the private Daniel Tyack preview renders legibly and its copy is targeted (review of LIVE-3112..3124).
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(path, 'utf8')
const failures = []
const preview = read('components/sites/editor/daniel-tyack-site-preview.tsx')
const css = read('components/sites/editor/daniel-tyack-site-preview.module.css')
const skin = read('components/sites/daniel-tyack-css.ts')

const previewFn = skin.slice(skin.indexOf('export function danielTyackEditorPreviewCss'))
if (/DANIEL_TYACK_CSS\.replaceAll|BLOCK_ALIASES|ROLE_BLOCKS/.test(previewFn)) failures.push('editor preview sheet still carries the native-block element rules that repaint the kit headings')
if (/<Image className=\{`\$\{styles\.sigil\}/.test(preview) || !/mask:var\(--sigil-src\)/.test(css)) failures.push('sigils still render as <img>, which draws their currentColor ink black')
if (preview.includes('id="dt-signup-email"')) failures.push('two signup forms share one static input id')
if (/window\.scrollTo/.test(preview)) failures.push('page changes scroll the editor window, not the preview frame')
if (/<div className=\{`\$\{styles\.photo\}/.test(preview)) failures.push('photo wrapper is a <div> inside the work-door <button>')
if (!/key === 'Escape'/.test(preview)) failures.push('preview dialog has no Escape close')
for (const phrase of ['No gurus', 'Southern California', 'Pull up.', 'Proof I practise', 'Hand me the mic', 'Chickens not included', 'Tired of a site', 'pretend less', 'You will be surprised']) {
  if (preview.includes(phrase)) failures.push(`retired copy is back: ${phrase}`)
}
if (!preview.includes('North County San Diego')) failures.push('copy does not say where Daniel works')
if (!preview.includes('not medical or mental health care')) failures.push('Healer page does not state its limits')
if (failures.length) {
  console.error(failures.map((failure) => `✗ ${failure}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3125: kit sheet only, inked sigils, unique ids, frame scroll, dialog keys, valid door markup, targeted copy')
