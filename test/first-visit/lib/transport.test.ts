import { describe, expect, it } from 'vitest'
import { createTransport } from './transport'

/** A tiny server that counts work, once per key when `idempotent`. */
function server(idempotent: boolean) {
  const done: string[] = []
  const transport = createTransport(async (_url, init) => {
    const key = String(init?.body)
    if (!idempotent || !done.includes(key)) done.push(key)
    return new Response(key)
  })
  return { done, transport }
}
const post = (body: string) => ['https://app.example.test/visit', { method: 'POST', body }] as const

describe('interrupted transport', () => {
  it('separates a lost request from a lost reply', async () => {
    const { done, transport } = server(false)
    transport.loseNextRequest()
    await expect(transport.fetch(...post('a'))).rejects.toThrow(/request lost/)
    expect(done).toEqual([])
    transport.loseNextReply()
    await expect(transport.fetch(...post('a'))).rejects.toThrow(/reply lost/)
    expect(done).toEqual(['a'])
    expect(transport.delivered).toHaveLength(1)
  })

  it('shows the double write a retry causes, and that a stable key stops it', async () => {
    for (const [idempotent, writes] of [[false, 2], [true, 1]] as const) {
      const { done, transport } = server(idempotent)
      transport.loseNextReply()
      expect(await transport.sendOrQueue(...post('scan-1'))).toBeNull()
      expect(await transport.replay()).toHaveLength(1)
      expect(done).toHaveLength(writes)
    }
  })
})

describe('offline then replay', () => {
  it('holds requests, replays them in order, and empties the queue', async () => {
    const { done, transport } = server(true)
    transport.goOffline()
    for (const b of ['1', '2', '3']) await transport.sendOrQueue(...post(b))
    expect(transport.queued()).toBe(3)
    expect(await transport.replay()).toEqual([])
    expect(transport.queued()).toBe(3)
    transport.goOnline()
    await transport.replay()
    expect(done).toEqual(['1', '2', '3'])
    expect(transport.queued()).toBe(0)
  })

  it('keeps what is left when the network drops mid-replay', async () => {
    const { done, transport } = server(true)
    transport.goOffline()
    for (const b of ['1', '2']) await transport.sendOrQueue(...post(b))
    transport.goOnline()
    transport.loseNextReply()
    expect(await transport.replay()).toEqual([])
    expect(transport.queued()).toBe(2)
    await transport.replay()
    expect(done).toEqual(['1', '2'])
  })

  it('does not hide a server crash as a network failure', async () => {
    const transport = createTransport(async () => { throw new Error('server bug') })
    await expect(transport.sendOrQueue('https://app.example.test/')).rejects.toThrow('server bug')
    expect(transport.queued()).toBe(0)
  })
})
