import { describe, expect, it, vi } from 'vitest'
import type { ClaimStopState } from '@/app/(main)/hunts/[slug]/play/actions'
import { NO_SIGNAL_MESSAGE, withSignalRecovery } from './claim-signal'

// MOCKED: the server action is a stand-in. A real dropped connection on a phone is a pending physical check.
const idle: ClaimStopState = { status: 'idle', message: '' }
const form = new FormData()

describe('withSignalRecovery', () => {
  it('passes the server answer through untouched', async () => {
    const answer: ClaimStopState = { status: 'credited', message: 'Stop confirmed.' }
    const action = vi.fn().mockResolvedValue(answer)
    expect(await withSignalRecovery(action)(idle, form)).toBe(answer)
    expect(action).toHaveBeenCalledWith(idle, form)
  })

  it('turns a call that never reached the server into a plain state, and says a retry is safe', async () => {
    const out = await withSignalRecovery(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))(idle, form)
    expect(out).toEqual({ status: 'error', message: NO_SIGNAL_MESSAGE })
    expect(NO_SIGNAL_MESSAGE).toMatch(/Try again/)
    expect(NO_SIGNAL_MESSAGE).toMatch(/never counts a stop twice/)
    expect(NO_SIGNAL_MESSAGE).not.toMatch(/—|error|failed/i)
  })

  it('keeps the answer field of a Mystery stop open across a lost signal', async () => {
    const asked: ClaimStopState = { status: 'error', message: 'This stop asks a question.', askAnswer: true }
    expect(await withSignalRecovery(vi.fn().mockRejectedValue(new Error('offline')))(asked, form)).toMatchObject({ askAnswer: true })
  })

  it('then lets the retry through: lost, then answered', async () => {
    const action = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ status: 'already_credited', message: 'You already confirmed this stop.' })
    const guarded = withSignalRecovery(action)
    const lost = await guarded(idle, form)
    expect(lost.status).toBe('error')
    expect((await guarded(lost, form)).status).toBe('already_credited')
  })

  it("does not swallow the framework's own redirect", async () => {
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/sign-in;307;' })
    await expect(withSignalRecovery(vi.fn().mockRejectedValue(redirect))(idle, form)).rejects.toBe(redirect)
  })
})
