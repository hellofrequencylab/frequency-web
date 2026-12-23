// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'

const handOutReward = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/loyalty/actions', () => ({ handOutReward }))

import { HandoutRoster } from './handout-roster'

it('warns, rather than confirms, when a code was already handed out (LIVE-4737)', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  handOutReward.mockResolvedValue({ data: 'already' })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () => root.render(<HandoutRoster spaceId="s1" rewards={[]} />))
  const input = host.querySelector<HTMLInputElement>('#loyalty-code')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '83tato')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  const status = host.querySelector('[role="status"]')
  expect(handOutReward).toHaveBeenCalledWith('s1', '83TATO')
  expect(status?.textContent).toContain('already handed out')
  expect(status?.className).toContain('text-danger')
  await act(async () => root.unmount())
})
