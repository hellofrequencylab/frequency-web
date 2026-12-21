// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FlowWebApp } from './app'

const f = vi.hoisted(() => ({ preview: vi.fn(), schedule: vi.fn() }))
vi.mock('@/lib/flowweb/app-actions', () => ({ manageOwnerFlow: f.preview }))
vi.mock('@/lib/flowweb/schedule-actions', () => ({ manageOwnerSchedule: f.schedule }))
const rule = { id: 'today' as const, enabled: true, revision: 'one', zone: 'UTC', due: '2027-01-01T09:00:00Z',
  report: { at: '2026-12-31T09:00:00Z', title: 'Today', lines: ['Last owner report'] }, issue: null }
const state = { zone: rule.zone, routines: [rule] }
let root: Root
let host: HTMLDivElement
function mount(initial: typeof state | null) {
  act(() => root.render(<FlowWebApp spaceId="studio" schedules={{ actor: 'owner', initial }} />))
}
async function click(label: string) {
  const target = [...host.querySelectorAll('button')].find(b => b.textContent === label)
  expect(target).toBeDefined()
  await act(async () => target!.click())
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.resetAllMocks()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  f.preview.mockResolvedValue({ ok: true, preview: { id: 'today', title: 'Today', lines: ['Fresh preview'] } })
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() })
it('keeps a one-time preview available without scheduling storage or automatic activation', async () => {
  mount(null)
  await click('Preview flow')
  expect(host.textContent).toContain('Fresh preview')
  expect(host.textContent).not.toContain('Schedule this flow')
  expect(f.schedule).not.toHaveBeenCalled()
  f.schedule.mockResolvedValueOnce({ ok: true, state: { zone: 'UTC', routines: [] } })
  await click('Check schedules')
  expect(host.textContent).not.toContain('Schedule this flow')
  await click('Preview flow')
  expect(host.textContent).toContain('Weekdays at 9 am')
  f.schedule.mockResolvedValueOnce({ ok: true, state })
  await click('Schedule this flow')
  expect(f.schedule).toHaveBeenLastCalledWith('studio', 'owner', { command: 'enable', id: 'today', revision: null, zone: 'UTC' })
  expect(host.textContent).toContain('Last owner report')
  expect(host.textContent).not.toContain('Fresh preview')
})
it('requires a new preview before resuming and clears private results on access loss', async () => {
  mount(state)
  f.schedule.mockResolvedValueOnce({ ok: true, state: { ...state, routines: [{ ...rule, enabled: false, revision: 'two' }] } })
  await click('Pause')
  expect(f.schedule).toHaveBeenCalledWith('studio', 'owner', { command: 'pause', id: 'today', revision: 'one' })
  expect(host.textContent).not.toContain('Resume schedule')
  await click('Preview to resume')
  expect(f.preview).toHaveBeenCalledWith('studio', { command: 'preview', id: 'today' })
  f.schedule.mockResolvedValueOnce({ ok: false, error: 'Access changed' })
  await click('Resume schedule')
  expect(f.schedule).toHaveBeenLastCalledWith('studio', 'owner', { command: 'enable', id: 'today', revision: 'two', zone: 'UTC' })
  expect(host.textContent).toContain('Access changed')
  expect(host.textContent).not.toContain('Last owner report')
  expect(host.textContent).not.toContain('Fresh preview')
})
