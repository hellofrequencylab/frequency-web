// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// LIVE-4666. The builder's Member cap stopped at 50 for every Circle; the server allows an online one 100.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const state = vi.hoisted(() => ({ save: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('@/app/(main)/circles/builder-actions', () => ({ saveCircleDraftAction: state.save, composeSectionAction: vi.fn(), editDraftAction: vi.fn() }))
vi.mock('@/app/(main)/circles/remix-actions', () => ({ publishCircleAction: vi.fn(), generateCircleEventsAction: vi.fn() }))
vi.mock('./circle-callouts', () => ({ CircleCallouts: () => null }))
vi.mock('@/components/funnels/next-step-link', () => ({ FunnelNextStep: () => null }))
import { CircleBuilder } from './circle-builder'

let root: Root
let box: HTMLDivElement
beforeEach(() => { state.save.mockReset(); box = document.createElement('div'); document.body.append(box); root = createRoot(box) })
afterEach(() => { act(() => root.unmount()); box.remove() })
const open = (type: string, memberCap: number) => act(async () => root.render(<CircleBuilder draft={{
  circleId: 'a', slug: 'a', status: 'draft', hostId: 'o', name: 'Circle', about: '', type, memberCap, primaryPillar: null, pillarsInside: {},
  meetup: { text: '' }, gathering: { text: '' }, agreements: [], remixOptions: [],
} as never} />))
const cap = () => box.querySelector<HTMLInputElement>('input[type=number]')!
const enter = (value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(cap(), value)
  cap().dispatchEvent(new Event('input', { bubbles: true }))
  cap().dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
})

it.each([['online', '80', 80], ['online', '400', 100], ['in-person', '80', 50], ['in-person', '1', 2]])('a %s Circle asked for %s saves %i', async (type, typed, saved) => {
  await open(type, 12)
  await enter(typed)
  expect(state.save).toHaveBeenCalledWith('a', { memberCap: saved })
  expect(cap().value).toBe(String(saved))
})

it('switching a big online Circle to in person shows the number the server will keep', async () => {
  await open('online', 90)
  expect(cap().max).toBe('100')
  await act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent === 'In person')!.click())
  expect([cap().max, cap().value]).toEqual(['50', '50'])
  expect(state.save).toHaveBeenCalledWith('a', { type: 'in-person' })
})
