// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fail, ok, type ActionResult } from '@/lib/action-result'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
import { CircleMemberMenu } from './circle-member-menu'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  push.mockClear()
  vi.restoreAllMocks()
})

async function leaveWith(action: () => Promise<ActionResult>) {
  act(() => root.render(<CircleMemberMenu leaveAction={action} />))
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="Circle options"]')!.click())
  await act(async () => host.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click())
}

describe('Leave circle', () => {
  it('stays put and says so when leaving failed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await leaveWith(async () => fail('Could not leave the circle. Try again.'))
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not leave')
    expect(push).not.toHaveBeenCalled()
  })

  it('goes back to Circles once the member has left', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await leaveWith(async () => ok())
    expect(push).toHaveBeenCalledWith('/circles')
  })

  it('does nothing without a yes', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const action = vi.fn(async () => ok())
    await leaveWith(action)
    expect(action).not.toHaveBeenCalled()
  })
})
