import { describe, expect, it } from 'vitest'
import { buildMessageRows, filterMessages, threadKind, waitingLine, MESSAGE_KIND_LABEL } from './messages-core'

const t = (id: string, over: Partial<Parameters<typeof buildMessageRows>[2][number]> = {}) => ({
  id, channel: 'email', source: null, counterpartName: `Person ${id}`, counterpartEmail: null, subject: 'Hello',
  snippet: `Words ${id}`, lastActivityAt: '2027-01-10T09:00:00Z', awaitingReply: false, status: 'open', ...over,
})

describe('one inbox (EMAIL-159)', () => {
  const rows = buildMessageRows(
    '/spaces/cedar/crm/conversations',
    '/spaces/cedar/settings/availability',
    [
      t('a', { awaitingReply: true, lastActivityAt: '2027-01-10T09:29:00Z' }),
      t('b', { channel: 'in_app', counterpartName: null, awaitingReply: true, lastActivityAt: '2027-01-10T09:12:00Z' }),
      t('c', { source: 'contact_form', lastActivityAt: '2027-01-10T08:40:00Z', awaitingReply: true }),
      t('d', { status: 'closed', lastActivityAt: '2027-01-09T08:00:00Z' }),
    ],
    [
      { id: 'k', memberName: 'Person k', serviceName: 'Cut and color', startsAt: '2027-01-15T18:00:00Z', past: false },
      { id: 'old', memberName: 'Person o', serviceName: null, startsAt: '2027-01-01T18:00:00Z', past: true },
    ],
  )

  it('puts every source in one list with its chip, newest first', () => {
    expect(rows.map((r) => r.key)).toEqual(['t-a', 't-b', 't-c', 'b-k'])
    expect(rows.map((r) => MESSAGE_KIND_LABEL[r.kind])).toEqual(['Email reply', 'Site chat', 'Contact form', 'Booking'])
    expect(rows[1].name).toBe('Website visitor')
    expect(rows[0].href).toBe('/spaces/cedar/crm/conversations?id=a')
    expect(rows[3].line).toBe('Booked. Cut and color')
  })

  it('filters by waiting, email, chat and bookings', () => {
    expect(filterMessages(rows, 'all').map((r) => r.key)).toEqual(['t-a', 't-b', 't-c'])
    expect(filterMessages(rows, 'waiting')).toHaveLength(3)
    expect(filterMessages(rows, 'email').map((r) => r.key)).toEqual(['t-a', 't-c'])
    expect(filterMessages(rows, 'chat').map((r) => r.key)).toEqual(['t-b'])
    expect(filterMessages(rows, 'bookings').map((r) => r.key)).toEqual(['b-k'])
  })

  it('says how many wait, or that nothing does', () => {
    expect(waitingLine(rows)).toBe('3 waiting for you')
    expect(waitingLine([])).toBe('Nothing waiting')
    expect(threadKind({ channel: 'email', source: 'concierge' })).toBe('question')
  })
})

describe('Messages in the Email app (EMAIL-219)', () => {
  it('opens a thread in the app when asked', () => {
    const rows = buildMessageRows('/x', '/y', [t('a')], [], (id) => `/spaces/cedar/email/messages/${id}`)
    expect(rows[0].href).toBe('/spaces/cedar/email/messages/a')
  })
})
