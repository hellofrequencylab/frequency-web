import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const createPage = readFileSync('app/(main)/spaces/[slug]/settings/shop/items/new/page.tsx', 'utf8')
const editPage = readFileSync('app/(main)/spaces/[slug]/settings/shop/items/[id]/page.tsx', 'utf8')
const form = readFileSync('app/(main)/spaces/[slug]/settings/shop/item-form.tsx', 'utf8')
const gallery = readFileSync('components/ui/multi-image-upload.tsx', 'utf8')

assert.ok(createPage.includes('spaceId={space.id}'), 'Use the authorized Space for new')
assert.ok(editPage.includes('spaceId={space.id}'), 'Use the authorized Space for [id]')
assert.ok(form.includes('loomScopeKey={spaceId}'), 'Shop must open its own Loom')
assert.ok(form.includes('uploadLoomImage(spaceId, '), 'Edited copies must enter the same library')
assert.ok(gallery.includes('scopeKey={loomScopeKey}'), 'Forward the gallery scope')
