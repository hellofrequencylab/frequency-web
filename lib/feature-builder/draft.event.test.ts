import { describe, expect, it } from 'vitest'
import { cleanDraft, missingField, nextSeriesStart, parseDraft } from './draft'

describe('the event and series builders (LIVE-3003)', () => {
  it('keeps a real date, a 24-hour time and a weekday code, and empties anything else', () => {
    const ok = cleanDraft('event', { title: ' Full moon sound bath ', date: '2027-01-14', time: '19:30', place: 'Online', line: 'Bring a mat.' })
    expect(ok).toEqual({ title: 'Full moon sound bath', date: '2027-01-14', time: '19:30', place: 'Online', line: 'Bring a mat.', cover: '' })
    expect(cleanDraft('event', { date: '2027-02-30', time: '7pm' })).toMatchObject({ date: '', time: '' })
    expect(cleanDraft('event', { date: '14/01/2027', time: '24:00' })).toMatchObject({ date: '', time: '' })
    expect(cleanDraft('series', { day: 'we' }).day).toBe('WE')
    expect(cleanDraft('series', { day: 'Wednesday' }).day).toBe('')
    // LIVE-3483: Where takes Online or a real place, never "1".
    expect(cleanDraft('event', { place: '1' }).place).toBe('')
    expect(cleanDraft('event', { place: 'online' }).place).toBe('online')
    expect(cleanDraft('series', { place: 'Moonlight Beach' }).place).toBe('Moonlight Beach')
    // LIVE-3482: a cover is one of the builder covers or nothing; a path or a stranger's id never survives.
    expect(cleanDraft('event', { cover: 'the-table' }).cover).toBe('the-table')
    expect(cleanDraft('series', { cover: '../../etc/passwd' }).cover).toBe('')
  })

  it('needs a title, a when and a place; the line is optional', () => {
    expect(missingField('event', cleanDraft('event', { title: 'Sound bath', date: '2027-01-14', time: '19:30' }))).toBe('place')
    expect(missingField('event', cleanDraft('event', { title: 'Sound bath', date: 'soon', time: '19:30', place: 'Leucadia' }))).toBe('date')
    expect(parseDraft('event', JSON.stringify({ title: 'Sound bath', date: '2027-01-14', time: '19:30', place: 'Leucadia' }))).toMatchObject({ line: '' })
    expect(missingField('series', cleanDraft('series', { title: 'Tuesday run', day: 'TU', time: '06:30' }))).toBe('place')
    expect(parseDraft('series', JSON.stringify({ title: 'Tuesday run', day: 'XX', time: '06:30', place: 'Moonlight Beach' }))).toBeNull()
    expect(cleanDraft('event', { title: 'x'.repeat(200) }).title.length).toBe(120)
  })

  it('starts a series on the next matching weekday, in Pacific time', () => {
    // Wednesday 2 December 2026, 10:00 in Los Angeles (18:00 UTC).
    const now = new Date('2026-12-02T18:00:00Z')
    expect(nextSeriesStart('WE', '18:00', now)).toBe('2026-12-02T18:00')
    expect(nextSeriesStart('WE', '09:00', now)).toBe('2026-12-09T09:00')
    expect(nextSeriesStart('WE', '10:00', now)).toBe('2026-12-09T10:00')
    expect(nextSeriesStart('TH', '07:00', now)).toBe('2026-12-03T07:00')
    expect(nextSeriesStart('TU', '07:00', now)).toBe('2026-12-08T07:00')
    expect(nextSeriesStart('SU', '07:00', now)).toBe('2026-12-06T07:00')
    // Late Tuesday night in Los Angeles is already Wednesday in UTC: the Pacific day decides.
    expect(nextSeriesStart('WE', '06:00', new Date('2026-12-02T07:00:00Z'))).toBe('2026-12-02T06:00')
    expect(nextSeriesStart('XX', '07:00', now)).toBeNull()
    expect(nextSeriesStart('MO', '7am', now)).toBeNull()
  })
})
