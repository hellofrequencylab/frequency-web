// A SPACE'S SENDING HEALTH IN ONE LINE (EMAIL-206, moved from the retired Email page's deliverability panel). Pure:
// the Email app's Results draws it. Spam complaints above 0.1% are the line inboxes watch; the Space email policy
// (/space-email-policy) states the same number.

/** The 0.1% complaint ceiling (a fraction). Above it, Results warns. */
export const COMPLAINT_CEILING = 0.001

/** A fraction in [0,1] as a trimmed percentage: 0.0123 is "1.23%", 0 is "0%". */
export function pct(fraction: number): string {
  const p = fraction * 100
  if (p === 0) return '0%'
  return `${parseFloat(p.toFixed(2))}%`
}

export interface SendingHealth {
  line: string
  warn: boolean
}

/** The health line for a Space's send stats, or null before anything was sent. */
export function sendingHealth(s: { sent: number; delivered: number; bounced: number; complained: number; bounceRate: number; complaintRate: number }): SendingHealth | null {
  if (!s.sent) return null
  const counts = `${s.sent.toLocaleString('en-US')} sent, ${s.delivered.toLocaleString('en-US')} delivered, ${s.bounced.toLocaleString('en-US')} bounced, ${s.complained.toLocaleString('en-US')} marked as spam.`
  if (s.complaintRate > COMPLAINT_CEILING) {
    return { warn: true, line: `Spam complaints are at ${pct(s.complaintRate)}, above the 0.1% mark inboxes watch. Slow down, send only to people who asked, and clear the opt-outs in Settings. ${counts}` }
  }
  return { warn: false, line: `Spam complaints are at ${pct(s.complaintRate)}, under the 0.1% mark inboxes watch. Bounces are at ${pct(s.bounceRate)}. ${counts}` }
}
