import { describe, expect, it } from 'vitest'
import { calendarSettingsPath, excerpt, newlyMentioned, planAssignCopy, planCommentCopy, planDrawerPath, planMemberCopy, planMentionCopy, planNotesMentionCopy, planOwnerCopy, planShareCopy, recipientsWithoutActor } from './plan-notify-core'

// THE WORDS A SHARED PLAN SENDS (PROG-CAL7, LIVE-545): plain, who and what, no long dash, no
// exclamation; the actor is never a recipient; a comment is cut to a lock-screen line.

describe('the copy', () => {
  it('says who and what for each share moment, and points at the calendar settings', () => {
    expect(planShareCopy('requested', 'The Green Room', 'Autumn retreat')).toEqual({
      title: 'The Green Room wants to work a Plan with you',
      body: '"Autumn retreat". Say yes or no from your calendar settings.',
    })
    expect(planShareCopy('accepted', 'The Green Room', 'Autumn retreat').title).toBe('The Green Room said yes')
    expect(planShareCopy('declined', 'The Green Room', 'Autumn retreat').body).toContain('offer it again later')
    expect(calendarSettingsPath('green-room')).toBe('/spaces/green-room/settings/calendar')
  })

  it('names the comment thread and the hand-over plainly', () => {
    expect(planCommentCopy('Mara', 'Autumn retreat', null, 'Doors at seven?')).toEqual({ title: 'Mara on "Autumn retreat"', body: 'Doors at seven?' })
    expect(planCommentCopy('Mara', 'Autumn retreat', 'Book the hall', 'Paid.').title).toBe('Mara on "Book the hall" in "Autumn retreat"')
    expect(planAssignCopy('Mara', 'Book the hall', 'Autumn retreat')).toEqual({ title: 'Mara handed you a to-do', body: '"Book the hall" on "Autumn retreat".' })
    for (const c of [planShareCopy('requested', 'X', 'Y'), planCommentCopy('A', 'B', 'C', 'D'), planAssignCopy('A', 'B', 'C')]) {
      expect(`${c.title} ${c.body}`).not.toMatch(/[–—!]/)
    }
  })

  it('cuts a comment to one lock-screen line', () => {
    expect(excerpt('  one\n two  ')).toBe('one two')
    const long = excerpt('x'.repeat(200))
    expect(long.length).toBe(120)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('a tag in a comment (LIVE-2524)', () => {
  const SAM = '0b0e5c2a-1111-4a2b-9c3d-000000000001'
  it('names the Plan and the to-do, and reads a tag as a name, never its stored token', () => {
    expect(planMentionCopy('Alex', 'Autumn retreat', 'Book the van', `@[Sam](profile:${SAM}) can you?`)).toEqual({
      title: 'Alex mentioned you on "Book the van" in "Autumn retreat"',
      body: '@Sam can you?',
    })
    expect(planCommentCopy('Alex', 'Autumn retreat', null, `ask @[Sam](profile:${SAM})`).body).toBe('ask @Sam')
  })
})

describe('recipientsWithoutActor', () => {
  it('drops the actor and doubles, keeps order', () => {
    expect(recipientsWithoutActor(['a', 'b', 'a', 'c', ''], 'b')).toEqual(['a', 'c'])
  })
})

// A NOTICE OPENS THE PROJECT ITSELF (SCAN-1416): the team that runs it lands in the drawer on their
// Projects page, a team it is shared with in the same drawer on their calendar.
describe('project notices that open the project', () => {
  it('opens the drawer where that person works the project', () => {
    expect(planDrawerPath('green-room', 'p1', true)).toBe('/spaces/green-room/settings/plans?plan=p1')
    expect(planDrawerPath('the-loft', 'p1', false)).toBe('/spaces/the-loft/settings/calendar?plan=p1')
  })

  it('says plainly that you were added, made the owner, or tagged in the notes', () => {
    expect(planMemberCopy('Mara', 'Autumn retreat')).toEqual({ title: 'Mara added you to a project', body: '"Autumn retreat". Open it to see the to-dos and notes.' })
    expect(planOwnerCopy('Mara', 'Autumn retreat')).toEqual({ title: 'Mara made you the owner of a project', body: '"Autumn retreat" is yours to run now.' })
    expect(planNotesMentionCopy('Mara', 'Autumn retreat', 'Ask Sam about the hall.').title).toBe('Mara mentioned you in the notes on "Autumn retreat"')
  })

  it('tells only the people a save newly tagged', () => {
    expect(newlyMentioned(['a', 'b'], ['b', 'c', 'c'])).toEqual(['c'])
    expect(newlyMentioned([], [])).toEqual([])
  })
})
