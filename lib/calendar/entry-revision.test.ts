import { describe, expect, it, vi } from 'vitest'
import { createClient } from '@/lib/supabase/server'
import { entryToInput, parseEntryInput, STALE_ENTRY, type EntryRow } from './entries'
import { setEntryExceptionDates, splitCalendarSeriesRow, updateCalendarEntryRow } from './entries-store'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/public', () => ({ createPublicClient: vi.fn() }))

const revision = '2026-10-21T20:00:00.123456+00:00'
const next = '2026-10-21T20:00:00.123457+00:00'

describe('one change per open calendar revision', () => {
  it('limits a simultaneous series update to one client and preserves the original zone', async () => {
    const parsed = parseEntryInput({
      kind: 'pencil', title: 'Sample class', allDay: false, startDate: '2026-10-25', endDate: '2026-10-25',
      startTime: '11:00', endTime: '12:00', blocksTime: false, showPublicly: false,
      timeZone: 'America/Los_Angeles', repeat: 'FREQ=WEEKLY',
    })
    if ('error' in parsed) throw Error(parsed.error)
    const stored = {
      ...parsed.data, id: 'pencil', space_id: 'sample', updated_at: revision,
      published_event_id: null, removed_at: null, option_group: null,
    } satisfies EntryRow & { removed_at: null }
    expect(entryToInput(stored).revision).toBe(revision)
    // Simulate PostgREST evaluating all UPDATE predicates together against the latest row.
    vi.mocked(createClient).mockImplementation(async () => ({
      from: () => ({
        update: (patch: Record<string, unknown>) => {
          const filters: Record<string, unknown> = {}
          const query = {
            eq(key: string, value: string) { filters[key] = value; return query },
            is(key: string, value: null) { filters[key] = value; return query },
            select() {
              const match = Object.entries(filters).every(([key, value]) => stored[key as keyof typeof stored] === value)
              if (match) Object.assign(stored, patch, { updated_at: next })
              return Promise.resolve({ data: match ? [stored] : [], error: null })
            },
          }
          return query
        },
      }),
    }) as never)
    const edit = (space: string, title: string) => updateCalendarEntryRow(space, stored.id, { ...parsed.data, title }, revision)
    expect(await edit('other', 'Wrong Space')).toEqual({ error: STALE_ENTRY })
    const results = await Promise.all([edit('sample', 'First'), edit('sample', 'Second')])
    expect(results).toEqual([{ data: true, revision: next }, { error: STALE_ENTRY }])
    expect(await setEntryExceptionDates('sample', stored.id, ['2026-11-01'], revision)).toEqual({ error: STALE_ENTRY })
    expect(stored.exception_dates).toEqual([])
    expect(stored).toMatchObject({ title: 'First', time_zone: 'America/Los_Angeles', updated_at: next })
  })
})

it('supplies the exact master revision to the split and never retries with an unguarded call', async () => {
  const parsed = parseEntryInput({
    kind: 'pencil', title: 'Sample class', allDay: true, startDate: '2026-10-25', endDate: '2026-10-25',
    blocksTime: false, showPublicly: false, timeZone: 'America/Los_Angeles', repeat: 'FREQ=WEEKLY',
  })
  if ('error' in parsed) throw Error(parsed.error)
  const rpc = vi.fn()
    .mockResolvedValueOnce({ data: null, error: { code: 'FQ409' } })
    .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } })
    .mockResolvedValueOnce({ data: 'replacement', error: null })
  vi.mocked(createClient).mockResolvedValue({ rpc } as never)
  const split = (token: string) => splitCalendarSeriesRow('sample', 'entry', '2026-10-25', parsed.data, token)
  expect(await split('')).toEqual({ error: STALE_ENTRY })
  expect(rpc).not.toHaveBeenCalled()
  expect(await split(revision)).toEqual({ error: STALE_ENTRY })
  expect(rpc).toHaveBeenCalledExactlyOnceWith('split_calendar_series', {
    p_entry_id: 'entry', p_space_id: 'sample', p_day: '2026-10-25', p_expected_revision: revision,
    p_override: expect.objectContaining({ title: 'Sample class' }),
  })
  expect(rpc.mock.calls[0][1].p_override).not.toHaveProperty('recurrence_rule')
  expect(await split(revision)).toHaveProperty('error')
  expect(rpc).toHaveBeenCalledTimes(2)
  expect(await split(next)).toEqual({ data: 'replacement' })
})
