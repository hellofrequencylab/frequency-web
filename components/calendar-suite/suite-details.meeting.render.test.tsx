// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { SuiteItem } from '@/lib/calendar/planner/adapters'
import type { SuiteContext } from './suite-types'
import type { DetailsActions } from './suite-details-actions'
vi.mock('@/app/(main)/spaces/[slug]/settings/calendar/meeting-actions', () => ({ proposeMeetingTodos: vi.fn(), acceptMeetingTodos: vi.fn() }))
import { SuiteDetails } from './suite-details'
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const make = (kind: string, over: Partial<SuiteItem> = {}) => ({
  id: 'e:2026-10-21', title: 'Weekly', kind: 'private', date: '2026-10-21', end: null, startMin: 600, durMin: 60, plan: null, whenLabel: '', location: null,
  notes: 'Dana: book the room', eventHref: null, note: '', hostLabel: null, entryId: 'e', occurrenceDate: null,
  entryInput: { kind, title: 'Weekly', notes: 'Dana: book the room', allDay: false, startDate: '2026-10-21', endDate: '2026-10-21', startTime: '10:00', endTime: '11:00', timeZone: 'UTC', blocksTime: false, showPublicly: false, candidateDates: [], repeat: '', exceptionDates: [] },
  ...over,
}) as unknown as SuiteItem
let host: HTMLElement
afterEach(() => host.remove())
async function shows(item: SuiteItem, canEdit = true) {
  host = document.createElement('div'); document.body.append(host)
  const ctx = { ownSpaceId: 's', ownName: 'Lake', today: '2026-10-21', canEdit, spaceNames: {}, clashes: new Set(), teamById: new Map(), planById: new Map(), itemById: new Map([[item.id, item]]), taskById: new Map() } as SuiteContext
  const actions = { loadRecord: async () => ({ activity: [], comments: [] }) } as unknown as DetailsActions
  await act(async () => createRoot(host).render(<SuiteDetails sel={{ kind: 'item', id: item.id }} data={{ items: [item], tasks: [], plans: [], hidden: {} }} ctx={ctx} actions={actions} onSelect={() => {}} onClose={() => {}} say={() => {}} slug="lake" />))
  const there = !!host.querySelector('[data-meeting-todos]')
  host.remove()
  return there
}

it('offers notes to to-dos on a meeting this team can edit, and nowhere else', async () => {
  expect(await shows(make('meeting'))).toBe(true)
  expect(await shows(make('meeting'), false)).toBe(false)
  expect(await shows(make('meeting', { hostLabel: 'Another Space' }))).toBe(false)
  expect(await shows(make('private'))).toBe(false)
})
