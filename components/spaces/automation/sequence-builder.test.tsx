// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('next/link', () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }))
const actions = vi.hoisted(() => ({
  addSequenceStep: vi.fn(async () => ({ data: { id: 'n' } })),
  updateSequenceStep: vi.fn(async () => ({ data: undefined })),
  sendSequenceStepTest: vi.fn(async () => ({ data: { to: 'me@example.test', emailOff: false } })),
  setSpaceSequenceEnabled: vi.fn(async () => ({ data: undefined })),
  updateSpaceSequenceSettings: vi.fn(async () => ({ data: undefined })),
}))
vi.mock('@/lib/spaces/automation-actions', () => actions)
import { SequenceBuilder } from './sequence-builder'
import { buildSequenceFlow } from '@/lib/spaces/sequence-flow'
import type { SpaceDripSequence } from '@/lib/spaces/automation-types'

// EMAIL-166: one sequence reads top to bottom, and an email opens in place to change its words and wait.
const seq: SpaceDripSequence = {
  id: 'q', name: 'New member welcome', audience: {}, enabled: true, createdAt: null, mode: 'marketing', fromName: null, dailyCap: null,
  steps: [
    { id: 'a', order: 1, delayHours: 0, subject: 'Welcome, here is your first step', body: 'Hi', enabled: true, replyInThread: false },
    { id: 'b', order: 2, delayHours: 48, subject: 'Pick your first event', body: 'Hi again', enabled: true, replyInThread: false },
  ],
}
const flow = buildSequenceFlow(seq, [{ id: 'r', name: 'r', triggerEvent: 'member.joined', actionType: 'email_audience', config: { audience: {}, subject: '', body: '' }, enabled: true, createdAt: null, sequenceId: 'q' }])

let root: Root, container: HTMLDivElement
beforeEach(async () => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  await act(async () => root.render(<SequenceBuilder spaceId="s" slug="s" sequence={seq} flow={flow} />))
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.clearAllMocks() })
const button = (t: string) => [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === t) as HTMLButtonElement

describe('SequenceBuilder (EMAIL-166)', () => {
  it('reads as the trigger, each wait and email, then the stop rules', () => {
    const text = container.textContent ?? ''
    expect(text).toContain('When someone joins a membership')
    expect(text).toContain('Sends right away')
    expect(text).toContain('Wait 2 days')
    expect(text).toContain('Email 2 · Pick your first event')
    expect(text).toContain('Stops when they reply, book')
    expect(text.indexOf('When someone joins')).toBeLessThan(text.indexOf('Stops when'))
  })
  it('opens an email in place and saves its words and wait', async () => {
    await act(async () => button('Edit').click())
    const days = container.querySelector('input[type="number"]') as HTMLInputElement
    expect(days.value).toBe('0')
    await act(async () => button('Save').click())
    expect(actions.updateSequenceStep).toHaveBeenCalledWith('s', 's', 'a', expect.objectContaining({ subject: 'Welcome, here is your first step', delayHours: 0 }))
  })
})
