// Exercise the public action and the actual conditional update. A scan can race
// the write, but changing a Space, seat, printed slug or destination cannot.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { loadProbeModule as load } from '../lib/probe-module.mjs'

const links = load('lib/qr/links.ts', {
  '@/lib/site': { SITE_URL: 'https://site.invalid' },
  '@/lib/sites/host': { SHORT_LINK_HOST: 'short.invalid', SHORT_LINK_ORIGIN: 'https://short.invalid' },
})
const seat = { actor: 'editor', canEditProfile: true }
let row, writes, seats, race
function from(table) {
  assert.equal(table, 'qr_codes')
  let patch
  const match = []
  return {
    select() { return this },
    update(fields) { patch = fields; return this },
    eq(key, value) { match.push([key, value]); return this },
    is(key, value) { return this.eq(key, value) },
    async maybeSingle() {
      // Mutate the stored row only after the action has read its snapshot.
      if (patch) Object.assign(row, race)
      if (!match.every(([key, value]) => row[key] === value)) return { data: null }
      if (patch) {
        writes++
        Object.assign(row, patch)
      }
      return { data: { ...row } }
    },
  }
}
const codes = load('lib/qr/space-codes.ts', {
  '@/lib/auth': { getCallerProfile: async () => ({ id: 'editor' }) },
  '@/lib/supabase/admin': { createAdminClient: () => ({ from }) },
  '@/lib/spaces/store': { loadRootSpaceId: async () => 'root' },
  '@/lib/spaces/team-access': {
    async getCurrentTeamAccess(space, feature) {
      assert.deepEqual([space, feature], ['north', 'qr'])
      return seats.shift()
    },
  },
  '@/lib/action-result': load('lib/action-result.ts'),
  './codes': load('lib/qr/codes.ts', { crypto }),
  './code-batch': load('lib/qr/code-batch.ts', { './links': links }),
  './links': links,
  '@/lib/pricing/meter-limits': { CREW_SPACE_METER_FLOORS: {} },
  '@/lib/supabase/bound-rpc': {}, '@/lib/spaces/entitlements': {}, '@/lib/core/roles': {},
  '@/lib/spaces/counted-meters': {}, './code-quota': {}, './splash': {}, '@/lib/spaces/reach-pages': {},
  '@/lib/pricing/feature-meters': {}, '@/lib/pricing/plans': {}, '@/lib/pricing/space-allowance': {},
  '@/lib/pricing/paying-accounts': {},
})
const { retargetSpaceCode } = load('lib/qr/code-details-actions.ts', { '@/lib/qr/space-codes': codes })
const original = {
  id: 'id1', space_id: 'north', slug: 'printed', owner_profile_id: 'editor',
  target_url: '/start', destination_type: 'url', active: true, updated_at: 'first', scan_count: 4,
  purpose: null, splash: null, template_id: null, campaign_id: null, source_tag: null,
  switch_at: null, alt_target_url: null, page_path: null, partner_id: null,
}
async function edit(change = {}, latest = seat, url = '/end', version = '/start') {
  row = { ...original }
  writes = 0
  seats = [seat, latest]
  race = change
  return retargetSpaceCode('id1', url, version)
}
for (const latest of [null, { ...seat, canEditProfile: false }, { ...seat, actor: 'other' }]) {
  assert.ok((await edit({}, latest)).error)
  assert.equal(writes, 0)
  assert.deepEqual(row, original)
}
for (const change of [
  { slug: 'replaced' }, { space_id: 'south' }, { target_url: '/another-editor' },
  { destination_type: 'event' }, { campaign_id: 'campaign' }, { switch_at: 'scheduled' },
]) {
  assert.ok((await edit(change)).error)
  assert.equal(writes, 0)
  assert.deepEqual(row, { ...original, ...change })
}
for (const [url, version] of [['/end', '/superseded'], ['/q/printed?m=nfc'], ['javascript:void(0)']]) {
  assert.ok((await edit({}, seat, url, version)).error)
  assert.equal(writes, 0)
}
assert.deepEqual(await edit({ updated_at: 'another-scan', scan_count: 5 }), { data: undefined })
assert.equal(writes, 1)
assert.deepEqual(row, { ...original, target_url: '/end', updated_at: row.updated_at, scan_count: 5 })
console.log('LIVE-5010 passed: seat and printed identity checked, conflicting edits refused, scan preserved')
