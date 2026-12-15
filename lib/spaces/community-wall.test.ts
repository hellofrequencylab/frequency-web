import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WALL_SETTINGS,
  arrivalsSentence,
  standingCanPost,
  standingCanRead,
  wallSettingsFromRow,
  type WallSettings,
} from './community-wall'
import { wallPostNote } from './community-wall-core'

const open: WallSettings = DEFAULT_WALL_SETTINGS
const membersOnly: WallSettings = { ...DEFAULT_WALL_SETTINGS, readAccess: 'members' }
const teamPosts: WallSettings = { ...DEFAULT_WALL_SETTINGS, postAccess: 'team' }
const followersIn: WallSettings = { ...DEFAULT_WALL_SETTINGS, followersInteract: true }
const followersOut: WallSettings = { ...DEFAULT_WALL_SETTINGS, followersInteract: false }

describe('wallSettingsFromRow', () => {
  it('no row is the owner-untouched defaults', () => {
    expect(wallSettingsFromRow(null)).toEqual(DEFAULT_WALL_SETTINGS)
    expect(DEFAULT_WALL_SETTINGS).toEqual({ readAccess: 'anyone', postAccess: 'members', followersInteract: true })
  })
  it('reads the three choices and falls back on anything unknown', () => {
    expect(wallSettingsFromRow({ read_access: 'members', post_access: 'team', followers_interact: true })).toEqual({
      readAccess: 'members',
      postAccess: 'team',
      followersInteract: true,
    })
    expect(wallSettingsFromRow({ read_access: 'weird', post_access: null, followers_interact: null })).toEqual(
      DEFAULT_WALL_SETTINGS,
    )
  })
})

describe('standingCanRead', () => {
  it('anyone reads an open wall on a public Space, signed in or not', () => {
    for (const s of ['signed-out', 'visitor', 'follower'] as const) expect(standingCanRead(s, open, false)).toBe(true)
  })
  it('a members-only wall is closed to everyone outside', () => {
    for (const s of ['signed-out', 'visitor', 'follower'] as const) expect(standingCanRead(s, membersOnly, false)).toBe(false)
    for (const s of ['owner', 'team', 'member'] as const) expect(standingCanRead(s, membersOnly, false)).toBe(true)
  })
  it('a private Space is never read from outside, whatever the wall setting says', () => {
    expect(standingCanRead('visitor', open, true)).toBe(false)
    expect(standingCanRead('signed-out', open, true)).toBe(false)
    expect(standingCanRead('member', open, true)).toBe(true)
  })
})

describe('standingCanPost', () => {
  it('the owner and the team always post', () => {
    expect(standingCanPost('owner', teamPosts)).toBe(true)
    expect(standingCanPost('team', teamPosts)).toBe(true)
  })
  it('members post unless the owner keeps posting to the team', () => {
    expect(standingCanPost('member', open)).toBe(true)
    expect(standingCanPost('member', teamPosts)).toBe(false)
  })
  it('a follower posts by default, and not once the owner turns followers off (LIVE-3948)', () => {
    expect(standingCanPost('follower', open)).toBe(true)
    expect(standingCanPost('follower', followersOut)).toBe(false)
    expect(standingCanPost('follower', followersIn)).toBe(true)
  })
  it('a visitor and a signed-out viewer never post', () => {
    expect(standingCanPost('visitor', followersIn)).toBe(false)
    expect(standingCanPost('signed-out', followersIn)).toBe(false)
  })
})

describe('arrivalsSentence (LIVE-2095)', () => {
  it('names one, two or three first names and counts the rest', () => {
    expect(arrivalsSentence([])).toBe('')
    expect(arrivalsSentence(['Sunny Day'])).toBe('Sunny just joined')
    expect(arrivalsSentence(['Sunny Day', 'Jonah K'])).toBe('Sunny and Jonah just joined')
    expect(arrivalsSentence(['Sunny', 'Jonah', 'Mara'])).toBe('Sunny, Jonah and Mara just joined')
    expect(arrivalsSentence(['Sunny', 'Jonah', 'Mara', 'Lee', 'Ivy'])).toBe('Sunny, Jonah and 3 others just joined')
  })
  it('never prints an empty name', () => {
    expect(arrivalsSentence(['  ', 'Jonah'])).toBe('Someone and Jonah just joined')
  })
})

describe('wallPostNote (LIVE-3948)', () => {
  const base = { postAccess: 'members' as const, brandName: 'Aber Stoat Books' }
  it('a visitor is told to follow when following lets them post', () => {
    expect(wallPostNote({ ...base, standing: 'visitor', followersInteract: true, hasTiers: false })).toEqual({
      text: 'Follow Aber Stoat Books to post here.',
      action: 'follow',
    })
  })
  it('never offers Join on a Space that sells no membership', () => {
    for (const standing of ['visitor', 'follower', 'member', 'signed-out']) {
      expect(wallPostNote({ ...base, standing, followersInteract: false, hasTiers: false }).action).not.toBe('join')
    }
  })
  it('a follower on a members-only wall that sells memberships is told following is not enough', () => {
    const note = wallPostNote({ ...base, standing: 'follower', followersInteract: false, hasTiers: true })
    expect(note.action).toBe('join')
    expect(note.text).toContain('Posting here is for members')
  })
  it('a follower on a team-only wall gets the plain sentence and no button', () => {
    expect(wallPostNote({ ...base, standing: 'follower', followersInteract: false, hasTiers: false })).toEqual({
      text: 'You follow Aber Stoat Books. Right now only the Aber Stoat Books team posts here.',
      action: null,
    })
  })
  it('a signed-out viewer always gets Sign in', () => {
    expect(wallPostNote({ ...base, standing: 'signed-out', followersInteract: true, hasTiers: false }).action).toBe('sign-in')
  })
})
