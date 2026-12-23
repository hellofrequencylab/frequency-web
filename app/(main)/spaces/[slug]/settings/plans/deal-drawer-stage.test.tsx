// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ProjectDeal } from '@/lib/crm/project-deals'

type Result = { data?: undefined; error?: string }
const calls = vi.hoisted(() => ({ move: vi.fn(), update: vi.fn() }))
vi.mock('../../crm/stage-actions', () => ({ moveSpaceDeal: calls.move }))
vi.mock('../../crm/deal-actions', () => ({ updateSpaceDeal: calls.update, deleteSpaceDeal: vi.fn(), toggleSpaceDealTask: vi.fn() }))
import { DealDrawer } from './deal-drawer'

const deal: ProjectDeal = { id: 'd1', title: 'Retreat', contactName: null, value: 10, currency: 'USD', status: 'open', stageId: 'lead',
  ownerId: null, ownerName: null, expectedCloseDate: null, closedAt: null, updatedAt: 'v1', todos: [], href: '/d1' }
const stages = [{ id: 'lead', name: 'Lead' }, { id: 'talk', name: 'Talking' }, { id: 'won', name: 'Won' }]
let host: HTMLDivElement
let root: Root
const show = (row = deal) => act(async () => root.render(<DealDrawer slug="s" deal={row} stages={stages} team={[]} onClose={() => {}} onSaved={() => {}} />))
const pick = (id: string) => act(async () => {
  const field = document.querySelector('#deal-stage') as HTMLSelectElement
  field.value = id
  field.dispatchEvent(new Event('change', { bubbles: true }))
})
const save = () => act(async () => { document.querySelector('[data-deal-drawer]')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  calls.move.mockReset().mockResolvedValue({ data: undefined } as Result)
  calls.update.mockReset().mockResolvedValue({ data: undefined } as Result)
})
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = '' })

it('moves from the stage it showed, and saves nothing when a teammate moved the deal first', async () => {
  calls.move.mockResolvedValue({ error: 'Someone moved this deal. Refresh.' })
  await show()
  await pick('talk')
  await save()
  expect(calls.move).toHaveBeenCalledWith('s', 'd1', 'talk', 'lead')
  expect(calls.update).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('Someone moved this deal')
})
it('retries only the part that failed after its own move', async () => {
  calls.update.mockResolvedValueOnce({ error: 'Could not save.' })
  await show()
  await pick('talk')
  await save()
  await save()
  expect(calls.move).toHaveBeenCalledTimes(1)
  expect(calls.update).toHaveBeenCalledTimes(2)
  expect(calls.update.mock.calls[1][2].expectedUpdatedAt).toBeUndefined()
  await pick('won')
  await save()
  expect(calls.move).toHaveBeenLastCalledWith('s', 'd1', 'won', 'talk')
})
it('never undoes a teammate’s move that arrives while the drawer is open', async () => {
  await show()
  await show({ ...deal, stageId: 'won', updatedAt: 'v2' })
  await save()
  expect(calls.move).not.toHaveBeenCalled()
  expect(calls.update.mock.calls[0][2].expectedUpdatedAt).toBe('v2')
})
it('names the limit when a value has a slipped key in it (LIVE-4843)', async () => {
  await show({ ...deal, value: 10_000_000_000 })
  await save()
  expect(calls.update).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('The most a deal can be worth')
})
