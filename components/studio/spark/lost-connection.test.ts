import { describe, expect, it, vi } from 'vitest'
import { CONNECTION_LOST, tellConnectionLost } from './lost-connection'

describe('tellConnectionLost (LIVE-4797)', () => {
  it.each(['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'An unexpected response was received from the server.'])(
    'explains "%s" and carries on',
    async (message) => {
      const tell = vi.fn()
      await expect(Promise.reject(new TypeError(message)).catch(tellConnectionLost(tell))).resolves.toBeUndefined()
      expect(tell).toHaveBeenCalledWith(CONNECTION_LOST)
    },
  )

  it('lets a redirect or a real bug through', async () => {
    const tell = vi.fn()
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;push;/practices/1/edit;307;' })
    await expect(Promise.reject(redirect).catch(tellConnectionLost(tell))).rejects.toBe(redirect)
    await expect(Promise.reject(new TypeError('x is undefined')).catch(tellConnectionLost(tell))).rejects.toThrow('x is undefined')
    expect(tell).not.toHaveBeenCalled()
  })
})
