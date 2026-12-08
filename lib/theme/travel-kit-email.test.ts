import { describe, it, expect } from 'vitest'
import { TRAVEL_EMAIL_TYPES, travelKitEmail, type TravelEmailBrand } from '@/lib/theme/travel-kit-email'

// LIVE-3232: the Travel theme's eleven emails, in Day and Night, built from the design export's ui_kits/email/email.js.
// Each is email-safe (tables, literal colours, the Funnel stacks with the export's fallbacks), carries only what the send
// hands it, and keeps the theme's rules: no sample labels, no typed price, no em dash, no emoji.

const brand: TravelEmailBrand = { name: 'Cove House', postalLine: '12 Harbor Road, Port Town, CA 90000', siteUrl: 'https://covehouse.example', unsubscribeUrl: 'https://covehouse.example/unsubscribe' }
type Facts = NonNullable<Parameters<typeof travelKitEmail>[3]>
const MODES = ['day', 'night'] as const
const DAY = ['#F1E7D9', '#FAF4EC', '#221A16', '#6B5D53', '#C8402A', '#0B5A62']
const NIGHT = ['#081C1B', '#0C2624', '#F4EEDF', '#9FB3AC', '#FF8A6E', '#5FD0CC']
const BANNED = /\b(yoga|rave|temple|energy|tribe|journey|transform\w*|midnight)\b/i
const qr = Array.from({ length: 21 }, (_, y) => Array.from({ length: 21 }, (_, x) => (x * 7 + y * 13) % 3 === 0))
// Facts with no amount anywhere: what a send carries before any money is named.
const plain: Record<(typeof TRAVEL_EMAIL_TYPES)[number], Facts> = {
  confirm: { firstName: 'Ana', stamp: { top: 'Jun', main: '04' }, trip: { title: 'Harbor week', dates: 'Jun 4 to 10, 2027', room: 'Shared room', meet: 'The ferry dock, 2:00 pm' }, calendarUrl: 'https://covehouse.example/cal' },
  reminder: { firstName: 'Ana', daysToGo: 7, photo: { url: 'https://covehouse.example/p.webp', alt: 'The dock at noon' }, arrival: { meetingPoint: 'The ferry dock', arrivalTime: '2:00 pm' }, qr },
  welcome: { firstName: 'Ana', host: 'Lena', groupName: 'Harbor week, June 2027', groupCount: 8 },
  review: { firstName: 'Ana', hosts: 'Lena and Sol', stamp: { top: 'Jun', main: '10' } },
  receipt: { receipt: { kind: 'deposit', item: 'Harbor week', tier: 'Shared room' } },
  post: { items: [{ title: 'The short packing list', line: 'Eleven things.', meta: 'Packing. 3 min read' }, { title: 'A morning on the dock', line: 'Before the boats go out.' }] },
  event: { trips: [{ title: 'Harbor week', dates: 'Jun 4 to 10, 2027', place: 'North shore', left: 4, group: 12 }, { title: 'Island weekend', dates: 'Sep 3 to 5, 2027', left: 0, group: 10, waitlist: true }, { title: 'Winter water', dates: 'Dec 3 to 6, 2027', left: 0 }] },
  order: { gift: { code: 'COVE-7QK2' } },
  member: { rows: [{ label: 'Alumni group', value: 'Open all year' }] },
  letter: { letter: { issue: 'December', title: 'The house is closed for winter.', paragraphs: ['Spring dates are up.', 'Write back if you like.'], signoff: 'Lena', ctaLabel: 'See the spring dates' } },
  inquiry: { host: 'Sol', replyTime: 'one working day', callMinutes: 15, message: 'Is the harbor week a good fit for a weak swimmer?' },
}

describe('travelKitEmail', () => {
  it('renders all eleven types in both registers, with the Travel palette and the Funnel stacks', () => {
    expect(TRAVEL_EMAIL_TYPES).toEqual(['confirm', 'reminder', 'welcome', 'review', 'receipt', 'post', 'event', 'order', 'member', 'letter', 'inquiry'])
    for (const t of TRAVEL_EMAIL_TYPES) for (const mode of MODES) {
      const e = travelKitEmail(t, mode, brand, plain[t])
      const id = `${t} ${mode}`
      expect(e.subject, id).toMatch(/\S/)
      expect(e.html.startsWith('<!DOCTYPE html>'), id).toBe(true)
      expect(e.html, id).toContain('<table role="presentation" width="600"')
      expect(e.html, id).toContain("'Funnel Display','Helvetica Neue',Helvetica,Arial,sans-serif")
      expect(e.html, id).toContain("'Funnel Sans','Helvetica Neue',Helvetica,Arial,sans-serif")
      expect(e.html, id).toContain('border-top:2px dotted')
      expect(e.html, id).not.toMatch(/var\(--|\b(undefined|null|NaN)\b/)
      expect(e.html, id).toContain('Sent by Cove House<br>12 Harbor Road, Port Town, CA 90000')
      expect(e.html, id).toContain('href="https://covehouse.example/unsubscribe"')
      expect(e.html, id).toContain('Made with Frequency')
      expect(e.text, id).toContain('Unsubscribe: https://covehouse.example/unsubscribe')
      // One button each: the coral pill.
      expect(e.html.match(/border-radius:999px/g) ?? [], id).toHaveLength(1)
    }
    const day = travelKitEmail('confirm', 'day', brand, plain.confirm).html
    const night = travelKitEmail('confirm', 'night', brand, plain.confirm).html
    for (const hex of DAY) { expect(day).toContain(hex); if (hex !== '#221A16') expect(night).not.toContain(hex) }
    for (const hex of NIGHT) { expect(night).toContain(hex); expect(day).not.toContain(hex) }
    expect(day).toContain('color:#FFFFFF;text-decoration:none')
    expect(night).toContain('color:#1A1410;text-decoration:none')
  })

  it('ships no sample label, em dash, emoji, banned word or violet, and no price unless an amount was passed in', () => {
    for (const t of TRAVEL_EMAIL_TYPES) for (const mode of MODES) {
      for (const facts of [plain[t], {}]) {
        const e = travelKitEmail(t, mode, brand, facts)
        const all = `${e.subject}\n${e.html}\n${e.text}`
        expect(all, t).not.toMatch(/sample/i)
        expect(all, t).not.toMatch(/[–—]/)
        expect(all, t).not.toMatch(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u)
        expect(`${e.subject}\n${e.text}`, t).not.toMatch(BANNED)
        expect(all.toLowerCase(), t).not.toContain('#5b3fd0')
        expect(all, t).not.toContain('$')
        expect(all, t).not.toContain('Jo')
      }
    }
  })

  it('prints an amount only where the send passes one', () => {
    const r = travelKitEmail('receipt', 'day', brand, { receipt: { kind: 'deposit', item: 'Harbor week', tier: 'Shared room', paid: '$500', balanceLeft: '$1,900', balanceDue: 'Feb 1, 2027', nudgeDays: 14 } })
    expect(r.subject).toBe('Receipt: deposit for Harbor week')
    expect(r.html).toContain('Deposit received.')
    for (const s of ['Paid today', '$500', 'Balance left', '$1,900', 'Balance due', 'Feb 1, 2027', 'We will nudge you 14 days before the rest is due.']) expect(r.html).toContain(s)
    const paid = travelKitEmail('receipt', 'day', brand, { receipt: { kind: 'balance', item: 'Harbor week', paid: '$1,900', balanceDue: 'Feb 1, 2027', nudgeDays: 14 } })
    expect(paid.html).toContain('Balance received.')
    expect(paid.html).not.toMatch(/Balance left|Balance due|nudge/)
    const gift = travelKitEmail('order', 'night', brand, { gift: { code: 'COVE-7QK2', value: '$250' } })
    expect(gift.html).toContain('COVE-7QK2')
    expect(gift.html).toContain('Value $250')
    expect(travelKitEmail('order', 'night', brand, { gift: { code: 'COVE-7QK2' } }).html).not.toContain('Value')
  })

  it('draws each part from the send and leaves out what it was not given', () => {
    const confirm = travelKitEmail('confirm', 'day', brand, plain.confirm)
    expect(confirm.subject).toBe("You're going. Harbor week")
    expect(confirm.html).toContain('Your bed is yours, Ana.')
    expect(confirm.html).toContain('Jun<br><span')
    expect(confirm.html).toContain('href="https://covehouse.example/cal"')
    const bare = travelKitEmail('confirm', 'day', brand)
    expect(bare.html).toContain('Your bed is yours. We cannot wait')
    expect(bare.html).not.toMatch(/border-radius:50%|calendar|background:#FFFCF7/)

    const reminder = travelKitEmail('reminder', 'day', brand, plain.reminder)
    expect(reminder.subject).toBe('7 days to go. What to pack')
    expect(reminder.html).toContain('Welcome, Ana')
    expect(reminder.html.match(/<td width="6" height="6"( bgcolor="#221A16")?><\/td>/g)?.length).toBe(21 * 21)
    expect(reminder.html).toContain('<img src="https://covehouse.example/p.webp" width="536" alt="The dock at noon"')
    const noCard = travelKitEmail('reminder', 'night', brand, { daysToGo: 1 })
    expect(noCard.subject).toBe('1 day to go. What to pack')
    expect(noCard.html).not.toMatch(/Your welcome card|<img/)

    const welcome = travelKitEmail('welcome', 'day', brand, plain.welcome)
    expect(welcome.html).toContain('Eight people have already said hello.')
    expect(welcome.html).toContain("Hi Ana! I'm Lena, one of your hosts.")
    expect(welcome.html).not.toContain('prep program')

    const review = travelKitEmail('review', 'night', brand, plain.review)
    expect(review.html).toContain('background:#FFFFFF;border-radius:3px')
    expect(review.html).toContain('Dear Ana,<br>The house is quiet without you all.')
    expect(review.html).toContain('Lena and Sol')

    const event = travelKitEmail('event', 'day', brand, plain.event)
    expect(event.subject).toBe('Three new trips are open')
    expect(event.html).toContain('Jun 4 to 10, 2027. 4 of 12 spots left.')
    expect(event.html).toContain('Sep 3 to 5, 2027. Sold out, waitlist open.')
    expect(event.html).toContain('Dec 3 to 6, 2027. Sold out.')

    expect(travelKitEmail('post', 'day', brand, plain.post).html).toContain('Two new notes from the road.')
    const letter = travelKitEmail('letter', 'day', brand, plain.letter)
    expect(letter.subject).toBe('The December letter')
    expect(letter.html).toContain('Write back if you like.<br><br>Lena')
    expect(travelKitEmail('letter', 'day', brand, { letter: { title: 'Hello' } }).html).not.toContain('border-radius:999px')

    const inquiry = travelKitEmail('inquiry', 'day', brand, plain.inquiry)
    expect(inquiry.html).toContain('Sol will write back within one working day. A real human, promise.')
    expect(inquiry.html).toContain('Is the harbor week a good fit for a weak swimmer?')
    expect(inquiry.html).toContain('Book a 15 minute call instead')
  })

  it('escapes what the send passes and keeps a stray link out of the button', () => {
    const e = travelKitEmail('inquiry', 'day', { ...brand, siteUrl: 'javascript:alert(1)' }, { message: '<script>x</script>', ctaUrl: 'javascript:alert(2)' })
    expect(e.html).not.toContain('<script>')
    expect(e.html).not.toContain('javascript:')
    expect(e.html).toContain('&lt;script&gt;')
    expect(travelKitEmail('reminder', 'day', brand, { photo: { url: 'http://x.example/p.jpg', alt: 'x' } }).html).not.toContain('<img')
  })
})
