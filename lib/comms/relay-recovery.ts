import { keepInquiry, releaseInquiry } from './relay-receipts'
import { enqueue } from '@/lib/queue/outbox'
import { TerminalQueueError } from '@/lib/queue/terminal-error'
import { intakeGuestInquiry, intakeRelayInquiry, type GuestInquiry } from './relay-inquiry'

export const RELAY_ASSIGNMENT_KIND = 'relay_concierge_assignment'
type Question = Omit<Parameters<typeof intakeRelayInquiry>[0], 'source'>

// Only the authenticated server resolves the tenant and captured contact. On an ambiguous
// result, replay the same inquiry key. The assignment RPC is atomic and compares the original
// address and body. Do not replay lead capture, consent, sales automation or email.
export async function assignConciergeQuestion(input: Question) {
  const saved = await keepInquiry(input)
  if (await intakeRelayInquiry({ ...input, source: 'concierge' })) {
    if (saved) await releaseInquiry(input)
    return
  }
  try {
    // Like queued mail, the failed submission stays in the service-only outbox. Do not
    // copy its contents into member-readable touchpoints, job keys or errors.
    await enqueue(RELAY_ASSIGNMENT_KIND, { ...input }, {
      dedupeKey: [RELAY_ASSIGNMENT_KIND, input.spaceId, input.contactId, input.inquiryId.toLowerCase()].join(':'),
      maxAttempts: 8,
    })
    if (saved) await releaseInquiry(input)
  } catch {
    // Owner notification still runs, even if the database itself is unavailable.
    console.error('[relay] Could not queue a captured inquiry for assignment', { spaceId: input.spaceId })
  }
}

/**
 * A question that arrived when the Space's contact allowance was full. It goes to Relay with no contact, and
 * waits in the outbox when that fails, so it is neither lost nor shown twice. Never throws: the owner's email
 * still goes.
 */
export async function assignGuestQuestion(input: GuestInquiry): Promise<void> {
  if (await intakeGuestInquiry(input)) return
  try {
    await enqueue(RELAY_ASSIGNMENT_KIND, { ...input, guest: true }, {
      dedupeKey: [RELAY_ASSIGNMENT_KIND, 'guest', input.spaceId, input.inquiryId.toLowerCase()].join(':'),
      maxAttempts: 8,
    })
  } catch {
    console.error('[relay] Could not queue a question that has no contact', { spaceId: input.spaceId })
  }
}

async function runGuestAssignment(payload: Record<string, unknown>): Promise<void> {
  const { spaceId, inquiryId, email, question, source, name } = payload
  if (typeof spaceId !== 'string' || !spaceId || typeof inquiryId !== 'string' || !inquiryId ||
      typeof email !== 'string' || !email.trim() || typeof question !== 'string' || !question.trim() ||
      question.length > 4000 || (source !== 'contact_form' && source !== 'concierge')) {
    throw new TerminalQueueError('Invalid Relay assignment')
  }
  const id = await intakeGuestInquiry({
    spaceId, inquiryId, email, question, source, name: typeof name === 'string' ? name : null,
  })
  if (!id) throw new Error('Relay assignment could not be confirmed')
}

export async function runRelayAssignment(payload: Record<string, unknown>): Promise<void> {
  if (payload.guest === true) return runGuestAssignment(payload)
  const { spaceId, contactId, inquiryId, email, question } = payload
  if (typeof spaceId !== 'string' || !spaceId || typeof contactId !== 'string' || !contactId ||
      typeof inquiryId !== 'string' || !inquiryId || typeof email !== 'string' || !email.trim() ||
      typeof question !== 'string' || !question.trim() || question.length > 4000) {
    throw new TerminalQueueError('Invalid Relay assignment')
  }
  if (!process.env.CONCIERGE_SPACE_IDS?.split(',').some(id => id.trim() === spaceId)) {
    throw new TerminalQueueError('Relay assignment requires pilot review')
  }
  // Revalidates the active Space, owner and contact address on every attempt. A null return
  // must be retried or surfaced as a dead letter, never recorded as a successful assignment.
  const id = await intakeRelayInquiry({ spaceId, contactId, inquiryId, email, question, source: 'concierge' })
  if (!id) throw new Error('Relay assignment could not be confirmed')
}
