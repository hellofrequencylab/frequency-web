import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmailPayload } from './email'
const captured = vi.hoisted(() => [] as EmailPayload[])
vi.mock('@/lib/queue/outbox', () => ({ enqueue: async (_kind: string, payload: EmailPayload) => { captured.push(payload) } }))
vi.mock('@/lib/suppression', () => ({ isSuppressed: async () => false }))
vi.mock('@/lib/unsubscribe-tokens', () => ({ buildUnsubscribeUrl: () => 'https://frequencylocal.com/unsubscribe/synthetic' }))
import { sendBookingConfirmationEmail, sendGuestBookingConfirmEmail } from './email'

// LIVE-3887: the Space's booking policy is in the booker's emails: the "Confirm your booking" hold email and the
// confirmation. The owner wrote it, so the owner's work notice does not repeat it.

const policy = 'Cancel 24 hours ahead.\nNo-shows pay <in full>.'
const confirmation = { to: 'synthetic@example.com', recipientName: 'Synthetic', spaceName: 'Shear Karma', serviceName: 'Cut', whenAbsolute: 'A fixture date', durationMinutes: 40, otherPartyName: 'Shear Karma', manageUrl: 'https://shearkarma.frequencylocal.com/manage-booking?token=t', icsBase64: null }
const hold = { to: 'synthetic@example.com', guestName: 'Synthetic', spaceName: 'Shear Karma', serviceName: 'Cut', whenAbsolute: 'A fixture date', durationMinutes: 40, confirmUrl: 'https://shearkarma.frequencylocal.com/confirm-booking?token=t', holdMinutes: 30 }
const last = () => { expect(captured).toHaveLength(1); return captured[0] }
beforeEach(() => { captured.length = 0 })

describe('the booking policy in a booker email (LIVE-3887)', () => {
  it('is in the guest hold email, before they confirm', async () => {
    await sendGuestBookingConfirmEmail({ ...hold, policy })
    const mail = last()
    expect(mail.html).toContain('Booking policy')
    expect(mail.html).toContain('Cancel 24 hours ahead.<br>No-shows pay &lt;in full&gt;.')
    expect(mail.text).toContain('Booking policy:\nCancel 24 hours ahead.\nNo-shows pay <in full>.')
  })

  it("is in the booker's confirmation, and not in the owner's notice", async () => {
    await sendBookingConfirmationEmail({ ...confirmation, audience: 'member', recipientIsGuest: true, policy })
    const booker = last()
    expect(booker.html).toContain('Cancel 24 hours ahead.')
    expect(booker.text).toContain('Booking policy:')
    captured.length = 0
    await sendBookingConfirmationEmail({ ...confirmation, audience: 'owner', policy })
    const owner = last()
    expect(owner.html).not.toContain('Booking policy')
    expect(owner.text).not.toContain('Booking policy')
  })

  it('prints nothing when the Space wrote none', async () => {
    await sendGuestBookingConfirmEmail(hold)
    expect(last().html).not.toContain('Booking policy')
    captured.length = 0
    await sendBookingConfirmationEmail({ ...confirmation, audience: 'member', policy: '  ' })
    expect(last().html).not.toContain('Booking policy')
  })
})
