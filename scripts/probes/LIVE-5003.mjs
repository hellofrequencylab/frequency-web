// Run the actual button, server action, Program gate and draft writer against
// synthetic rows. No client SDK or network. Each insert respects slug uniqueness.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { loadProbeModule as load } from '../lib/probe-module.mjs'

const rows = {
  profiles: ['alice', 'bob'].map(id => ({ id, auth_user_id: 'login-' + id, community_role: 'host' })),
  topical_channels: ['north', 'south'].map(id => ({ id, template_id: 'starter', is_active: true })),
  circles: [], circle_profiles: [], memberships: [], circle_channels: [],
}
let login = 'alice', interrupt, repairs = 0
function from(table) {
  const records = rows[table]
  assert.ok(records, table)
  const fields = {}
  let payload
  return {
    select() { return this },
    eq(name, value) { fields[name] = value; return this },
    async maybeSingle() {
      return { data: records.find(row => Object.keys(fields).every(k => row[k] === fields[k])) ?? null }
    },
    insert(row) { assert.equal(table, 'circles'); payload = row; return this },
    async single() {
      if (records.some(row => row.slug === payload.slug)) return { error: { code: '23505' } }
      const id = 'draft-' + records.length
      records.push({ ...payload, id })
      return { data: { id } }
    },
    async upsert(row, { onConflict, ignoreDuplicates }) {
      repairs++
      if (interrupt === table) return { error: { message: 'disconnected' } }
      const keys = onConflict.split(',')
      const found = records.find(item => keys.every(k => item[k] === row[k]))
      if (!found) records.push(row)
      else if (!ignoreDuplicates) Object.assign(found, row)
      return { error: null }
    },
  }
}
const refusal = load('lib/programs/refusal.ts')
const deps = {
  '@/lib/supabase/admin': { createAdminClient: () => ({ from }) },
  '@/lib/programs/refusal': refusal,
  '@/lib/core/roles': load('lib/core/roles.ts'),
  '@/lib/utils': {},
}
const remix = load('lib/circles/remix.ts', {
  ...deps, 'node:crypto': crypto,
  './store': { stampCircleSpaceId: async () => 'root' },
  './templates-data': { getTemplateById: async id => ({ id, name: 'Starter', meetup: 'initial' }) },
  './channels': {}, './capacity': {}, './channel-carriers': {}, '@/lib/circles/about-line': {},
  '@/lib/programs/house-programs': {}, '@/lib/engagement/events': {}, '@/lib/zaps': {},
  '@/lib/onboarding/training': {}, '@/lib/pricing/member-leadership': {},
})
const programs = load('lib/channels/programs.ts', {
  ...deps, '@/lib/circles/remix': remix, '@/lib/distance': {},
  '@/lib/circles/channels': {}, '@/lib/circles/channel-carriers': {},
})
const actions = load('app/(main)/channels/actions.ts', {
  ...deps, '@/lib/channels/programs': programs, '@/lib/channels/categories': {},
  'next/cache': { revalidatePath() {} }, 'next/navigation': {},
  '@/lib/core/load-capabilities': { assertCanCreate: async capability => assert.equal(capability, 'circle.create') },
  '@/lib/supabase/server': { createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: login && { id: 'login-' + login } } }) },
  }) },
})
const key = crypto.randomUUID()
const start = (channel = 'north', member = 'alice', token = key) =>
  actions.startChapterAction(channel, { profileId: member, key: token })

// Stop in each of the three repairable joins. Check that a host edit made
// between failures survives, then race the final pair of retries.
for (const table of ['circle_profiles', 'memberships', 'circle_channels']) {
  interrupt = table
  await assert.rejects(start(), /Try again to finish this draft/)
  assert.equal(rows.circles.length, 1)
  assert.equal(rows[table].length, 0)
  if (table === 'memberships') rows.circle_profiles[0].meetup = 'edited by host'
}
interrupt = null
const [a, b] = await Promise.all([start(), start()])
assert.deepEqual(a, b)
assert.equal(a.circleId, rows.circles[0].id)
assert.equal(rows.circle_profiles[0].meetup, 'edited by host')
assert.deepEqual(rows.memberships, [{ profile_id: 'alice', circle_id: a.circleId, status: 'active', volunteer_role: 'host' }])
assert.deepEqual(rows.circle_channels, [{ circle_id: a.circleId, topical_channel_id: 'north', position: 1 }])
assert.equal(rows.circle_profiles.length, 1)

const before = repairs
login = 'bob'
assert.ok((await start()).refused)
login = null
await assert.rejects(start(), /sign in/)
login = 'alice'
assert.ok((await start('north', 'alice', 'invalid')).refused)
rows.topical_channels[0].is_active = false
assert.equal((await start()).refused, refusal.NOT_TAKING_CHAPTERS)
rows.topical_channels[0].is_active = true
const draft = rows.circles[0]
for (const [field, changed] of Object.entries({
  status: 'active', host_id: 'bob', space_id: 'another', origin_template_id: 'changed', topical_channel_id: 'south',
})) {
  const original = draft[field]
  draft[field] = changed
  assert.match((await start()).refused, /Check your Chapters/)
  draft[field] = original
}
assert.equal(repairs, before)
assert.equal(rows.circles.length, 1)
assert.notEqual((await start('south')).circleId, a.circleId)
login = 'bob'
assert.notEqual((await start('north', 'bob')).circleId, a.circleId)
login = 'alice'
assert.equal(rows.circles.length, 3)

// Two independently rendered launch controls in one tab must reuse the
// interrupted attempt, even through a pause. Success retires that attempt.
let work, message
const pushes = []
const jsx = (type, props) => ({ type, props })
const { StartChapterButton } = load('components/channels/start-chapter-button.tsx', {
  react: {
    useState: () => [null, value => { message = value }],
    useTransition: () => [false, run => { work = run() }],
  },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'next/navigation': { useRouter: () => ({ refresh() {}, push: url => pushes.push(url) }) },
  '@/app/(main)/channels/actions': actions, '@/lib/programs/refusal': refusal,
  '@/components/ui/button': { buttonClasses: () => '' }, 'lucide-react': {},
})
async function click() {
  const tree = StartChapterButton({ viewerProfileId: 'alice', channelId: 'north' })
  tree.props.children.find(child => child?.type === 'button').props.onClick()
  await work
}
interrupt = 'circle_channels'
await click()
assert.match(message, /Try again to finish this draft/)
assert.equal(rows.circles.length, 4)
const pending = rows.circles.at(-1)
interrupt = null
rows.topical_channels[0].is_active = false
await click()
assert.equal(message, refusal.NOT_TAKING_CHAPTERS)
assert.equal(pushes.length, 0)
rows.topical_channels[0].is_active = true
await click()
assert.deepEqual(pushes, ['/circles/' + pending.slug + '/edit'])
assert.equal(rows.circles.length, 4)
await click()
assert.equal(rows.circles.length, 5)
assert.equal(pushes.length, 2)
assert.notEqual(pushes[0], pushes[1])
console.log('LIVE-5003 passed: draft repairs, concurrency, access, launch retries and deliberate new starts')
