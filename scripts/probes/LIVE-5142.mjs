// The workshop uses the owner's Shop in both editors. Without a ready account the product must still have a working way to ask.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (path) => readFileSync(path, 'utf8')
const canvas = read('components/sites/editor/canvas.tsx')
assert.match(read('components/sites/editor/shell.tsx'), /!selected && isKitSectionKey\(selectedId\)/)
assert.match(read('components/marketplace/product-cover.tsx'), /src=\{workshopPhotoSource\(image\)\}/)
assert.match(read('components/image-edit/image-editor.tsx'), /fetch\(workshopPhotoSource\(src\),/)
assert.match(canvas, /'AidenTyack' \? 'aiden-tyack' : 'craftsman'/)
assert.match(read('components/sites/editor/editor-page.tsx'), /space: \{ \.\.\.content, newWorld \}/)
for (const file of ['components/sites/editor/inspector.tsx', 'components/builder/shell/builder-shell.tsx']) {
  assert.match(read(file), /<ShopSource metadata=\{metadata\} href=/)
}
assert.match(read('components/sites/editor/shop-source.tsx'), /Stripe setup/)
assert.match(read('lib/sites/kits/aiden-tyack-site.ts'), /live: true/)
assert.match(read('lib/sites/new-world-live.ts'), /category: p\.category/)
assert.match(read('components/sites/site-page.tsx'), /workshopInquiry=\{PRIVATE_THEME_SITES\['aiden-tyack'\]\?\.includes\(space\.slug\) && \(await workshopPayments\(space\)\) !== 'ready'\}/)
assert.match(read('components/sites/site-product.tsx'), /inquiry \? \([\s\S]*<RoleContactForm [^>]*subject=\{product\.title\}[\s\S]*: \(\s*<SiteProductForm/)

// The kit expands Preview to the available width. Both device caps must still win there.
const shell = read('app/themes/frequency/editor-shell.css')
const legacy = read('components/sites/editor/editor.css')
for (const [device, width] of [['phone', 390], ['tablet', 820]]) {
  assert.ok(shell.includes(`.pe .stage[data-device="${device}"] .frame{max-width:${width}px`))
  assert.ok(legacy.includes(`.we-stage[data-device=${device}] .we-frame-card{max-width:${width}px`))
}
assert.doesNotMatch(shell, /\.pe\[data-preview="1"\] \.stage \.frame\{[^}]*max-width:none/)
assert.doesNotMatch(legacy, /\.we-shell\[data-preview=true\] \.we-frame-card\{[^}]*max-width:none/)
const catalog = read('app/(main)/spaces/[slug]/settings/shop/catalog-tab.tsx')
assert.doesNotMatch(catalog, /not public anywhere|Shop tab only|Market only/i)
assert.match(catalog, /Your website can show live products/)
