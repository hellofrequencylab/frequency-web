// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const answer = vi.hoisted(() => vi.fn())
vi.mock('@/app/(main)/events/answer-actions', () => ({ answerEvent: answer }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))

import { GoButton } from './go-button'

let root: Root
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; answer.mockReset() })

async function press() {
  const box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  act(() => root.render(<GoButton eventId="e" slug="s" going={false} />))
  const b = box.querySelector('button')!
  expect(b.textContent).toBe('Go')
  await act(async () => b.click())
  return b.textContent
}

it.each([['going', 'Going'], ['waitlist', 'On waitlist'], ['asked', 'Asked to join']])('a yes recorded as %s reads "%s"', async (said, label) => {
  answer.mockResolvedValue({ data: said })
  expect(await press()).toBe(label)
})
it('a refusal puts Go back', async () => {
  answer.mockResolvedValue({ error: 'This event is over.' })
  expect(await press()).toBe('Go')
})
