import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const shop = 'app/(main)/spaces/[slug]/settings/shop'
const read = path => readFileSync(path, 'utf8')
for (const route of ['new', '[id]']) {
  assert.ok(read(shop + '/items/' + route + '/page.tsx').includes('spaceId={space.id}'), 'Use the authorized Space for ' + route)
}
const form = read(shop + '/item-form.tsx')
assert.ok(form.includes('loomScopeKey={spaceId}'), 'Shop must open its own Loom')
assert.ok(form.includes('uploadLoomImage(spaceId, '), 'Edited copies must enter the same library')
assert.ok(read('components/ui/multi-image-upload.tsx').includes('scopeKey={loomScopeKey}'), 'Forward the gallery scope')
