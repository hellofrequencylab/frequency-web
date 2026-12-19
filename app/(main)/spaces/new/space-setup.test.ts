import { it, expect, vi, beforeEach } from 'vitest'
import { SETUP_SCOPE, readSetup } from './space-setup'
import { saveSetup, finishSetup } from './setup-actions'

const io = vi.hoisted(() => ({
  profile: vi.fn(), save: vi.fn(), discard: vi.fn(), create: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: io.profile }))
vi.mock('@/lib/studio/draft-store', () => ({ discardStagedDraft: io.discard, saveStagedDraft: io.save }))
vi.mock('@/lib/spaces/provision', () => ({ createSpace: io.create }))
vi.mock('next/navigation', () => ({ redirect: (href: string) => { throw Error('redirect:' + href) } }))
beforeEach(() => {
  vi.clearAllMocks()
  io.profile.mockResolvedValue('alice')
  io.save.mockResolvedValue(true)
  io.discard.mockResolvedValue(true)
})
const options = {
  choices: [{ id: 'business:service' }],
  steps: ['intents', 'model', 'identity', 'look', 'start'],
  heardAboutOptions: ['A friend'],
}
const answers = {
  choiceId: 'business:service', choiceTouched: true, name: 'Tea time', visibility: 'private', step: 'start',
  slug: 'tea-time', slugTouched: true, intents: ['events'], heardAbout: 'A friend', plan: 'business',
  picked: { niche: null, action: null, feel: null, site: null }, theme: 'designer',
}
const form = { type: 'business', slug: 'tea-time', name: 'Tea time' }
it('round trips non-text choices, exact step and private visibility from the staged payload', async () => {
  expect(await saveSetup('alice', JSON.stringify(answers), 5)).toBe(true)
  const [owner, scope, packet] = io.save.mock.calls[0]
  expect([owner, scope, packet.route, packet.step]).toEqual(['alice', SETUP_SCOPE, '/spaces/new', 5])
  expect(readSetup(packet.values.setup, options)).toMatchObject(answers)
})
it('keeps partial optional picker state and restores only the enabled step', () => {
  const raw = JSON.stringify({ ...answers, picking: true, pickerIndex: 3, picked: { niche: 'other', site: 'https://te' } })
  expect(readSetup(raw, { ...options, pickerEnabled: true })).toMatchObject({ picking: true, pickerIndex: 3, picked: { niche: 'other', site: 'https://te' } })
  expect(readSetup(raw, options)?.picking).toBe(false)
})
it('revalidates stale catalog choices and required steps', () => {
  expect(readSetup('{', options)).toBeNull()
  expect(readSetup(JSON.stringify(answers), { ...options, choices: [] })).toBeNull()
  expect(readSetup(JSON.stringify(answers), { ...options, claimedThemes: ['designer'] })).toMatchObject({ step: 'look', theme: null })
  expect(readSetup(JSON.stringify({ ...answers, slug: '' }), options)?.step).toBe('identity')
})
it('never files another account’s mounted form under the current session', async () => {
  expect(await saveSetup('bob', JSON.stringify(answers), 1)).toBe(false)
  expect(await saveSetup('bob', null, 1)).toBe(false)
  expect(await finishSetup('bob', form)).toHaveProperty('error')
  io.profile.mockResolvedValue(null)
  expect(await saveSetup('alice', JSON.stringify(answers), 1)).toBe(false)
  expect(io.create).not.toHaveBeenCalled()
  expect(io.save).not.toHaveBeenCalled()
  expect(io.discard).not.toHaveBeenCalled()
})
it('retains the draft on refusal and drops it only after actual creation', async () => {
  io.create.mockResolvedValueOnce({ error: 'taken' }).mockResolvedValueOnce({ data: { slug: 'tea-time' } })
  expect(await finishSetup('alice', form)).toEqual({ error: 'taken' })
  expect(io.discard).not.toHaveBeenCalled()
  await expect(finishSetup('alice', form)).rejects.toThrow('redirect:/spaces/tea-time/setup')
  expect(io.discard).toHaveBeenCalledWith('alice', SETUP_SCOPE)
})
