// HYG-109: the Loom crop/rotate editor (ADR-1592). Since LIVE-4870 the editing lives in the ONE shared editor
// (components/image-edit/image-editor.tsx) and the Loom drawer wraps it with its save path. Every check of the
// original inline probe is kept; only the frames and rotate checks follow the editing to the shared file.
import fs from 'node:fs'
import path from 'node:path'
const fail = (m) => { console.error(m); process.exit(1) }
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
const read = (f) => { try { return strip(fs.readFileSync(f, 'utf8')) } catch { return null } }
const dir = 'app/(main)/admin/library/'
const ed = read(dir + 'loom-crop-editor.tsx')
if (ed === null) fail('the Loom has no crop/rotate editor: app/(main)/admin/library/loom-crop-editor.tsx does not exist')
const shared = read('components/image-edit/image-editor.tsx')
if (shared === null) fail('the shared image editor is missing: components/image-edit/image-editor.tsx')
if (!/import\s*\{[^}]*\bImageEditor\b[^}]*\}\s*from\s*'@\/components\/image-edit\/image-editor'/.test(ed) || !/<ImageEditor\b/.test(ed)) fail('the Loom drawer does not use the shared editor')
const geo = read('lib/library/crop-geometry.ts')
if (!geo || !/import\s*\{[^}]*\bCROP_FRAMES\b[^}]*\}\s*from\s*'\.\/renditions'/.test(geo)) fail('CROP_FRAMES still has no editor consumer: lib/library/crop-geometry.ts does not import it')
if (!/\bCROP_FRAMES\b/.test(shared) || !/crop-geometry'/.test(shared)) fail('the editor does not offer the CROP_FRAMES frames through the geometry module')
if (!/\.rotate\(/.test(shared)) fail('the editor does not rotate: no canvas rotate() in the shared editor')
if (!/import\s*\{\s*replaceLibraryAssetFile\s*\}\s*from\s*'\.\/replace-actions'/.test(ed) || !/replaceLibraryAssetFile\(/.test(ed)) fail('the editor does not save through the replace seam (replaceLibraryAssetFile), so a crop would skip recordVersion and ingest')
for (const [name, src] of [['loom-crop-editor.tsx', ed], ['image-editor.tsx', shared]]) {
  if (/@\/lib\/supabase|\.storage\b|\.from\(\s*'library_/.test(src)) fail(`${name} writes storage or library tables itself: a parallel save path that bypasses recordVersion`)
}
const rep = read(dir + 'replace-actions.ts') || ''
const rv = rep.indexOf('recordVersion('), up = rep.indexOf('.upload(')
if (rv < 0 || up < 0 || rv > up) fail('replace-actions.ts no longer calls recordVersion before the upload, so a crop could not be rolled back')
const grid = read(dir + 'loom-grid.tsx') || ''
if (!/dynamic\(\s*\(\)\s*=>\s*import\(\s*'\.\/loom-crop-editor'\s*\)/.test(grid)) fail('loom-grid.tsx does not load the editor through next/dynamic')
const bad = []
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const f = path.join(d, e.name)
    if (e.isDirectory()) walk(f)
    else if (/\.(tsx?|mjs|js)$/.test(e.name) && !/\.test\./.test(e.name)) {
      const s = read(f)
      if (s && /(^|\n)\s*import[^;]*from\s*'[^']*loom-crop-editor'/.test(s)) bad.push(f)
    }
  }
}
for (const r of ['app', 'components', 'lib']) walk(r)
if (bad.length) fail('statically imported, so the editor ships outside its lazy chunk: ' + bad.join(', '))
console.log('ok')
