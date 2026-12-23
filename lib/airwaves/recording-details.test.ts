import { describe, expect, it } from 'vitest'
import { detailsForm, readRecordingDetails, type RecordingDetailsForm } from './recording-details'

const form = (over: Partial<RecordingDetailsForm> = {}): RecordingDetailsForm => ({ title: 'Drift', description: '', transcript: '', chapters: '', ...over })
const hour = { chapters: null, durationSeconds: 4000 }

describe('readRecordingDetails', () => {
  it('reads chapters one per line and clears what was emptied', () => {
    expect(readRecordingDetails(form({ title: '  Drift ', chapters: '0:00 Opening\n\n 12:30  The second song \n1:02:03 Close' }), hour)).toEqual({ value: {
      title: 'Drift', description: null, transcript: null,
      chapters: [{ startMs: 0, title: 'Opening' }, { startMs: 750_000, title: 'The second song' }, { startMs: 3_723_000, title: 'Close' }],
    } })
    expect(readRecordingDetails(form(), hour)).toMatchObject({ value: { chapters: null } })
  })
  it('keeps what the text cannot show when a chapter is only renamed', () => {
    const chapters = [{ startMs: 1500, title: 'Old', img: 'https://x.test/a.png' }]
    const shown = detailsForm({ title: 'Drift', description: null, transcript: null, chapters })
    expect(shown.chapters).toBe('0:01 Old')
    expect(readRecordingDetails({ ...shown, chapters: '0:01 New' }, { chapters, durationSeconds: null })).toMatchObject({ value: { chapters: [{ startMs: 1500, title: 'New', img: 'https://x.test/a.png' }] } })
  })
  it.each([
    ['no time here', 'Line 1 needs a time'], ['0:75 Late', 'Line 1 needs a time'], ['0:10', 'Line 1 needs a time'],
    ['0:10 A\n0:05 B', 'Line 2 has to start later'], ['0:10 A\n2:00:00 B', 'Line 2 starts after the recording ends'],
  ])('names the line that is wrong: %s', (chapters, message) => {
    const read = readRecordingDetails(form({ chapters }), hour)
    expect('errors' in read && read.errors.chapters).toContain(message)
  })
  it('reports every wrong field at once', () => {
    const read = readRecordingDetails(form({ title: ' ', description: 'x'.repeat(5001), chapters: 'nope' }), hour)
    expect('errors' in read && Object.keys(read.errors).sort()).toEqual(['chapters', 'description', 'title'])
  })
})
