import { describe, expect, it } from 'vitest'
import { checkOutgoingEmail, usableFirstName, type EmailCheckInput } from './send-check'
import { PLATFORM_POSTAL_LINE } from './postal'

const FOOT = `\n\nP.S. I'm reaching out by hand, not a mailing list. Reply "no thanks" or unsubscribe here: https://frequencylocal.com/unsubscribe?s=x&e=y&t=z\n\n--\n${PLATFORM_POSTAL_LINE}`
const SIGN = '\n\nDaniel Tyack\nFounder, Frequency\nfrequencylocal.com'

function outreach(body: string, over: Partial<EmailCheckInput> = {}): EmailCheckInput {
  return { kind: 'outreach', frequencyVoice: true, subject: 'hello from a neighbor', body: `${body}${SIGN}${FOOT}`, ...over }
}
const rules = (i: EmailCheckInput) => checkOutgoingEmail(i).blocks.map((b) => b.rule)

const GOOD =
  "Hey Kenna, I came across the trivia nights at Duck Foot and they look like a lot of fun.\n\nI'm Daniel, a neighbor here in North County. We're beta launching Frequency here so people can find things to do close to home.\n\nWould you want to come check it out? https://frequencylocal.com/q/ab12cd"

describe('checkOutgoingEmail', () => {
  it('passes a note written the way Daniel writes', () => {
    expect(checkOutgoingEmail(outreach(GOOD, { to: 'kenna@duckfootbeer.com' })).blocks).toEqual([])
  })

  it('blocks the greetings that nearly went out on 12-03', () => {
    for (const bad of ['Oceanside', 'The', 'Dr.', 'OCEANSIDE', '@yogafitsme', 'Soul']) {
      expect(rules(outreach(GOOD.replace('Hey Kenna', `Hey ${bad}`))), bad).toContain('name')
    }
    expect(rules(outreach(GOOD.replace('Hey Kenna', 'Hey Pair'), { orgName: 'Pair A Dice Games (Rob North)' }))).toContain('name')
    expect(rules(outreach(GOOD.replace('Hey Kenna', 'Hey Cora'), { orgName: 'Cora Tran' }))).not.toContain('name')
    expect(rules(outreach(GOOD.replace('Hey Kenna', 'Hey there')))).not.toContain('name')
  })

  it('blocks telling them we put their event up, and a listed note with no way to take it down (LIVE-3252)', () => {
    const sachi =
      "Hey Sachi, I came across your Flow Tide Sessions new moon series in Oceanside.\n\nI'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I put your Flow Tide Sessions on it so more neighbors can find it.\n\nWant to come check out the beta? https://frequencylocal.com/q/jy3kbsv"
    expect(rules(outreach(sachi))).toContain('consent')
    expect(rules(outreach(GOOD.replace('they look like a lot of fun.', 'I put it up there so neighbors can find it.')))).toContain('consent')
    const silent = sachi.replace('I put your Flow Tide Sessions on it so more neighbors can find it', 'I listed your Flow Tide Sessions on it')
    expect(rules(outreach(silent))).toContain('consent')
    const honest =
      "Hey Sachi, I came across your Flow Tide Sessions new moon series in Oceanside.\n\nI'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed your Flow Tide Sessions on it with a link back to your page.\n\nIs that okay? Here's exactly what it shows, and you can take it down in one tap: https://frequencylocal.com/q/ab12cd"
    expect(rules(outreach(honest, { to: 'sachi@example.com' }))).not.toContain('consent')
  })

  it('blocks a name that is not the person the inbox belongs to', () => {
    const matt = outreach(GOOD.replace('Hey Kenna', 'Hey Matt'), { to: 'kenna@duckfootbeer.com', fullName: 'Matt DelVecchio' })
    expect(rules(matt)).toContain('name')
    // a role inbox, a last-name inbox and a nickname all pass
    expect(rules(outreach(GOOD.replace('Hey Kenna', 'Hey Matt'), { to: 'info@duckfootbeer.com' }))).not.toContain('name')
    expect(rules(outreach(GOOD.replace('Hey Kenna', 'Hey Robert'), { to: 'pastor@babacoffee.com', fullName: 'Robert Pastor' }))).not.toContain('name')
    expect(rules(outreach(GOOD.replace('Hey Kenna', 'Hey Rob'), { to: 'robert@x.com' }))).not.toContain('name')
  })

  it('blocks unrendered merge fields and placeholders', () => {
    for (const t of ['{{first_name}}', '{name}', '[First Name]', '[Add one line about them]', '*|FNAME|*', 'undefined']) {
      expect(rules(outreach(GOOD.replace('Duck Foot', `Duck Foot ${t}`))), t).toContain('merge')
    }
  })

  it('blocks internal text leaking from the notes', () => {
    expect(rules(outreach(GOOD.replace('I came across the trivia nights at Duck Foot and they look like a lot of fun.', 'Found by FlowWeb (hunt: Businesses that host).')))).toContain('internal')
    expect(rules(outreach(GOOD.replace('Duck Foot', 'Duck Foot 3f1c2a9e-1b2c-4d5e-8f90-1234567890ab')))).toContain('internal')
  })

  it('holds Daniel\'s voice rules on outreach', () => {
    expect(rules(outreach(GOOD.replace('Hey Kenna', 'Hi Kenna')))).toContain('voice')
    expect(rules({ ...outreach(GOOD), body: `${GOOD}\n\nCheers,\nDaniel${FOOT}` })).toContain('voice')
    expect(rules(outreach(GOOD.replace('fun.', 'fun! So fun!')))).toContain('voice')
    expect(rules(outreach(GOOD.replace('fun.', 'fun 🎉🎉🎉')))).toContain('voice')
    expect(rules(outreach(GOOD.replace('fun.', 'fun, and listing is free until January.')))).toContain('money')
    expect(rules(outreach(GOOD.replace('fun.', 'fun, a full room every week.')))).toContain('voice')
    expect(rules(outreach(GOOD.replace('fun.', 'fun. Guaranteed to grow your crowd.')))).toContain('claim')
    expect(rules(outreach(GOOD, { venue: true, body: `${GOOD.replace('fun.', 'fun for creators.')}${SIGN}${FOOT}` }))).toContain('voice')
    expect(rules(outreach(`${GOOD} ${'word '.repeat(120)}`))).toContain('length')
  })

  it('blocks a link that does not go through /q', () => {
    expect(rules(outreach(GOOD.replace('https://frequencylocal.com/q/ab12cd', 'https://frequencylocal.com/launch-your-business')))).toContain('link')
  })

  it('needs the way out and the postal line', () => {
    expect(rules({ ...outreach(GOOD), body: `${GOOD}${SIGN}` })).toContain('legal')
    expect(rules({ kind: 'campaign', subject: 'News', body: 'Hey there, a new class.', footerAddedLater: true })).not.toContain('legal')
  })

  it('checks quoted prices against the live catalog and the lock rule', () => {
    const camp = (body: string): EmailCheckInput => ({ kind: 'campaign', frequencyVoice: true, subject: 'Founding seats', body, footerAddedLater: true })
    expect(rules(camp('Business is $49 a month, or $490 for a Founding Year.'))).toEqual([])
    expect(rules(camp('Business is $27 a month.'))).toContain('price')
    expect(rules(camp('Your $49 monthly price is locked in forever.'))).toContain('lock')
    expect(rules(camp('A paid Founding Year locks your $490 price.'))).toEqual([])
    // another Space's own prices are theirs
    expect(rules({ ...camp('Tickets are $35.'), frequencyVoice: false })).toEqual([])
  })
})

describe('names', () => {
  it('reads a person, not a business word', () => {
    expect(usableFirstName('Kenna Smith')).toBe('Kenna')
    expect(usableFirstName("O'Brien")).toBe("O'Brien")
    expect(usableFirstName('The Grand Ritz Theater team')).toBeNull()
    expect(usableFirstName('JJ')).toBeNull()
    expect(usableFirstName('Oceanside Museum of Art')).toBeNull()
    expect(usableFirstName('Dr. Lisel Lewis')).toBeNull()
    expect(usableFirstName('Ellen Wier and Neil Mallinson')).toBe('Ellen')
    expect(usableFirstName('kenna@duckfoot.com')).toBeNull()
    expect(usableFirstName('kenna')).toBe('Kenna')
    expect(usableFirstName('oceanside')).toBeNull()
  })
})

describe('reserved test addresses (LIVE-3782)', () => {
  it('blocks a send to a sandbox fake on example.test, and only that', () => {
    expect(rules(outreach(GOOD, { to: 'kenna@example.test' }))).toContain('test_address')
    expect(rules(outreach(GOOD, { to: 'kenna@duckfootbeer.com' }))).not.toContain('test_address')
  })
})

describe('the send seam unsubscribe token (EMAIL-231)', () => {
  const body = 'Hello there,\n\nThe circle meets Sunday at 10. Come as you are.\n\nUnsubscribe: %%SPACE_UNSUBSCRIBE_URL%%'
  it('is not read as an unfilled mailing-list merge tag', () => {
    const res = checkOutgoingEmail({ kind: 'campaign', subject: 'Sunday circle', body, footerAddedLater: true })
    expect(res.blocks.map((b) => b.detail).join(' | ')).not.toMatch(/merge tag/)
  })
  it('still blocks a real mailing-list merge tag', () => {
    const res = checkOutgoingEmail({ kind: 'campaign', subject: 'Sunday circle', body: 'Hi *|FNAME|*,\n\nSee you Sunday.', footerAddedLater: true })
    expect(res.blocks.map((b) => b.detail).join(' | ')).toMatch(/merge tag/)
  })
})
