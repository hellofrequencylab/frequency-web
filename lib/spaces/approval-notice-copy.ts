// WAITING FOR YOUR OK, THE NOTICE COPY (EMAIL-141, design screen S4). Pure and client-safe. When Autopilot (or any
// ask-first sequence) starts holding emails, the Space owner hears about it once per pass on their phone and bell,
// instead of finding out only when they open the Automation page. One email names who it is for; several are one
// notice, so twenty RSVPs never become twenty buzzes.

export interface WaitingEmail {
  subject: string
  to: string
  /** The held enrollment, so a single-email notice can carry Send (EMAIL-142). */
  enrollmentId?: string
}

/** A step subject without its merge fields ({{first_name}} and the like), trimmed and kept short. Pure. */
export function cleanSubject(subject: string): string {
  const s = subject.replace(/\{\{[^}]*\}\}/g, '').replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/,([.!?])/g, '$1').trim().replace(/,$/, '')
  return s.length > 80 ? `${s.slice(0, 79).trimEnd()}…` : s
}

/** The push title and body for the emails a pass just started holding. Null when there are none. Pure. */
export function approvalNoticeCopy(spaceName: string, waiting: readonly WaitingEmail[]): { title: string; body: string } | null {
  if (waiting.length === 0) return null
  const name = spaceName.trim() || 'your Space'
  if (waiting.length === 1) {
    // The lock screen shows the subject, never the address: a phone face is not private.
    const subject = cleanSubject(waiting[0].subject)
    return { title: `${name}: one email to OK`, body: `${subject ? `"${subject}"` : 'An email'} is ready. Send it, or read it first.` }
  }
  return { title: `${name}: ${waiting.length} emails to OK`, body: `${waiting.length} emails are ready. Open them to send or skip each one.` }
}

/** The bell sentence for the same news. Pure. */
export function approvalBellBody(waiting: readonly WaitingEmail[]): string {
  return waiting.length === 1
    ? `An email to ${waiting[0].to} is waiting for your OK.`
    : `${waiting.length} emails are waiting for your OK.`
}
