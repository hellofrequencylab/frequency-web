// The workshop uses the owner's Shop in both editors. Without a ready account the product must still have a working way to ask.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (path) => readFileSync(path, 'utf8')
const canvas = read('components/sites/editor/canvas.tsx')
assert.match(read('components/sites/editor/shell.tsx'), /!selected && isKitSectionKey\(selectedId\)/)
assert.match(read('next.config.ts'), /hostname: "aidentyack\.com", pathname: "\/sites\/aiden-tyack\/photos\/\*\*"/)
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
