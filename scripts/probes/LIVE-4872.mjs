// LIVE-4872: the remaining direct photo pickers (Space logo, marketplace Q&A, support screenshot, Spark
// photos) open the shared editor before they upload. Fails when one uploads without the step.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
for (const f of [
  'components/spaces/site-menu-editor.tsx',
  'components/marketplace/listing-qna.tsx',
  'components/support/report-dialog.tsx',
  'components/studio/spark/spark-dropzone.tsx',
]) {
  const s = read(f)
  if (!/useEditBeforeUpload\(/.test(s) || !/photoEdit\.open\(/.test(s) || !/\{photoEdit\.dialog\}/.test(s)) bad.push(`${f} uploads without the edit step`)
}
if (bad.length) {
  console.error('LIVE-4872: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4872: Space logo, marketplace Q&A, support screenshot and Spark photos open in the shared editor first')
