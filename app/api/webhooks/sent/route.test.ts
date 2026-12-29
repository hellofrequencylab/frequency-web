import { describe, it, expect, beforeEach, vi } from 'vitest'

// The Sent webhook (LIVE-4951), the Sent twin of the Twilio route. Locked here, network-free:
//   1. A bad signature, or no secret, is a 401 and touches nothing.
//   2. contact.opt_out and a STOP keyword record a global stop; START lifts it.
//   3. Delivery status and other inbound text only ack.

const H = vi.hoisted(() => ({
  verified: true,
  stops: [] as { phone?: string | null; source?: string }[],
  starts: [] as { phone: string; source?: string }[],
}))

vi.mock('@/lib/webhook-verify', () => ({
  verifySentSignature: () => H.verified,
}))
vi.mock('@/lib/crm/contact-consent', () => ({
  recordGlobalStop: async (input: { phone?: string | null; source?: string }) => {
    H.stops.push(input)
    return { emailStopped: false, smsProfilesStopped: 1 }
  },
  recordSmsRestart: async (input: { phone: string; source?: string }) => {
    H.starts.push(input)
    return 1
  },
}))

import { POST } from './route'

function post(event: string, payload: Record<string, unknown>) {
  return new Request('https://frequencylocal.com/api/webhooks/sent', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'webhook-id': 'msg_1',
      'webhook-timestamp': String(Math.floor(Date.now() / 1000)),
      'webhook-signature': 'v1,sig',
    },
    body: JSON.stringify({ field: event.split('.')[0], event, timestamp: new Date().toISOString(), payload }),
  })
}

beforeEach(() => {
  H.verified = true
  H.stops = []
  H.starts = []
  process.env.SENT_WEBHOOK_SECRET = 'whsec_dGVzdA=='
})

describe('Sent webhook', () => {
  it('rejects a bad signature before touching anything', async () => {
    H.verified = false
    const res = await POST(post('contact.opt_out', { from: '+15555550123' }))
    expect(res.status).toBe(401)
    expect(H.stops).toHaveLength(0)
  })

  it('rejects every request when no secret is set (fail-closed)', async () => {
    delete process.env.SENT_WEBHOOK_SECRET
    const res = await POST(post('contact.opt_out', { from: '+15555550123' }))
    expect(res.status).toBe(401)
  })

  it('contact.opt_out records a global stop on the contact phone', async () => {
    const res = await POST(post('contact.opt_out', { from: '+15555550123', to: '+18885550000', opt_out: true }))
    expect(res.status).toBe(200)
    expect(res.headers.get('x-frequency-handled')).toBe('stop')
    expect(H.stops).toEqual([{ phone: '+15555550123', reason: 'stop_reply', source: 'sms_webhook' }])
  })

  it('a STOP keyword on an inbound message records a global stop', async () => {
    await POST(post('message.received', { inbound_number: '+15555550123', text: ' Stop ', channel: 'whatsapp' }))
    expect(H.stops).toEqual([{ phone: '+15555550123', reason: 'stop_reply', source: 'sms_webhook' }])
  })

  it('START lifts the stop on the ledger', async () => {
    const res = await POST(post('message.received', { inbound_number: '+15555550123', text: 'START' }))
    expect(res.headers.get('x-frequency-handled')).toBe('start')
    expect(H.starts).toEqual([{ phone: '+15555550123', source: 'sms_webhook' }])
    expect(H.stops).toHaveLength(0)
  })

  it('delivery status and ordinary replies only ack', async () => {
    const status = await POST(post('message.delivered', { message_id: 'm1', message_status: 'DELIVERED' }))
    expect(status.headers.get('x-frequency-handled')).toBe('status')
    const reply = await POST(post('message.received', { inbound_number: '+15555550123', text: 'see you there' }))
    expect(reply.headers.get('x-frequency-handled')).toBe('inbound')
    expect(H.stops).toHaveLength(0)
    expect(H.starts).toHaveLength(0)
  })
})
