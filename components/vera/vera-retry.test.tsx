// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { VeraChat, COMPANION_OPENING } from './vera-chat'
import { VeraLightbox } from '@/components/onboarding/vera-lightbox'
import { streamConciergeTurn } from './vera-stream'

const f = vi.hoisted(() => ({ fallback: vi.fn(), confirm: vi.fn() }))
vi.mock('@/app/onboarding/vera-actions', () => ({ conciergeTurn: f.fallback, confirmProposal: f.confirm }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }))
vi.mock('@/components/support/support-launcher', () => ({ openSupport: vi.fn() }))
vi.mock('@/components/upsell/upsell-tease', () => ({ UpsellTease: () => null }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => {}
let root: ReturnType<typeof createRoot> | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const partial = JSON.stringify({ t: 'delta', text: 'Saved. [See details](/events/partial)', round: 0 }) + '\n'
const reply = (body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body)))
const button = (label: string) => Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === label)

it.each(['companion', 'welcome'])('keeps partial answers out of %s and protects unsent work', async surface => {
  reply(partial)
  const el = document.body.appendChild(document.createElement('div'))
  root = createRoot(el)
  await act(async () => root!.render(surface === 'companion' ? <VeraChat opening={COMPANION_OPENING} /> :
    <VeraLightbox slides={[]} opening={{message: 'Welcome', suggestions: [], stage: 'orient'}} startInChat />))
  const input = document.querySelector('input')!
  function type(value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const enter = async (isComposing: boolean) => {
    await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', isComposing })) })
  }
  type('x'.repeat(4001))
  await enter(false)
  expect(fetch).not.toHaveBeenCalled()
  expect(input.value).toHaveLength(4001)
  expect(document.body.textContent).toContain('Shorten your message by 1 character')
  type('Find events')
  await enter(true)
  expect(fetch).not.toHaveBeenCalled()
  await enter(false)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(f.fallback).not.toHaveBeenCalled()
  expect(document.querySelector('[role="log"]')?.textContent).not.toContain('Saved.')
  expect(document.querySelector('[href="/events/partial"]')).toBeNull()
  expect(button('Edit and retry')).toBeTruthy()
  type('Different question')
  expect(button('Edit and retry')?.disabled).toBe(true)
  type('')
  act(() => button('Edit and retry')!.click())
  expect(document.activeElement).toBe(input)
  expect(input.value).toBe('Find events')
  expect(fetch).toHaveBeenCalledTimes(1)

  // Resolve a refused approval only after a new question has already returned.
  const answer = { t: 'final', message: 'Remember this?', stage: 'chat', suggestions: [], done: false }
  reply(JSON.stringify({ ...answer, proposals: [{ tool: 'remember_fact', args: { fact: 'Weekdays' } }] }))
  type('Remember weekdays')
  await enter(false)
  let refuse!: () => void
  f.confirm.mockImplementationOnce(() => new Promise(resolve => {
    refuse = () => resolve({ ok: false, error: 'Memory is off.' })
  }))
  act(() => button('Allow')!.click())
  reply(JSON.stringify({ ...answer, message: 'Here is your guide.', proposals: [] }))
  type('Find help')
  await enter(false)
  await act(async () => refuse())
  expect(document.body.textContent).toContain('Memory is off.')
  expect(button('Allow')).toBeUndefined()
})

it.each([
  '{"t":"final","message":"Missing fields"}',
  '{"t":"final","message":"Bad action","stage":"chat","done":false,"proposals":[null],"suggestions":[]}',
  '{"t":"final","message":"Bad chip","stage":"chat","done":false,"proposals":[],"suggestions":[{}]}',
])('declines a damaged final event without replaying the turn %s', async line => {
  reply(line)
  const r = await streamConciergeTurn('chat', 'Help', [], { onDelta: vi.fn() })
  expect(r).toMatchObject({ recovery: 'error', proposals: [], suggestions: [], done: false })
  expect(f.fallback).not.toHaveBeenCalled()
})


it.each(['', '{"t":"final"', '{"t":"error"}'])('offers manual recovery after an open stream ends with %j', async body => {
  reply(body)
  const r = await streamConciergeTurn('chat', 'Help', [], { onDelta: vi.fn(), incomplete: 'recover' })
  expect(r).toMatchObject({ recovery: 'error', proposals: [], suggestions: [], done: false })
  expect(f.fallback).not.toHaveBeenCalled()
})
