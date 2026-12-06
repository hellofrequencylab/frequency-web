// LIVE-3123: the archive site kit must render only in Daniel's editor preview and never replace public content.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const read = (path) => readFileSync(path, 'utf8')
const failures = []
const canvas = read('components/sites/editor/canvas.tsx')
const shell = read('components/sites/editor/shell.tsx')
const preview = read('components/sites/editor/daniel-tyack-site-preview.tsx')
const test = read('components/sites/editor/canvas.render.test.tsx')
const css = read('components/sites/editor/daniel-tyack-site-preview.module.css')
const siteThemes = read('lib/sites/editor/state.ts')
const themeTokens = read('lib/theme/daniel-tyack.ts')
const assets = 'public/brand/daniel-tyack-site'

if (!existsSync('components/sites/editor/daniel-tyack-site-preview.tsx')) failures.push('private site preview component is missing')
if (!canvas.includes("danielTyackPreview && theme === 'DanielTyack'")) failures.push('custom site rendering is not behind the Daniel theme preview gate')
if (!canvas.includes('<DanielTyackSitePreview pageSlug={pageSlug} />')) failures.push('private canvas does not render the complete site kit')
if (!shell.includes('danielTyackPreview={spaceSlug === \'danieltyack\'}')) failures.push('editor does not restrict the preview flag to the danieltyack Space')
if (/DanielTyack/.test(siteThemes.match(/WEBSITE_THEMES_LIVE[^\n]*/)?.[0] ?? '')) failures.push('DanielTyack entered the published website theme allowlist')
for (const [slug, label] of [['home', 'Home'], ['frequency', 'Frequency'], ['healer', 'Healer'], ['maker', 'Maker'], ['press', 'Media'], ['about', 'About'], ['contact', 'Contact']]) {
  if (!preview.includes(`id: '${slug}', label: '${label}'`)) failures.push(`preview page ${label} is missing`)
}
for (const item of ['Gatherings', 'Testimonial', 'portfolio facts', 'Short bio', 'Verified public contact route', 'Signup connection needed', 'Frequency Sites destination needed']) {
  if (!preview.includes(item)) failures.push(`explicit placeholder coverage is missing: ${item}`)
}
if (!preview.includes('disabled placeholder="Name"') || !preview.includes('disabled placeholder="Email"') || !preview.includes('never sends or stores a message')) failures.push('contact preview is not fail-closed')
if (!test.includes('renders the seven-page Daniel site instead of legacy page data only in the private preview')) failures.push('focused canvas regression test is missing')
if (!css.includes('var(--dt-') || !css.includes('@media(max-width:600px)') || !css.includes('prefers-reduced-motion:reduce')) failures.push('responsive stylesheet does not use the private token and motion contract')
const declaredTokens = new Set([...themeTokens.matchAll(/"(--dt-[a-z0-9-]+)"/g)].map((match) => match[1]))
const usedTokens = new Set([...css.matchAll(/var\((--dt-[a-z0-9-]+)/g)].map((match) => match[1]))
for (const token of usedTokens) if (!declaredTokens.has(token)) failures.push(`preview uses an undeclared Daniel design token: ${token}`)
const usedPhotos = new Set([...preview.matchAll(/name="([a-z0-9-]+\.jpg)"/g)].map((match) => match[1]))
for (const photo of usedPhotos) if (!existsSync(`${assets}/photos/${photo}`)) failures.push(`preview photo asset is missing: ${photo}`)
const usedMarks = new Set([...preview.matchAll(/(?:Mark|sigil):?[^\n]{0,60}?name="([a-z0-9-]+)"/g)].map((match) => match[1]))
for (const mark of usedMarks) if (!existsSync(`${assets}/sigils/${mark}.svg`)) failures.push(`preview sigil asset is missing: ${mark}`)
for (const name of ['arrow-up-right', 'arrow-right', 'menu', 'close']) if (!read(`${assets}/icons.svg`).includes(`<symbol id="${name}"`)) failures.push(`preview icon is missing from the supplied sprite: ${name}`)
for (const [, logo] of preview.matchAll(/\/logos\/([a-z0-9-]+\.png)/g)) if (!existsSync(`${assets}/logos/${logo}`)) failures.push(`preview logo asset is missing: ${logo}`)
const pageCount = readdirSync(assets, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? readdirSync(`${assets}/${entry.name}`).map((name) => `${entry.name}/${name}`) : [entry.name]).length
if (pageCount !== 23) failures.push(`expected 23 supplied logo/photo/sigil/sprite assets, found ${pageCount}`)
const iconCount = [...read(`${assets}/icons.svg`).matchAll(/<symbol\b/g)].length
if (iconCount !== 66) failures.push(`expected all 66 supplied icons, found ${iconCount}`)
if (failures.length) {
  console.error(failures.map((failure) => `✗ ${failure}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3123: seven pages, all supplied assets, owner-only editor gate, inactive unverified actions, and published allowlist exclusion')
