// What a tag write left behind, judged from the board's reply (frequency.write_tag, PROTOCOL.md §3).
// The board writes the link, reads the tag back and reports what the tag now holds as `uri`. The console
// used to show "written" on any reply at all. Pure helpers, so the rules are testable without a board:
//   • the read-back must be the link that was sent, or the tag is not trusted and nothing is recorded;
//   • a card minted for a write is only thrown away when it is certain no chip holds it.
// A simulator can exercise these rules. It is never evidence that a real board reads back correctly.

import type { TagWritten } from './types'

/** `verified`: the tag holds exactly the link that was sent. `mismatch`: the board read back something
 *  else. `unverified`: the reply carried no read-back, so the write is neither confirmed nor refuted. */
type WriteCheck = 'verified' | 'mismatch' | 'unverified'

/** A link without its scheme. An NFC URI record stores `https://` as one prefix byte, and a board may
 *  report the link with or without it; everything after it must match byte for byte. */
function bare(link: string): string {
  return link.trim().replace(/^https?:\/\//i, '')
}

/** Compare the board's read-back with the link the page sent. `written` (host and path, no query string)
 *  is the board's own note of the request, so it can show a wrong tag but never confirms a right one. */
export function checkWritten(sent: string, tag: Pick<TagWritten, 'uri' | 'written'>): WriteCheck {
  const want = bare(sent)
  const uri = typeof tag.uri === 'string' ? tag.uri.trim() : ''
  if (uri) return bare(uri) === want ? 'verified' : 'mismatch'
  const noted = typeof tag.written === 'string' ? tag.written.trim() : ''
  if (noted && bare(noted).split('?')[0] !== want.split('?')[0]) return 'mismatch'
  return 'unverified'
}

/** How a card write attempt ended: the board answered (`check`), it refused for certain (`failed`: no
 *  card in time, wrong chip, write failed), or nobody knows (`unknown`: cable pulled, no reply). */
type CardAttempt = { end: 'answered'; check: WriteCheck } | { end: 'failed' } | { end: 'unknown' }

/**
 * What to do with the card that was minted for a write.
 *   • `bind`: lock the chip to the card. The tag holds the link, or the board gave no read-back to doubt.
 *   • `discard`: delete the mint. Only when this mint has never been near a chip that might hold it.
 *   • `keep`: leave the mint alone and offer the same card again. Its link may already be on a chip
 *     (this attempt's outcome is unknown, the read-back disagreed, or an earlier attempt was unknown),
 *     so deleting it could kill a card that works.
 * `uncertainBefore` is true when an earlier attempt with this same mint ended `keep`.
 */
export function cardAfterWrite(attempt: CardAttempt, uncertainBefore: boolean): 'bind' | 'discard' | 'keep' {
  if (attempt.end === 'answered') return attempt.check === 'mismatch' ? 'keep' : 'bind'
  if (attempt.end === 'unknown') return 'keep'
  return uncertainBefore ? 'keep' : 'discard'
}
