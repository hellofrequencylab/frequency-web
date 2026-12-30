// Exercise both entry points and the actual claim action against an in-memory owner row.
import assert from 'node:assert/strict'
import * as react from 'react'
import * as jsx from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadProbeModule as load } from '../lib/probe-module.mjs'

const dir = 'app/(main)/apps/membership-card/'
const owner = { id: 'member', auth_user_id: 'session', display_name: 'Keep this', handle: null }
let record = { ...owner }, session = { id: 'session' }
let enabled = true, readFailed = false, conflict = false, concurrent = {}
const refresh = [], writes = [], cardReads = []
function from(table) {
  assert.equal(table, 'profiles')
  let patch
  const filters = []
  return {
    select() { return this },
    update(value) { patch = value; writes.push({ value, filters }); return this },
    eq(key, value) { filters.push(['eq', key, value]); return this },
    is(key, value) { filters.push(['is', key, value]); return this },
    async maybeSingle() {
      if (!patch && readFailed) return { error: { code: 'timeout' } }
      if (patch) Object.assign(record, concurrent)
      if (!filters.every(([, key, value]) => record[key] === value)) return { data: null }
      if (patch && conflict) return { error: { code: '23505' } }
      if (patch) Object.assign(record, patch)
      return { data: { ...record } }
    },
  }
}
const server = { createClient: async () => ({ from, auth: { getUser: async () => ({ data: { user: session } }) } }) }
const action = load(dir + 'claim-action.ts', {
  'next/cache': { revalidatePath: path => refresh.push(path) },
  '@/lib/supabase/server': server,
  '@/lib/profile-input': load('lib/profile-input.ts'),
})
const form = load(dir + 'handle-form.tsx', {
  'react/jsx-runtime': jsx, react, './claim-action': action,
  '@/components/ui/button': { Button: ({ children }) => children },
  '@/components/ui/field': { Field: ({ children }) => children, Input: 'input' },
})
const shared = {
  'react/jsx-runtime': jsx, 'next/link': { __esModule: true, default: 'a' },
  '@/components/templates': { FocusTemplate: ({ children }) => children },
  '@/lib/supabase/server': server, '@/lib/auth': { requireProfileId: async () => owner.id },
  '@/lib/member-cards/store': {
    memberCardsEnabled: () => enabled,
    listMyCards: async id => { cardReads.push(id); return [{ id: 'lost-card' }] },
  },
  '@/lib/qr/member-codes': { ensureMemberCodes: () => assert.fail('cannot provision without a handle') },
  '@/lib/qr/links': {}, '@/lib/qr/render-styled': {}, '@/lib/qr/style': {},
}
const recovery = load(dir + 'recovery.tsx', {
  ...shared, './handle-form': form,
  '@/components/member-cards/my-cards-list': { MyCardsList: ({ cards }) => cards[0].id },
})
const pages = {
  '/apps/membership-card': load(dir + 'page.tsx', {
    ...shared, './recovery': recovery, '@/components/settings/profile-qr-card': {}, '@/components/member-cards/my-card-section': {},
  }).default,
  '/codes': load('app/(main)/codes/page.tsx', {
    ...shared, '../apps/membership-card/recovery': recovery,
    'lucide-react': {}, '@/lib/elements/qr-studio': {}, '@/lib/supabase/admin': {}, '@/lib/qr/marketing': {},
    '@/lib/vcard': {}, '@/lib/wallet/google': {}, '@/lib/spaces/store': {}, './member-codes': {},
    './marketing-codes': {}, './vcard-editor': {}, './actions': {},
    '../entry-points/entry-points-data': {}, '../entry-points/entry-points-client': {},
  }).default,
}
for (const [path, page] of Object.entries(pages)) {
  enabled = true
  readFailed = false
  for (const handle of [null, '', '   ']) {
    record = { ...owner, handle }
    const html = renderToStaticMarkup(await page())
    assert.match(html, /name="handle"/)
    assert.match(html, /lost-card/)
    assert.deepEqual(cardReads.splice(0), [owner.id])
  }
  enabled = false
  readFailed = true
  const retry = renderToStaticMarkup(await page())
  assert.ok(retry.includes('href="' + path + '"'))
  assert.doesNotMatch(retry, /name="handle"|lost-card/)
  assert.equal(cardReads.length, 0)
}

function claim(value = ' New_Name ', id = owner.id) {
  const data = new FormData()
  data.set('handle', value)
  return action.claimCardHandle(id, '', data)
}
assert.match(await claim(), /refresh/i)
readFailed = false
assert.match(await claim('!'), /3 to 30/)
session = null
assert.match(await claim(), /sign in/i)
session = { id: 'session' }
assert.match(await claim('valid', 'another'), /changed/i)
record.handle = 'existing'
assert.match(await claim(), /changed/i)
assert.equal(writes.length, 0)
record.handle = null
conflict = true
assert.match(await claim(), /taken/i)
assert.equal(record.handle, null)
conflict = false
for (const edit of [{ handle: 'claimed' }, { id: 'other' }, { auth_user_id: 'switched' }]) {
  record = { ...owner }
  concurrent = edit
  assert.match(await claim(), /changed/i)
  assert.deepEqual(record, { ...owner, ...edit })
}
assert.equal(refresh.length, 0)
concurrent = {}
for (const handle of [null, '', '   ']) {
  record = { ...owner, handle }
  assert.equal(await claim(), '')
  assert.deepEqual(record, { ...owner, handle: 'new_name' })
  assert.deepEqual(writes.at(-1), {
    value: { handle: 'new_name' },
    filters: [['eq', 'auth_user_id', owner.auth_user_id], ['eq', 'id', owner.id], [handle === null ? 'is' : 'eq', 'handle', handle]],
  })
  assert.deepEqual(refresh.splice(0).sort(), [...Object.keys(pages), '/settings/profile'].sort())
}
