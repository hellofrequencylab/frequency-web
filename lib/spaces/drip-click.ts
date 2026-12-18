// READING A DRIP CLICK BACK (EMAIL-127). A personal drip step's links go out as /q short links (lib/spaces/drip-links.ts,
// tags and titles from lib/spaces/drip-merge.ts). The /q door and FlowWeb's outcomes read one back with these.
// PURE and import-free on purpose: the /q route handler loads it on every scan.

const DRIP_TAG_RE = /^outreach-[a-z0-9]{1,8}$/
const DRIP_TITLE_RE = /^Outreach ([0-9a-f-]{36}) step (\d{1,3}) (claim|call)$/i

/** Is this source tag a personal drip step's short link (dripLinkSourceTag)? */
export function isDripLinkSourceTag(tag: string | null | undefined): boolean {
  return typeof tag === 'string' && DRIP_TAG_RE.test(tag)
}

/** The enrollment, step and link a drip short link's title names (dripLinkTitle), or null. */
export function parseDripLinkTitle(title: string | null | undefined): { enrollmentId: string; stepOrder: number; link: 'claim' | 'call' } | null {
  const m = typeof title === 'string' ? DRIP_TITLE_RE.exec(title.trim()) : null
  if (!m) return null
  return { enrollmentId: m[1].toLowerCase(), stepOrder: Number(m[2]), link: m[3].toLowerCase() as 'claim' | 'call' }
}

/** A drip link is minted at send time, so its created_at IS the send time. Mail security scanners (Microsoft
 *  Defender and friends) open every link within a couple of minutes of delivery with a browser user agent; a
 *  person rarely does. A click inside this window is counted as a scanner, never as a person. */
export const MAIL_SCANNER_WINDOW_MS = 120_000

/** True when a click on a drip link landed inside the scanner window after the send. An unreadable time is not a
 *  scanner (a person is never dropped for a bad clock read). */
export function isLikelyMailScannerClick(sentAt: string | null | undefined, clickedAt: number | string): boolean {
  const sent = sentAt ? Date.parse(sentAt) : Number.NaN
  const clicked = typeof clickedAt === 'number' ? clickedAt : Date.parse(clickedAt)
  if (!Number.isFinite(sent) || !Number.isFinite(clicked)) return false
  const gap = clicked - sent
  // A small negative gap is clock skew between the database and this server, still a click on arrival.
  return gap > -MAIL_SCANNER_WINDOW_MS && gap < MAIL_SCANNER_WINDOW_MS
}
