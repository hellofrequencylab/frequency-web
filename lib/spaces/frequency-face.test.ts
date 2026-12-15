import { describe, expect, it } from 'vitest'
import { HOUSE_SPACE_SLUG } from '@/lib/courses/tracks'
import { CREATOR_CALL_BOOKING_SLUG } from '@/lib/events/creator-call'
import { FREQUENCY_FACE_SLUG, frequencyWorkRedirect, isFrequencyFace } from './frequency-face'

describe('the Frequency face (hq) and the back office (root)', () => {
  it('names the same Space the house programs and walkthrough bookings use', () => {
    expect(FREQUENCY_FACE_SLUG).toBe(HOUSE_SPACE_SLUG)
    expect(FREQUENCY_FACE_SLUG).toBe(CREATOR_CALL_BOOKING_SLUG)
    expect(isFrequencyFace('HQ')).toBe(true)
    expect(isFrequencyFace('frequency')).toBe(false)
  })

  it('sends the face Projects and To-dos to the back office, keeping the path and the query', () => {
    expect(frequencyWorkRedirect('/spaces/hq/settings/plans', '?plan=p1', 'frequency')).toBe('/spaces/frequency/settings/plans?plan=p1')
    expect(frequencyWorkRedirect('/spaces/hq/settings/plans/abc', '', 'frequency')).toBe('/spaces/frequency/settings/plans/abc')
    expect(frequencyWorkRedirect('/spaces/hq/settings/todos', '', 'frequency')).toBe('/spaces/frequency/settings/todos')
  })

  it('sends the face Today to the admin Today', () => {
    expect(frequencyWorkRedirect('/spaces/hq/settings/today', '?who=everyone', null)).toBe('/admin/today?who=everyone')
  })

  it('leaves the face own pages, its calendar and every other Space alone', () => {
    expect(frequencyWorkRedirect('/spaces/hq/settings/calendar', '', 'frequency')).toBeNull()
    expect(frequencyWorkRedirect('/spaces/hq/settings/offerings', '', 'frequency')).toBeNull()
    expect(frequencyWorkRedirect('/spaces/hq/manage', '', 'frequency')).toBeNull()
    expect(frequencyWorkRedirect('/spaces/royal-temple/settings/plans', '', 'frequency')).toBeNull()
    expect(frequencyWorkRedirect('/spaces/hq/settings/plans', '', null)).toBeNull()
  })
})
