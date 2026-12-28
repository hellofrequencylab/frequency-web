import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// The Sent provider call (LIVE-4951). Network-free: fetch is stubbed.
//   1. No key -> null, no call (fail-closed).
//   2. One POST to /v3/messages with x-api-key, the Idempotency-Key, and ONE channel:
//      ["sms"] by default, ["sent"] (auto-detect, WhatsApp first) with SENT_WHATSAPP_ENABLED.
//   3. A provider error throws so the outbox retries.

import { sendViaSent } from './sent'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  process.env.SENT_API_KEY = 'key_test'
  delete process.env.SENT_WHATSAPP_ENABLED
})
afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.SENT_API_KEY
})

function accepted() {
  return new Response(JSON.stringify({ data: { status: 'QUEUED', recipients: [{ message_id: 'm-1', to: '+15555550123' }] } }), { status: 202 })
}

describe('sendViaSent', () => {
  it('does nothing without a key', async () => {
    delete process.env.SENT_API_KEY
    expect(await sendViaSent({ to: '+15555550123', body: 'hi' })).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends plain SMS by default and returns the message id', async () => {
    fetchMock.mockResolvedValue(accepted())
    const id = await sendViaSent({ to: '+15555550123', body: 'hi', idempotencyKey: 'job-1' })
    expect(id).toBe('m-1')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.sent.dm/v3/messages')
    expect(init.headers['x-api-key']).toBe('key_test')
    expect(init.headers['idempotency-key']).toBe('job-1')
    expect(JSON.parse(init.body)).toEqual({ to: ['+15555550123'], text: 'hi', channel: ['sms'] })
  })

  it('lets Sent pick WhatsApp first when the WhatsApp switch is on', async () => {
    process.env.SENT_WHATSAPP_ENABLED = '1'
    fetchMock.mockResolvedValue(accepted())
    await sendViaSent({ to: '+15555550123', body: 'hi' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).channel).toEqual(['sent'])
  })

  it('throws on a provider error so the outbox retries', async () => {
    fetchMock.mockResolvedValue(new Response('nope', { status: 500 }))
    await expect(sendViaSent({ to: '+15555550123', body: 'hi' })).rejects.toThrow(/Sent send failed \(500\)/)
  })
})
