import { describe, expect, it } from 'vitest'
import { comingUpWhen, emailAppHref, emailAppTabOf, emailNeedsCount, emailTabHref, emailWriteHref, needsLine, spaceInitial } from './email-app-core'

describe('email app core (EMAIL-190)', () => {
  it('addresses each place, Home at the root', () => {
    expect(emailAppHref('hq')).toBe('/spaces/hq/email')
    expect(emailAppHref('hq', 'results')).toBe('/spaces/hq/email/results')
  })
  it('lights the place a path is in, Home for anything else', () => {
    expect(emailAppTabOf('/spaces/hq/email')).toBe('home')
    expect(emailAppTabOf('/spaces/hq/email/sequences/abc')).toBe('sequences')
    expect(emailAppTabOf('/spaces/hq/email/nope')).toBe('home')
    expect(emailAppTabOf('/spaces/hq/email/messages')).toBeNull()
    expect(emailAppTabOf('/spaces/hq/email/messages/abc')).toBeNull()
  })
  it('sends a place not built yet to its old page', () => {
    expect(emailTabHref('hq', 'home')).toBe('/spaces/hq/email')
    expect(emailTabHref('hq', 'emails')).toBe('/spaces/hq/email/emails')
    expect(emailTabHref('hq', 'audiences')).toBe('/spaces/hq/email/audiences')
    expect(emailTabHref('hq', 'sequences')).toBe('/spaces/hq/email/sequences')
    expect(emailTabHref('hq', 'results')).toBe('/spaces/hq/email/results')
    expect(emailTabHref('hq', 'settings')).toBe('/spaces/hq/email/settings')
  })
  it('opens a new email with a list picked', () => {
    expect(emailWriteHref('hq', { to: 'tag:Course leads' })).toBe('/spaces/hq/email/write?to=tag%3ACourse%20leads')
  })
  it('counts what needs the owner and says it plainly', () => {
    expect(emailNeedsCount({ waiting: 0, failed: null })).toBe(0)
    expect(emailNeedsCount({ waiting: 3, failed: { id: 'x' } })).toBe(2)
    expect(emailNeedsCount({ waiting: 0, failed: null, held: 4 })).toBe(1)
    expect(needsLine(0)).toBe('Nothing needs you')
    expect(needsLine(1)).toBe('1 needs you')
    expect(needsLine(3)).toBe('3 need you')
    expect(spaceInitial(' cedar ')).toBe('C')
  })
  it('words a coming-up time like the canvas', () => {
    const now = Date.parse('2027-01-04T12:00:00Z')
    expect(comingUpWhen('2027-01-05T16:00:00Z', 'UTC', now)).toBe('Tue 4:00 PM')
    expect(comingUpWhen('2027-01-05T16:00:00Z', 'UTC', now, true)).toBe('Tue 4 PM')
    expect(comingUpWhen('2027-01-20T16:00:00Z', 'UTC', now)).toBe('Jan 20 4:00 PM')
  })
})

describe('emails rows (EMAIL-190, D2)', () => {
  it('words the When column and the pill', async () => {
    const { rowWhen, rowStatusPill, rowNumbers } = await import('./email-app-core')
    const now = Date.parse('2027-01-04T12:00:00Z')
    expect(rowWhen('draft', '2027-01-04T09:00:00Z', 'UTC', now)).toBe('Edited today')
    expect(rowWhen('draft', '2027-01-03T09:00:00Z', 'UTC', now)).toBe('Edited yesterday')
    expect(rowWhen('sent', '2026-12-18T09:00:00Z', 'UTC', now)).toBe('Dec 18')
    expect(rowWhen('on', null, 'UTC', now)).toBe('Ongoing')
    expect(rowStatusPill('scheduled')).toEqual({ cls: 'st plan', label: 'Scheduled' })
    expect(rowNumbers(61, 14)).toBe('61 clicked, 14 replied')
    expect(rowNumbers(7, 0)).toBe('7 clicked')
  })
})

describe('old email addresses open the app (EMAIL-199)', () => {
  it('maps every old view to its new home', async () => {
    const { appAddressForOldEmail } = await import('./email-app-core')
    const id = '8a84a398-0000-4000-8000-000000000000'
    expect(appAddressForOldEmail('hq', 'email')).toBe('/spaces/hq/email')
    expect(appAddressForOldEmail('hq', 'email', { view: 'all' })).toBe('/spaces/hq/email/emails')
    expect(appAddressForOldEmail('hq', 'email', { view: 'audiences', aud: 'seg:x' })).toBe('/spaces/hq/email/audiences?aud=seg%3Ax')
    expect(appAddressForOldEmail('hq', 'email', { view: 'results' })).toBe('/spaces/hq/email/results')
    expect(appAddressForOldEmail('hq', 'email', { view: 'settings' })).toBe('/spaces/hq/email/settings')
    expect(appAddressForOldEmail('hq', 'email', { edit: id })).toBe(`/spaces/hq/email/write/${id}`)
    expect(appAddressForOldEmail('hq', 'email', { to: 'members' })).toBe('/spaces/hq/email/write?to=members')
    expect(appAddressForOldEmail('hq', 'email', { new: '1' })).toBe('/spaces/hq/email/write')
    expect(appAddressForOldEmail('hq', 'marketing', { open: id })).toBe(`/spaces/hq/email/write/${id}`)
    expect(appAddressForOldEmail('hq', 'marketing')).toBe('/spaces/hq/email/emails')
    expect(appAddressForOldEmail('hq', 'email-style')).toBe('/spaces/hq/email/settings')
  })
})
