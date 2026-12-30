import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseSaleEvent, queryNmi, refundCardSale, saleWithToken, verifyNmiSignature } from './nmi'

const sign = (key: string, nonce: string, body: string) =>
  `t=${nonce},s=${createHmac('sha256', key).update(`${nonce}.${body}`).digest('hex')}`

describe('NMI webhook signature (LIVE-4984)', () => {
  const key = 'signing-key-abcdef0123456789'
  const body = '{"event_type":"transaction.sale.success"}'

  it('accepts HMAC-SHA256(signing key, "<nonce>.<raw body>")', () => {
    expect(verifyNmiSignature(key, body, sign(key, 'n0nce', body))).toBe(true)
  })

  it('refuses another key, an edited body, a missing header or a malformed one', () => {
    expect(verifyNmiSignature('another-key-0123456789', body, sign(key, 'n0nce', body))).toBe(false)
    expect(verifyNmiSignature(key, body + ' ', sign(key, 'n0nce', body))).toBe(false)
    expect(verifyNmiSignature(key, body, null)).toBe(false)
    expect(verifyNmiSignature(key, body, 's=abc')).toBe(false)
    expect(verifyNmiSignature('', body, sign('', 'n0nce', body))).toBe(false)
  })
})

describe('NMI sale event', () => {
  it('reads the transaction, the order and the amount from a sale success', () => {
    expect(parseSaleEvent({
      event_type: 'transaction.sale.success',
      event_body: { transaction_id: '10001', order_id: 'abc', action: { amount: '42.50' } },
    })).toEqual({ transactionId: '10001', orderId: 'abc', amountCents: 4250 })
  })

  it('ignores every other event', () => {
    expect(parseSaleEvent({ event_type: 'transaction.refund.success', event_body: { transaction_id: '1', order_id: 'a' } })).toBeNull()
    expect(parseSaleEvent(null)).toBeNull()
  })
})

describe('NMI sale', () => {
  afterEach(() => vi.unstubAllGlobals())
  const input = { amountCents: 4250, currency: 'usd', orderId: 'order-1', paymentToken: 'tok-123456', email: null }

  it('sends a sale with the token and the order id, and reads an approval', async () => {
    const fetchMock = vi.fn(async () => new Response('response=1&responsetext=SUCCESS&transactionid=1234567'))
    vi.stubGlobal('fetch', fetchMock)
    expect(await saleWithToken('sec-key', input)).toEqual({ kind: 'approved', transactionId: '1234567' })
    const sent = new URLSearchParams(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    expect(sent.get('type')).toBe('sale')
    expect(sent.get('amount')).toBe('42.50')
    expect(sent.get('payment_token')).toBe('tok-123456')
    expect(sent.get('orderid')).toBe('order-1')
  })

  it('a decline carries a plain reason; anything unreadable is unknown, never declined', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('response=2&responsetext=DECLINE <b>x</b>&transactionid=1')))
    expect(await saleWithToken('k', input)).toEqual({ kind: 'declined', message: 'DECLINE b x b' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('response=3&responsetext=Gateway error')))
    expect(await saleWithToken('k', input)).toEqual({ kind: 'unknown' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('garbage')))
    expect(await saleWithToken('k', input)).toEqual({ kind: 'unknown' })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout') }))
    expect(await saleWithToken('k', input)).toEqual({ kind: 'unknown' })
  })
})

describe('NMI refund (LIVE-4986)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('refunds a settled sale, and voids one NMI will not refund yet', async () => {
    const types: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: { body: string }) => {
      const type = new URLSearchParams(init.body).get('type') ?? ''
      types.push(type)
      return new Response(type === 'refund' ? 'response=2&responsetext=Not settled' : 'response=1&transactionid=777777', { status: 200 })
    }))
    expect(await refundCardSale('sk', '123456', 4200)).toEqual({ kind: 'approved', transactionId: '777777' })
    expect(types).toEqual(['refund', 'void'])
  })

  it('never voids after an answer it could not read', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 502 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await refundCardSale('sk', '123456', 4200)).toEqual({ kind: 'unknown' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('queryNmi (LIVE-4994)', () => {
  it('reads each transaction, its condition and its actions', async () => {
    const xml = '<?xml version="1.0"?><nm_response><transaction><transaction_id>123456</transaction_id><order_id>o-1</order_id><condition>complete</condition><action><amount>42.00</amount><action_type>sale</action_type><success>1</success></action><action><amount>42.00</amount><action_type>refund</action_type><success>1</success></action></transaction></nm_response>'
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(xml, { status: 200 }))
    const list = await queryNmi('sk', { orderId: 'o-1' })
    expect(list).toEqual([{ transactionId: '123456', orderId: 'o-1', condition: 'complete', actions: [{ type: 'sale', success: true, amountCents: 4200 }, { type: 'refund', success: true, amountCents: 4200 }] }])
    spy.mockResolvedValue(new Response('oops', { status: 502 }))
    expect(await queryNmi('sk', { orderId: 'o-1' })).toBeNull()
    spy.mockRestore()
  })
})
