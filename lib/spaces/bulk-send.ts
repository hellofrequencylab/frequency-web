// WHEN A "1:1" SEND IS REALLY A BULK SEND (EMAIL-073). Message Member can send one designed email to up to 500
// contacts as separate conversations. One to a handful of people is a personal note. The same email to a list is a
// campaign whatever lane carries it, so past this many recipients it is held to the campaign rules: only people who
// said yes to marketing get it, and every copy carries the one-click unsubscribe headers mailbox providers require
// of bulk senders (RFC 8058). PURE and client-safe: the composer reads the same number to warn before the send.

/** The most recipients a send may have and still be treated as personal 1:1 notes. */
export const PERSONAL_SEND_MAX = 5

/** Is a send to this many people bulk mail? */
export function isBulkSend(recipientCount: number): boolean {
  return recipientCount > PERSONAL_SEND_MAX
}
