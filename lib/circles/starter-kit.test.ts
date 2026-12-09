import { describe, expect, it } from 'vitest'
import { splitFirstMeetup, starterKit, START_STEPS } from './starter-kit'

describe('starter kit (LIVE-3284)', () => {
  it('splits the first meetup into its three beats', () => {
    expect(splitFirstMeetup('Open (5 min): names. Main (60 to 90 min): the trail. Close (10 min): food, and pick the next trail.')).toEqual([
      { label: 'Open · 5 min', body: 'Names.' },
      { label: 'Main · 60 to 90 min', body: 'The trail.' },
      { label: 'Close · 10 min', body: 'Food, and pick the next trail.' },
    ])
  })
  it('keeps a hand-edited plan with no markers as one beat', () => {
    expect(splitFirstMeetup('Just show up and play.')).toEqual([{ label: '', body: 'Just show up and play.' }])
    expect(splitFirstMeetup('  ')).toEqual([])
  })
  it('reads the kit from launch callouts by title and ignores the rest', () => {
    const kit = starterKit([
      { anchor: 'launch', title: 'What you need', body: 'A table.' },
      { anchor: 'launch', title: 'The invite', body: 'Hey!' },
      { anchor: 'size', title: 'What you need', body: 'not this one' },
    ])
    expect(kit).toEqual({ need: 'A table.', firstMeetup: [], invite: 'Hey!' })
  })
  it('names four steps and never the insider words', () => {
    expect(START_STEPS).toHaveLength(4)
    expect(JSON.stringify(START_STEPS)).not.toMatch(/Remix|blueprint|Thread|Pillar/)
  })
})
