// Exercise the actual policy with synthetic links, including a stale broad grant.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { openableItems, resolveToken } from '../../lib/build-access/access.ts'
import { allocate, estimate, whole } from '../../app/(brief)/build/founding/math.ts'

const token = (i) => String(i).padStart(32, '0')
const restricted = ['how', 'vision', 'governance', 'coo', 'coo-job', 'ownership', 'ownership-coop',
  'ownership-founders', 'ownership-governance', 'founding', 'future']
const items = ['lab', ...restricted].map((slug, i) => ({
  slug, category_slug: 'partners', kind: 'page', href: '/build/' + slug, invite_token: token(i),
}))
const lib = {
  items, categories: [{ slug: 'partners', invite_token: token(50) }],
  roles: [{ slug: 'founder', all_access: true, category_slugs: ['partners'], item_slugs: restricted, invite_token: token(51) }],
}
const grant = (scope, target, granted_via = 'link') => ({ scope, target, granted_via })
const pages = (grants, staff = false) => [...openableItems(lib, grants, staff)]
assert.deepEqual(pages([]), [])
assert.deepEqual(pages([], true), ['lab'])
for (const via of ['link', 'admin']) {
  assert.deepEqual(pages([grant('role', 'founder', via)]), ['lab'])
  assert.deepEqual(pages([grant('category', 'partners', via)]), ['lab'])
}
for (const item of items.slice(1)) {
  assert.equal(resolveToken(lib, item.invite_token), null)
  assert.deepEqual(pages([grant('item', item.slug)]), [])
  assert.deepEqual(pages([grant('item', item.slug, 'admin')]), [item.slug])
}
for (const scope of ['review-finance', 'review-ownership']) {
  assert.deepEqual(pages([grant('role', scope)]), [])
}
assert.deepEqual(pages([grant('role', 'review-finance', 'admin')]), ['how', 'vision'])
const owner = grant('role', 'review-ownership', 'admin')
assert.deepEqual(pages([owner]), restricted.filter((s) => s.startsWith('ownership') || ['governance', 'founding'].includes(s)))
assert.deepEqual(pages([owner, grant('role', 'founder')], true), ['lab', ...pages([owner])])
assert.deepEqual(pages([grant('role', 'founder')], true), ['lab'])
assert.equal(resolveToken(lib, token(0)).landing, '/build/lab')
assert.equal(resolveToken(lib, token(50)).scope, 'category')
assert.equal(resolveToken(lib, token(51)).scope, 'role')
assert.equal(resolveToken(lib, 'invalid'), null)
assert.deepEqual([...openableItems({ ...lib, items: [] }, [owner], true)], [])
assert.deepEqual([...openableItems({ ...lib, items: [{ ...items[0], href: '/build/how' }] }, [], true)], [])

const read = (name) => readFileSync('app/(brief)/build/' + name, 'utf8')
const page = read('founding/page.tsx')
assert.match(page, /await buildGate\('founding'\)\s+if \(locked\) return locked\s+const plan = await readProposal\(\)/)
assert.match(read('_library/gate.tsx'), /viewer\.profileId && viewer\.openable\.has\(itemSlug\)/)
assert.doesNotMatch(read('page.tsx'), /viewer\.isStaff/)
assert.match(read('file/route.ts'), /!viewer\.profileId \|\| !viewer\.openable\.has\(item\)[\s\S]+await getPlatformSetting\('build_founding_pdf_v1'/)
assert.match(read('file/route.ts'), /private, no-store/)
assert.match(read('build-pages.ts'), /href: '\/build\/founding'/)
assert.match(readFileSync('lib/how/brief-events.ts', 'utf8'), /'\/build\/founding'/)
assert.deepEqual(estimate(120, 7, '2'), { count: 3, cost: 14, total: 134 })
assert.deepEqual(estimate(240, 7, '0'), { count: 1, cost: 0, total: 240 })
for (const s of ['-1', '3.5', '2e7', '', '2,0', '1000000000']) assert.equal(whole(s), null)
assert.equal(whole('1,200'), 1200)
for (const saved of ['0', '30', '90', '100']) {
  for (const left of ['0', '50', '99', '999999999']) {
    const r = allocate([left, '30', saved], 3, [30, 30, 30, 10])
    assert.equal(r.added, Math.min(Number(left), Math.max(0, 90 - Number(saved))))
    assert.equal(r.cents.reduce((a, b) => a + b, 0) + 100 * r.added, 100 * Number(left))
    if (r.remaining > 0) assert.equal(r.available, 0)
  }
}
console.log('Build access, gated documents, costs and reserves passed')
