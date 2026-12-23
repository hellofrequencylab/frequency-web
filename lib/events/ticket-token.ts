// The shape of a ticket pass token, with no key and no Node import, so the door scanner can tell a ticket
// from a stray code while the phone is offline. Only the server can tell a genuine one (./ticket-pass.ts).

export const TICKET_TOKEN = /^([rt])([0-9a-f]{32})\.([A-Za-z0-9_-]{22})$/

/**
 * Pull the token out of whatever the scanner read: the full ticket URL (any host, since a preview
 * deploy scans production passes), a bare path, or the bare token typed in by hand.
 */
export function tokenFromScan(raw: string): string | null {
  const text = (raw ?? '').trim()
  if (!text) return null
  if (TICKET_TOKEN.test(text)) return text
  const m = /\/ticket\/([rt][0-9a-f]{32}\.[A-Za-z0-9_-]{22})(?:[/?#]|$)/.exec(text)
  return m ? m[1] : null
}
