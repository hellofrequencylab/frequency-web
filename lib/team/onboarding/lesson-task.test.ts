import { describe, expect, it } from 'vitest'
import { TEAM_ONBOARDING_CATEGORY } from './contract'
import { privateTrackOpenTo, readTaskSettings, taskLinks } from './lesson-task'

describe('readTaskSettings', () => {
  const section = { key: 'C5', title: 'Events and series', feature: 'route:/events/new', tourHref: '/events/new', build: 'Make one event.', proof: 'C5' }
  it('reads a study block and drops what it does not know', () => {
    expect(readTaskSettings({ onboarding: { key: '2.2', check: 'auto', version: 2, extra: 1, sections: [{ ...section, extra: 1 }] } })).toEqual({
      key: '2.2', check: 'auto', version: 2, sections: [section],
    })
  })
  it('is null for a plain lesson, a malformed block, or a retired one-task lesson', () => {
    expect(readTaskSettings(null)).toBeNull()
    expect(readTaskSettings({ check: { question: 'q' } })).toBeNull()
    expect(readTaskSettings({ onboarding: { key: '1.1', check: 'buddy', sections: [section] } })).toBeNull()
    expect(readTaskSettings({ onboarding: { check: 'self', sections: [section] } })).toBeNull()
    expect(readTaskSettings({ onboarding: { key: '1.1', check: 'self', sections: [] } })).toBeNull()
    expect(readTaskSettings({ onboarding: { key: 'C5', feature: 'route:/events/new', tourHref: '/events/new', check: 'auto', proof: 'C5', version: 1 } })).toBeNull()
  })
  it('reads a lesson still marked quiz as a tick: onboarding never quizzes', () => {
    expect(readTaskSettings({ onboarding: { key: '1.2', check: 'quiz', sections: [section] } })?.check).toBe('self')
  })
  it('never turns an outside address into a link', () => {
    const t = readTaskSettings({ onboarding: { key: '1.1', check: 'self', sections: [{ key: 'A1', tourHref: 'https://example.test/x', sandboxHref: '//example.test' }] } })
    expect(t?.sections[0].tourHref).toBe('')
    expect(t?.sections[0]).not.toHaveProperty('sandboxHref')
    expect(t?.sections[0].title).toBe('A1')
  })
})

describe('taskLinks', () => {
  const emily = { handle: 'emily', sandboxSlug: 'sandbox-emily' }
  it('fills the sandbox slug and offers both buttons', () => {
    expect(taskLinks({ tourHref: '/events', sandboxHref: '/spaces/{sandbox}/events' }, emily)).toEqual({
      tour: '/events', tourInSandbox: false, sandbox: '/spaces/sandbox-emily/events', needsSandbox: false,
    })
  })
  it('hides the sandbox button, and asks for a sandbox, before one exists', () => {
    expect(taskLinks({ tourHref: '/events', sandboxHref: '/spaces/{sandbox}/events' }, { handle: 'emily', sandboxSlug: null })).toEqual({
      tour: '/events', tourInSandbox: false, sandbox: null, needsSandbox: true,
    })
  })
  it('a tour that is itself in the sandbox is one button, and none before the sandbox exists', () => {
    const task = { tourHref: '/spaces/{sandbox}/settings/email' }
    expect(taskLinks(task, emily)).toEqual({ tour: '/spaces/sandbox-emily/settings/email', tourInSandbox: true, sandbox: null, needsSandbox: false })
    expect(taskLinks(task, { handle: 'emily', sandboxSlug: null })).toEqual({ tour: null, tourInSandbox: true, sandbox: null, needsSandbox: true })
  })
  it('a primer has no links and needs no sandbox', () => {
    expect(taskLinks({ tourHref: '' }, emily)).toEqual({ tour: null, tourInSandbox: false, sandbox: null, needsSandbox: false })
  })
  it('fills the handle, and leaves the link out with no handle', () => {
    expect(taskLinks({ tourHref: '/spotlight/{handle}' }, emily).tour).toBe('/spotlight/emily')
    expect(taskLinks({ tourHref: '/spotlight/{handle}' }, { handle: null, sandboxSlug: null }).tour).toBeNull()
  })
})

describe('privateTrackOpenTo', () => {
  const track = { category: TEAM_ONBOARDING_CATEGORY }
  it('opens a private onboarding track to its enrolled teammate and to the Space\'s managers', () => {
    expect(privateTrackOpenTo(track, { enrolled: true, canManage: false })).toBe(true)
    expect(privateTrackOpenTo(track, { enrolled: false, canManage: true })).toBe(true)
  })
  it('keeps it shut to everyone else, and keeps every other private Journey its author\'s alone', () => {
    expect(privateTrackOpenTo(track, { enrolled: false, canManage: false })).toBe(false)
    expect(privateTrackOpenTo({ category: 'Creator Lab' }, { enrolled: true, canManage: true })).toBe(false)
    expect(privateTrackOpenTo({ category: null }, { enrolled: true, canManage: true })).toBe(false)
  })
})

describe('unclearTaskQuestion', () => {
  it('names the task once and keeps the teammate\'s words', async () => {
    const { unclearTaskQuestion } = await import('./lesson-task')
    expect(unclearTaskQuestion('L3.12', 'L3.12 · Find a time', '  where is\nthe vote button? ')).toBe('Team onboarding L3.12 (Find a time): where is the vote button?')
    expect(unclearTaskQuestion('A1', '', 'x')).toBe('Team onboarding A1: x')
    expect(unclearTaskQuestion('A1', 'A1 · T', 'y'.repeat(900))).toHaveLength(500)
  })
})
