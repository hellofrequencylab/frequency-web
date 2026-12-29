// EMAIL-243: the email writer gives a block real control over its look, and the sent email honours it. Daniel
// 2026-12-29: "Add more controls over fonts, accents, images, etc." For each Style step the Design tab offers
// (components/frequency/email/block-look.tsx): the save keeps it (sanitizeNodeLayout, 'email'), the renderer draws
// it (lib/email-studio/render.ts), and a block with no step set renders exactly as before. Also: a Button's own
// Alignment field lines it up (it was ignored), and a photo can link somewhere when tapped.
// Run: node --experimental-strip-types --no-warnings --import ./scripts/probe-ts.mjs scripts/probes/EMAIL-243.mjs
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const { renderEmailLayout } = await import('../../lib/email-studio/render.ts')
const { sanitizeNodeLayout } = await import('../../lib/entity-blocks/node-ops.ts')
const { emailType } = await import('../../lib/theme/email-type.ts')

const IMG = 'https://images.unsplash.com/photo-1.jpg'
const bad = []
let n = 0
const doc = (type, content, style) => ({ rows: [{ id: 'r1', columns: 1, cells: [[{ nid: `n${String(++n).padStart(10, '0')}`, type, content, ...(style ? { style } : {}) }]] }], bench: [] })
/** Saved then sent, the way the writer's save and the send do it. */
const sent = (type, content, style) => {
  const kept = sanitizeNodeLayout(doc(type, content, style), 'email')
  const node = kept.rows[0]?.cells[0]?.[0]
  return { node, html: renderEmailLayout(kept).html }
}

const cases = [
  ['Font serif on words', 'text', { text: 'Hello there' }, { text: { font: 'serif' } }, (h) => h.includes(`font-family:${emailType.serif}`)],
  ['Font mono on a heading', 'heading', { text: 'Hello' }, { text: { font: 'mono' } }, (h) => h.includes('font-family:ui-monospace')],
  ['Accent words', 'text', { text: 'Hello' }, { text: { color: 'accent' } }, (h, base) => h !== base],
  ['Button as a link', 'button', { label: 'Go', url: 'https://frequencylocal.com' }, { button: 'link' }, (h) => h.includes('text-decoration:underline') && !h.includes('fq-btn')],
  ['Button outline', 'button', { label: 'Go', url: 'https://frequencylocal.com' }, { button: 'outline' }, (h) => h.includes('border:2px solid')],
  ['Button dark', 'button', { label: 'Go', url: 'https://frequencylocal.com' }, { button: 'dark' }, (h, base) => h !== base && h.includes('fq-btn')],
  ['Button full width', 'button', { label: 'Go', url: 'https://frequencylocal.com' }, { full: true }, (h) => h.includes('display:block') && h.includes('width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;"')],
  ['Photo half width', 'image', { src: IMG, alt: 'A' }, { width: 'half' }, (h) => h.includes('width="50%"')],
  ['Photo square corners', 'image', { src: IMG, alt: 'A' }, { corners: 'square' }, (h) => h.includes('border-radius:0px')],
  ['Gallery round corners', 'photoGrid', { images: [IMG, IMG], alt: 'A' }, { corners: 'round' }, (h) => h.includes('border-radius:28px')],
  ['Card with square corners', 'text', { text: 'Hello' }, { background: true, corners: 'square' }, (h) => h.includes('border-radius:0px')],
]
for (const [name, type, content, style, ok] of cases) {
  const base = sent(type, content).html
  const { node, html } = sent(type, content, style)
  const want = JSON.stringify(style)
  if (JSON.stringify(node?.style ?? {}) !== want) bad.push(`${name}: the save does not keep ${want} (kept ${JSON.stringify(node?.style ?? null)})`)
  if (!html) bad.push(`${name}: renders nothing`)
  else if (!ok(html, base)) bad.push(`${name}: the sent email does not show it`)
}
// A tampered look keeps nothing it does not know.
const junk = sent('button', { label: 'Go', url: 'https://frequencylocal.com' }, { button: 'red;x', full: 'yes', width: '9', corners: 'x', text: { font: 'Comic' } }).node
if (junk?.style) bad.push(`a tampered look survives the save: ${JSON.stringify(junk.style)}`)
// The Button's own Alignment field lines it up.
if (!sent('button', { label: 'Go', url: 'https://frequencylocal.com', align: 'center' }).html.includes('align="center"')) bad.push("the Button's Alignment field is ignored by the sent email")
// A photo can open a page when tapped, and the save keeps the link.
const linked = sent('image', { src: IMG, alt: 'A', href: 'https://frequencylocal.com/e' })
if (linked.node?.content?.href !== 'https://frequencylocal.com/e') bad.push('the save drops a photo link')
if (!linked.html.includes('<a href="https://frequencylocal.com/e"')) bad.push('a photo link does not reach the sent email')
// The writer offers the steps and the canvas draws them.
const look = read('components/frequency/email/block-look.tsx')
for (const w of ['"Font"', '"Size"', '"Weight"', '"Color"', '"Button"', '"Photo width"', '"Corners"', '"Edit and crop"', '"Line up"', '"Card behind it"', '"Space above"', '"Space below"', 'ImageEditButton'])
  if (!look.includes(w)) bad.push(`the Style section lacks ${w}`)
const ed = read('components/frequency/email/editor.tsx')
if (!ed.includes('<BlockLook ') || !ed.includes('{...lookData(b.style)}')) bad.push('the writer does not show the Style section or draw it on the canvas')
if (!read('components/frequency/email/use-email-editor.ts').includes('const setStyle')) bad.push('the writer cannot save a look')
if (!read('app/themes/frequency/email-pages.css').includes('.em-blk[data-btn="outline"] .mbtn')) bad.push('the canvas does not draw the button looks')
if (bad.length) {
  console.error(`EMAIL-243: ${bad.length} problem(s)\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log(`EMAIL-243: ${cases.length} Style steps save, send and show; tampered looks drop; Button alignment and photo links work`)
