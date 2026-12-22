// Admin and Janitor open every /build page, restricted ones included, with no named approval.
// Everyone else (ordinary staff, founders, invite holders) keeps the named-approval gate.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { openableItems } from '../../lib/build-access/access.ts'

const restricted = ['how', 'vision', 'governance', 'coo', 'coo-job', 'ownership', 'founding']
const items = ['lab', ...restricted].map((slug, i) => ({
  slug, category_slug: 'partners', kind: 'page', href: '/build/' + slug, invite_token: String(i).padStart(32, '0'),
}))
const lib = { items, categories: [], roles: [] }
const all = items.map((i) => i.slug)
assert.deepEqual([...openableItems(lib, [], true, true)], all)
assert.deepEqual([...openableItems(lib, [], false, true)], all)
assert.deepEqual([...openableItems(lib, [], true)], ['lab'])
assert.deepEqual([...openableItems(lib, [], false)], [])
const store = readFileSync('lib/build-access/store.ts', 'utf8')
assert.match(store, /openableItems\(library, grants, staff, isJanitor\(caller\?\.webRole\)\)/)
assert.match(readFileSync('lib/core/roles.ts', 'utf8'), /return webRole === 'janitor' \|\| webRole === 'admin'/)
console.log('Admin and Janitor open every /build page; others keep named approvals')
