// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { CONNECTION_LOST } from '@/components/studio/spark/lost-connection'
import { PlanOwnerField } from './plan-owner-field'
import { setProjectOwner } from './project-deal-actions'

vi.mock('./project-deal-actions', () => ({ setProjectOwner: vi.fn() }))

it('restores a lost or refused assignment, then hands off the project once on retry', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const people = [
    { value: 'a', label: 'Ana' },
    { value: 'b', label: 'Ben' },
  ]
  const saved = vi.fn()
  const write = vi.mocked(setProjectOwner)
  write
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ error: 'No longer on the team.' })
    .mockResolvedValueOnce({ data: undefined })
  try {
    await act(async () =>
      root.render(
        <PlanOwnerField slug="studio" planId="p" ownerProfileId={null} people={people} onSaved={saved} />,
      ),
    )
    const select = host.querySelector('select')!
    const choose = (id: string) =>
      act(async () => {
        select.value = id
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
    await choose('a')
    expect(select.value).toBe('')
    expect(host.querySelector('[role=alert]')?.textContent).toBe(CONNECTION_LOST)
    await choose('a')
    expect(select.value).toBe('')
    expect(host.querySelector('[role=alert]')?.textContent).toBe('No longer on the team.')
    expect(saved).not.toHaveBeenCalled()
    await choose('b')
    expect(write).toHaveBeenLastCalledWith('studio', 'p', 'b')
    expect(select.value).toBe('b')
    expect(select.querySelector('option[value=""]')).toBeNull()
    expect(host.querySelector('[role=alert]')).toBeNull()
    expect(saved).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
