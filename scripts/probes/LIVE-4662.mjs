// LIVE-4662: with the right rail folded, form and settings pages fill the middle too (owner "yes", 2026-12-22).
// FocusTemplate and the create flows' spark column carry a hook, and members-shell.css lifts their width cap
// (plus Orders and the narrow console panes) only while the right rail is folded.
// Run: node scripts/probes/LIVE-4662.mjs
import fs from 'node:fs'

const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []
if (!/<div data-focus-template className=/.test(read('components/templates/focus-template.tsx'))) bad.push('FocusTemplate has no data-focus-template hook')
if (!/data-spark-shell=\{bare \? undefined : ''\}/.test(read('components/studio/spark/spark-shell.tsx'))) bad.push('the spark create column has no data-spark-shell hook')
const css = read('app/themes/frequency/members-shell.css').replace(/\/\*[\s\S]*?\*\//g, '')
if (!/\.fqm-body\[data-r="micro"\] :is\(\[data-focus-template\], \[data-spark-shell\], \.mk-orders, \.ap-main\.mc-narrow\) \{ max-width: none \}/.test(css)) bad.push('members-shell.css does not lift the form, settings, Orders and narrow pane caps while the right rail is folded')
if (bad.length) {
  console.error('LIVE-4662 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4662 OK: form and settings pages fill the middle while the right rail is folded')
