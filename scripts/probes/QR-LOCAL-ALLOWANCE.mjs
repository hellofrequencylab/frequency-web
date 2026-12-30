// Replay a December Business purchase with the actual studio, meter, grant reader and create action.
// Only the identity, database, notifications and locked quota RPC are fixtures. No network access.
import assert from 'node:assert/strict'
import * as crypto from 'node:crypto'
import { loadProbeModule as load } from '../lib/probe-module.mjs'

const atMs = Date.parse('2026-12-29T12:00:00Z')
// This plan changes in February. Pin only the synchronous catalog initialization to its original date.
function decemberLimits() {
  const now = Date.now
  try {
    Date.now = () => atMs
    return load('lib/pricing/meter-limits.ts', { '@/lib/apps/local-pricing': { planPreview: false } })
  } finally {
    Date.now = now
  }
}
const limits = decemberLimits()
const plans = load('lib/pricing/plans.ts')
const meters = load('lib/pricing/feature-meters.ts', {
  './meter-limits': limits,
  './feature-tiers': {
    tierRankOnAxis: (_, tier) => plans.PLAN_CAPABILITY_RANK[tier] ?? 0,
    tierLabelOnAxis: (_, tier) => tier, tierPriceLabel: () => '', tierPriceCents: () => 0,
  },
})
const keys = load('lib/pricing/allocation-plan.ts', { '@/lib/apps/plan-preview': { meterKeys: { codes: 'space_qr' } } })
const space = { id: 'gallery', plan: 'business', ownerProfileId: 'owner' }
const other = { ...space, id: 'other' }
const active = { space_id: space.id, feature_key: 'space_qr', effective_from: '2026-12-01T00:00:00Z', effective_to: null }
const purchased = { ...active, quantity: 51 }
const grants = [
  { ...active, quantity: 80, effective_from: '2027-01-01T00:00:00Z' },
  { ...active, quantity: 95, effective_to: new Date(atMs).toISOString() },
  { ...active, quantity: 110, feature_key: 'space_crm' },
]
let waived = false
const admin = {
  createAdminClient: () => ({
    from(table) {
      assert.ok(['spaces', 'space_plan_allocations'].includes(table))
      const filters = []
      return {
        select() { return this },
        eq(key, value) { filters.push(row => row[key] === value); return this },
        maybeSingle() {
          const row = [space, other].find(s => filters.every(f => f(s)))
          return { data: row ? { type: 'business', plan: row.plan, limits_waived: waived } : null }
        },
        // Deliberately return stale rows so the actual date recheck has to reject them.
        lte() { return this },
        or() { return { data: grants.filter(row => filters.every(f => f(row))) } },
      }
    },
  }),
}
const ledger = load('lib/pricing/allocations.ts', {
  '@/lib/supabase/admin': admin, '@/lib/pricing/allocation-plan': keys,
})
const meter = load('lib/pricing/space-allowance.ts', {
  '@/lib/collective/member-spaces-store': { inheritedSpacePlan: async (_, plan) => plan },
  '@/lib/supabase/admin': admin, '@/lib/pricing/settings': { featureGatesLive: async () => false },
  '@/lib/pricing/feature-meters': meters, '@/lib/pricing/allocation-plan': keys,
  '@/lib/pricing/allocations': { purchasedAllowance: (id, key) => ledger.purchasedAllowance(id, key, { atMs }) },
})
let editor = true, used = 50
const caps = []
const { spaceCodeCap, spaceCodeLimit, createSpaceCode } = load('lib/qr/space-codes.ts', {
  '@/lib/pricing/feature-meters': meters, '@/lib/pricing/meter-limits': limits,
  '@/lib/pricing/plans': plans, '@/lib/pricing/space-allowance': meter,
  '@/lib/pricing/paying-accounts': { profilePaysForCrew: async () => false },
  '@/lib/auth': { getCallerProfile: async () => ({ id: 'editor' }) },
  '@/lib/spaces/team-access': {
    getCurrentTeamAccess: async (id, key) => {
      assert.deepEqual([id, key], [space.id, 'qr'])
      return { space, actor: 'editor', canEditProfile: editor }
    },
  },
  '@/lib/action-result': load('lib/action-result.ts'),
  './codes': load('lib/qr/codes.ts', { crypto }),
  './code-quota': {
    createCodesWithinCap: async ({ spaceId, ownerId, cap, codes }) => {
      assert.deepEqual([spaceId, ownerId, codes.length], [space.id, 'editor', 1])
      caps.push(cap)
      if (cap !== null && used >= cap) return { status: 'over_cap', used }
      used++
      return { status: 'created', ids: ['fixture'] }
    },
  },
  '@/lib/supabase/admin': admin, '@/lib/supabase/bound-rpc': {}, '@/lib/spaces/store': {},
  '@/lib/spaces/entitlements': {}, '@/lib/core/roles': {}, '@/lib/spaces/counted-meters': {},
  '@/lib/spaces/reach-pages': {}, './code-batch': {}, './links': {}, './splash': {},
})
const add = slug => createSpaceCode(space.id, { title: 'Poster', slug, targetUrl: 'https://example.org/art' })
const check = async (ownerSpace, expected) => {
  assert.equal(await spaceCodeLimit(ownerSpace.id, ownerSpace.ownerProfileId), expected, 'quota writer')
  assert.equal(await spaceCodeCap(ownerSpace), expected, 'QR studio')
}
await check(space, 3)
grants.push(purchased, { ...active, quantity: 9 })
await check(space, 51)
await check(other, 3)
assert.deepEqual(await add('poster-final'), { data: { slug: 'poster-final' } })
assert.match((await add('poster-extra')).error, /51 codes/)
assert.equal(used, 51)
assert.deepEqual(caps, [51, 51])
editor = false
assert.match((await add('poster-denied')).error, /permission/)
assert.equal(caps.length, 2, 'denied editor must not reach the quota writer')
for (const row of grants.slice(-2)) row.effective_to = new Date(atMs).toISOString()
await check(space, 3)
assert.equal(used, 51, 'expiry must not remove existing codes')
waived = true
await check(space, null)
console.log('QR-LOCAL-ALLOWANCE passed. Studio and writer agree on 3, 51 and expiry. The next code and unauthorized writes are refused.')
