import { describe, it, expect } from 'vitest'
import {
  OUTREACH_MAILBOX_CAP_MAX,
  base64Url,
  buildRawEmail,
  emailDomain,
  formatMailbox,
  gmailPlainText,
  isBounceMessage,
  isPermanentBounce,
  mailboxMessageId,
  outreachCapToday,
  outreachCapacityToday,
  outreachMailboxUnhealthy,
  outreachRampDay,
  outreachInboxView,
  outreachWarmupOrderingActive,
  orderByWarmupPriority,
  warmupSendPriority,
  pacificDate,
  pickOutreachMailbox,
  replyTargets,
  type OutreachMailboxSlot,
} from './outreach-gmail-core'

// EMAIL-107: the Gmail outreach sender's pure rules. The ramp (5 a day week 1, 10 week 2, 20 week 3, then
// 30, never above the inbox's own cap), the pick that rotates sends across inboxes, and the raw message.

const slot = (over: Partial<OutreachMailboxSlot>): OutreachMailboxSlot => ({
  id: over.address ?? 'a',
  address: 'a@findafreq.com',
  displayName: null,
  warmupStartedOn: '2026-12-01',
  dailyCap: 30,
  sentToday: 0,
  ...over,
})

describe('the warm-up ramp', () => {
  it('counts day 1 on the start date and 0 before it or with no date', () => {
    expect(outreachRampDay('2026-12-01', '2026-12-01')).toBe(1)
    expect(outreachRampDay('2026-12-01', '2026-12-08')).toBe(8)
    expect(outreachRampDay('2026-12-02', '2026-12-01')).toBe(0)
    expect(outreachRampDay(null, '2026-12-01')).toBe(0)
  })

  it('is 5 in week 1, 10 in week 2, 20 in week 3, then 30', () => {
    expect(outreachCapToday('2026-12-01', 30, '2026-12-01')).toBe(5)
    expect(outreachCapToday('2026-12-01', 30, '2026-12-07')).toBe(5)
    expect(outreachCapToday('2026-12-01', 30, '2026-12-08')).toBe(10)
    expect(outreachCapToday('2026-12-01', 30, '2026-12-15')).toBe(20)
    expect(outreachCapToday('2026-12-01', 30, '2026-12-22')).toBe(30)
    expect(outreachCapToday('2026-12-01', 30, '2027-03-01')).toBe(30)
  })

  it('never passes the inbox cap, and sends nothing before warm-up starts', () => {
    expect(outreachCapToday('2026-12-01', 8, '2026-12-15')).toBe(8)
    expect(outreachCapToday('2026-12-01', 0, '2027-03-01')).toBe(0)
    expect(outreachCapToday('2026-12-01', 500, '2027-03-01')).toBeLessThanOrEqual(OUTREACH_MAILBOX_CAP_MAX)
    expect(outreachCapToday(null, 30, '2027-03-01')).toBe(0)
  })

  it('reads the day in Pacific time', () => {
    // 2026-12-09 06:00Z is still Dec 8 in Pacific.
    expect(pacificDate(new Date('2026-12-09T06:00:00Z'))).toBe('2026-12-08')
    expect(pacificDate(new Date('2026-12-09T09:00:00Z'))).toBe('2026-12-09')
  })

  it('adds up to about 100 a day across four warmed inboxes at 25', () => {
    const four = ['a', 'b', 'c', 'd'].map((x) => slot({ address: `${x}@findafreq.com`, dailyCap: 25, warmupStartedOn: '2026-11-01' }))
    expect(outreachCapacityToday(four, '2026-12-08')).toBe(100)
  })
})

describe('the pick', () => {
  const today = '2026-12-22' // week 4: cap 30
  it('takes the inbox with the most room left', () => {
    const a = slot({ address: 'a@findafreq.com', sentToday: 10 })
    const b = slot({ address: 'b@findafreq.com', sentToday: 3 })
    expect(pickOutreachMailbox([a, b], today)).toBe(b)
  })

  it('returns null when every inbox is full', () => {
    expect(pickOutreachMailbox([slot({ sentToday: 30 })], today)).toBeNull()
  })

  it('keeps a follow-up on its own inbox, and waits when that inbox is full', () => {
    const a = slot({ address: 'a@findafreq.com', sentToday: 29 })
    const b = slot({ address: 'b@findafreq.com', sentToday: 0 })
    expect(pickOutreachMailbox([a, b], today, 'A@findafreq.com')).toBe(a)
    expect(pickOutreachMailbox([{ ...a, sentToday: 30 }, b], today, 'a@findafreq.com')).toBe('full')
    // An inbox that is gone (turned off) lets the follow-up go from another.
    expect(pickOutreachMailbox([b], today, 'a@findafreq.com')).toBe(b)
  })
})

describe('the raw message', () => {
  const raw = buildRawEmail({
    fromName: 'Daniel Tyack',
    fromAddress: 'daniel@findafreq.com',
    to: 'maker@example.com',
    subject: 'Your pottery class',
    text: 'Hi Sam,\nLoved the class.\n\nP.S. unsubscribe here: https://x.test/u',
    headers: {
      'List-Unsubscribe': '<https://x.test/api/unsubscribe?t=1>, <https://x.test/unsubscribe?t=1>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      'Message-ID': '<conv.1.abc@findafreq.com>',
      Bcc: 'evil@x.test\r\nX-Injected: yes',
      'Content-Type': 'text/html',
    },
    date: new Date('2026-12-08T16:00:00Z'),
  })
  const [head, body] = raw.split('\r\n\r\n')

  it('is plain text with the one-click unsubscribe headers', () => {
    expect(head).toContain('From: Daniel Tyack <daniel@findafreq.com>')
    expect(head).toContain('To: maker@example.com')
    expect(head).toContain('Content-Type: text/plain; charset="UTF-8"')
    expect(head).toContain('List-Unsubscribe-Post: List-Unsubscribe=One-Click')
    expect(head).toContain('List-Unsubscribe: <https://x.test/api/unsubscribe?t=1>')
    expect(head).not.toContain('text/html')
    expect(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8')).toContain('Loved the class.')
  })

  it('never lets a header value break a line', () => {
    expect(head.split('\r\n').some((l) => l.startsWith('X-Injected'))).toBe(false)
  })

  it('encodes a non-ASCII name and subject', () => {
    expect(formatMailbox('José Peña', 'j@findafreq.com')).toMatch(/^=\?UTF-8\?B\?.+\?= <j@findafreq.com>$/)
    expect(formatMailbox('Tyack, Daniel', 'd@findafreq.com')).toBe('"Tyack, Daniel" <d@findafreq.com>')
  })

  it('base64url has no padding or unsafe characters', () => {
    expect(base64Url('??>>')).not.toMatch(/[+/=]/)
  })

  it('moves a Message-ID onto the inbox domain', () => {
    expect(mailboxMessageId('<conv.12.u-1@send.frequencylocal.com>', 'hi@findafreq.com')).toBe('<conv.12.u-1@findafreq.com>')
  })
})

describe('reading an inbound message', () => {
  const b64 = (s: string) => Buffer.from(s).toString('base64url')
  it('reads the plain body and the ids it answers', () => {
    const payload = {
      mimeType: 'multipart/alternative',
      headers: [
        { name: 'From', value: 'Sam <sam@example.com>' },
        { name: 'In-Reply-To', value: '<conv.1.a@findafreq.com>' },
        { name: 'References', value: '<conv.1.a@findafreq.com> <conv.1.b@findafreq.com>' },
      ],
      parts: [
        { mimeType: 'text/html', body: { data: b64('<p>hi</p>') } },
        { mimeType: 'text/plain', body: { data: b64('Sounds good!') } },
      ],
    }
    expect(gmailPlainText(payload)).toBe('Sounds good!')
    expect(replyTargets(payload)).toEqual(['<conv.1.a@findafreq.com>', '<conv.1.b@findafreq.com>'])
    expect(isBounceMessage(payload)).toBe(false)
  })

  it('tells a bounce, and a permanent one from a try-again', () => {
    const bounce = { headers: [{ name: 'From', value: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>' }] }
    expect(isBounceMessage(bounce)).toBe(true)
    expect(isPermanentBounce("Address not found. The address couldn't be found. 550 5.1.1")).toBe(true)
    expect(isPermanentBounce('Message temporarily deferred 421 4.7.0 try again later')).toBe(false)
  })
})

describe('outreachMailboxUnhealthy (EMAIL-109)', () => {
  it('never pauses on one or two bounces, however few the sends', () => {
    expect(outreachMailboxUnhealthy({ sent: 5, bounced: 2 })).toBe(false)
  })
  it('pauses at three bounces when they are more than 4% of sends', () => {
    expect(outreachMailboxUnhealthy({ sent: 50, bounced: 3 })).toBe(true)
    expect(outreachMailboxUnhealthy({ sent: 100, bounced: 4 })).toBe(false)
    expect(outreachMailboxUnhealthy({ sent: 100, bounced: 5 })).toBe(true)
  })
  it('never pauses on a count it cannot trust', () => {
    expect(outreachMailboxUnhealthy({ sent: Number.NaN, bounced: 9 })).toBe(false)
    expect(outreachMailboxUnhealthy({ sent: 10, bounced: -1 })).toBe(false)
  })
})

describe('emailDomain (EMAIL-109)', () => {
  it('reads the lowercased domain after the last @', () => {
    expect(emailDomain('Jo@Studio.Example.COM')).toBe('studio.example.com')
    expect(emailDomain('a@b@c.org.')).toBe('c.org')
    expect(emailDomain('nobody')).toBe('')
  })
})

// EMAIL-125: the private preview card test's first note carries an HTML twin.
describe('the raw message with an HTML twin', () => {
  const raw = buildRawEmail({
    fromName: 'Daniel Tyack',
    fromAddress: 'daniel@findafreq.com',
    to: 'maker@example.com',
    subject: 'a private preview of your sound bath',
    text: 'Hey Maya,\n\nOnly you can see it.',
    html: '<p>Hey Maya,</p><p><img src="https://x.test/events/claim/tok12345/card"></p>',
    headers: { 'Message-ID': '<conv.1.abc@findafreq.com>', 'Content-Type': 'text/plain' },
    date: new Date('2026-12-08T16:00:00Z'),
  })
  const head = raw.slice(0, raw.indexOf('\r\n\r\n'))
  const boundary = /boundary="([^"]+)"/.exec(head)?.[1] ?? ''
  const parts = raw.split(`--${boundary}`).slice(1, -1)
  const decode = (part: string) => Buffer.from(part.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8')

  it('is multipart/alternative, plain text first, then the HTML', () => {
    expect(head).toContain('Content-Type: multipart/alternative; boundary="')
    expect(head.match(/Content-Type:/g)).toHaveLength(1)
    expect(parts).toHaveLength(2)
    expect(parts[0]).toContain('Content-Type: text/plain; charset="UTF-8"')
    expect(parts[1]).toContain('Content-Type: text/html; charset="UTF-8"')
    expect(decode(parts[0])).toBe('Hey Maya,\r\n\r\nOnly you can see it.')
    expect(decode(parts[1])).toContain('/events/claim/tok12345/card')
    expect(raw.endsWith(`--${boundary}--\r\n`)).toBe(true)
  })

  it('stays plain text when the HTML is blank', () => {
    const plain = buildRawEmail({ fromName: null, fromAddress: 'a@x.test', to: 'b@x.test', subject: 's', text: 't', html: '  ' })
    expect(plain).toContain('Content-Type: text/plain; charset="UTF-8"')
    expect(plain).not.toContain('multipart')
  })
})

// EMAIL-113: during an inbox's first two warm-up weeks, the likely repliers go first.
describe('warm-up send order', () => {
  it('is active only while some inbox is in ramp days 1 to 14', () => {
    expect(outreachWarmupOrderingActive([{ warmupStartedOn: '2026-12-10' }], '2026-12-10')).toBe(true)
    expect(outreachWarmupOrderingActive([{ warmupStartedOn: '2026-12-01' }], '2026-12-14')).toBe(true)
    expect(outreachWarmupOrderingActive([{ warmupStartedOn: '2026-12-01' }], '2026-12-15')).toBe(false)
    expect(outreachWarmupOrderingActive([{ warmupStartedOn: null }], '2026-12-15')).toBe(false)
    expect(outreachWarmupOrderingActive([{ warmupStartedOn: '2026-11-01' }, { warmupStartedOn: '2026-12-12' }], '2026-12-15')).toBe(true)
  })

  it('ranks past openers, then the personal list, then everyone else', () => {
    expect(warmupSendPriority({ engaged: true, personalList: false })).toBe(0)
    expect(warmupSendPriority({ engaged: true, personalList: true })).toBe(0)
    expect(warmupSendPriority({ engaged: false, personalList: true })).toBe(1)
    expect(warmupSendPriority({ engaged: false, personalList: false })).toBe(2)
  })

  it('re-orders stably, keeping due order inside a tier', () => {
    const rows = [{ id: 'a', p: 2 }, { id: 'b', p: 1 }, { id: 'c', p: 2 }, { id: 'd', p: 0 }, { id: 'e', p: 1 }]
    expect(orderByWarmupPriority(rows, (r) => r.p).map((r) => r.id)).toEqual(['d', 'b', 'e', 'a', 'c'])
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})

// EMAIL-112: one inbox as the Automations panel shows it.
describe('outreachInboxView', () => {
  const row = { id: 'm1', address: 'dan@frequencylocals.com', active: true, warmupStartedOn: '2026-12-10', dailyCap: 30, sentToday: 3 }
  it('shows the warm-up week, cap and domain of a sending inbox', () => {
    const v = outreachInboxView(row, { sent: 40, bounced: 0 }, '2026-12-18')
    expect(v).toMatchObject({ domain: 'frequencylocals.com', warmupWeek: 2, warmupDay: 9, capToday: 10, sentToday: 3, bounces14d: 0, state: 'active', why: null })
  })
  it('says the bounces paused the inbox, against the line, and what to do (EMAIL-223, canvas D9)', () => {
    const v = outreachInboxView({ ...row, active: false }, { sent: 40, bounced: 5 }, '2026-12-18')
    expect(v.state).toBe('paused')
    expect(v.why).toBe('Paused. 5 of 40 emails bounced in 14 days, over the limit of 4 in 100. Clean the list, then turn it back on.')
  })
  it('says a person turned it off otherwise, and not started with no date', () => {
    expect(outreachInboxView({ ...row, active: false }, { sent: 40, bounced: 0 }, '2026-12-18').why).toBe('Turned off by a person.')
    const v = outreachInboxView({ ...row, warmupStartedOn: null }, null, '2026-12-18')
    expect(v).toMatchObject({ state: 'not_started', warmupWeek: 0, capToday: 0, bounces14d: null })
  })
})
