// EMAIL-238: every block the email writer offers sends, on every theme, and reads. For each block in the writer's
// Add menu (lib/spaces/email-editor-core.ts ADD_CHOICES) and each email theme (lib/theme/mega-surfaces.ts), with
// and without a Space's own accent: the block is one the email renderer draws and the save keeps (the email
// palette), it renders something, and the palette it wears reads (body, muted and link ink at 4.5:1 on the card,
// the footer grey at 4.5:1 on the page, a button label at 3:1 on its fill). Fails while the Gallery sends nothing
// (the web gallery is not an email block) and while a theme's link or footer ink sits under AA.
// Run: node --experimental-strip-types --no-warnings --import ./scripts/probe-ts.mjs scripts/probes/EMAIL-238.mjs
const { ADD_CHOICES, editorBlocks } = await import('../../lib/spaces/email-editor-core.ts')
const { EMAIL_PALETTE_BLOCK_IDS } = await import('../../lib/entity-blocks/registry.ts')
const { MEGA_SURFACES } = await import('../../lib/theme/mega-surfaces.ts')
const { spaceEmailBrand } = await import('../../lib/spaces/email-colors.ts')
const { compileEmailDoc } = await import('../../lib/email-studio/shell.ts')
const { contrastRatio } = await import('../../lib/spaces/accent.ts')
const { sanitizeNodeLayout } = await import('../../lib/entity-blocks/node-ops.ts')

const IMG = 'https://images.unsplash.com/photo-1.jpg'
const SAMPLE = {
  heading: { text: 'Come sit with us' },
  text: { text: 'Hi, a <a href="https://frequencylocal.com">link</a> in the words.' },
  quote: { text: 'Come as you are.', by: 'A member' },
  image: { src: IMG, alt: 'A circle' },
  photoHero: { image: IMG, alt: 'A circle', title: 'See you there', subtitle: 'Sunday' },
  photoGrid: { images: [IMG, IMG, IMG], alt: 'The circle' },
  eventCard: { title: 'First circle', when: 'Sun', where: 'Here', url: 'https://frequencylocal.com/e', image: IMG },
  circleCard: { title: 'Morning Circle', blurb: 'Thursdays', url: 'https://frequencylocal.com/c', image: IMG },
  productCard: { title: 'Journal', price: '$20', url: 'https://frequencylocal.com/m', image: IMG },
  button: { label: 'Save my seat', url: 'https://frequencylocal.com/e' },
  divider: {},
}
const bad = []
for (const c of ADD_CHOICES) {
  if (!EMAIL_PALETTE_BLOCK_IDS.has(c.type)) bad.push(`"${c.label}" (${c.type}) is not an email block: it sends nothing and the save drops it`)
  if (!(c.type in SAMPLE)) bad.push(`no sample for "${c.label}" (${c.type})`)
}
// An older draft's web gallery opens as the email Gallery, photos kept.
const old = editorBlocks({ rows: [{ id: 'r1', columns: 1, cells: [[{ nid: 'n0000000001', type: 'gallery', content: { images: [IMG] } }]] }], bench: [] })
if (old[0]?.type !== 'photoGrid' || old[0]?.content?.images?.[0] !== IMG) bad.push('an older Gallery does not open as the email Gallery')
const themes = Object.keys(MEGA_SURFACES)
for (const theme of themes) {
  for (const accent of [null, '#E2912F', '#3366CC']) {
    const tag = `${theme}${accent ? ` + ${accent}` : ''}`
    const brand = spaceEmailBrand({ name: 'Space', preferences: { megaTheme: { theme } }, brandAccent: accent })
    const k = brand.colors
    for (const [name, fg, bg, min] of [
      ['words', k.text, k.surface, 4.5],
      ['muted words', k.muted, k.surface, 4.5],
      ['links', k.primaryStrong, k.surface, 4.5],
      ['footer', k.subtle, k.canvas, 4.5],
      ['button label', k.onPrimary, k.primary, 3],
    ]) {
      if (/^#[0-9a-f]{6}$/i.test(fg) && /^#[0-9a-f]{6}$/i.test(bg) && contrastRatio(fg, bg) < min) bad.push(`${tag}: ${name} ${contrastRatio(fg, bg).toFixed(2)}:1 under ${min}`)
    }
    for (const c of ADD_CHOICES) {
      const node = { nid: 'n0000000002', type: c.type, content: SAMPLE[c.type] ?? {} }
      const kept = sanitizeNodeLayout({ rows: [{ id: 'r1', columns: 1, cells: [[node]] }], bench: [] }, 'email')
      const saved = kept?.rows?.[0]?.cells?.[0]?.[0]
      if (!saved) { bad.push(`${tag}: "${c.label}" is dropped on save`); continue }
      const { html } = compileEmailDoc({ layout: kept, subject: 's', preheader: '' }, { colors: k, brand })
      const body = (html.split('data-fq="fq-body"')[1] ?? '').split('</td>')[0]
      if (!/<(h2|p|img|a|div|blockquote|table)\b/.test(body)) bad.push(`${tag}: "${c.label}" sends nothing`)
    }
  }
}
if (bad.length) {
  console.error(`EMAIL-238: ${bad.length} problem(s)\n  ` + [...new Set(bad)].slice(0, 40).join('\n  '))
  process.exit(1)
}
console.log(`EMAIL-238: ${ADD_CHOICES.length} writer blocks send and read on ${themes.length} themes x 3 accents`)
