import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = name => readFileSync('app/(brief)/build/' + name, 'utf8')
const page = read('creator-beta/page.tsx')
const plan = read('creator-beta/plan.ts')
const book = read('creator-beta/launch-book.tsx')
assert.ok(page.includes('robots: LINK_ONLY_ROBOTS') && page.includes("dynamic = 'force-dynamic'"))
assert.ok(page.indexOf("buildGate('creator-beta')") > 0 && page.indexOf('if (locked)') < page.indexOf('await readPlan('))
assert.ok(plan.indexOf('if (!await ownsPlan(profileId))') > 0)
assert.ok(plan.indexOf('if (!await ownsPlan(profileId))') < plan.indexOf("getPlatformSetting('build_creator_beta_v1'"))
assert.match(page, /PrivatePageTracker page="\/build\/creator-beta"/)
assert.match(read('build-pages.ts'), /href: '\/build\/creator-beta'/)
assert.match(read('page.tsx'), /ownsPlan\(viewer.profileId\)/)
assert.ok(book.includes('plan.paths.map') && book.includes('path.yes') && book.includes('path.no'))
assert.ok(book.includes('<Timeline') && book.includes('<Scorecard'))
assert.ok(read('creator-beta/timeline.tsx').includes('aria-pressed'))
assert.doesNotMatch(book, /dangerouslySetInnerHTML/)
