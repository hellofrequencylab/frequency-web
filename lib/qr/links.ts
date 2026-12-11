// The canonical destinations our QR codes encode. Pure string builders — no
// `qrcode` import here, so this stays trivially unit-testable and safe to use on
// both the server and (if ever needed) the client.
//
// Every code is DYNAMIC by construction: the printed image only ever encodes a
// stable Frequency URL (a node id, a member handle). What that URL *does* —
// reward, offer, validity window, retire — is edited in the backend with no
// reprint. That indirection is the whole point of routing scans through us.

import { SITE_URL } from '@/lib/site'
import { SHORT_LINK_HOST, SHORT_LINK_ORIGIN } from '@/lib/sites/host'

/** Absolute URL a physical-node QR/NFC encodes — the capture landing page
 *  (`app/(main)/n/[nodeId]`) that runs the verified earn pipeline. The signed code
 *  rides along as `?s=` so a forged URL (from just the node id) can't claim it.
 *  Surfaces build it through signedNodeUrl (lib/qr/node-code.ts), never by hand. */
export function nodeUrl(nodeId: string, secret?: string | null): string {
  const base = `${SITE_URL}/n/${nodeId}`
  return secret ? `${base}?s=${encodeURIComponent(secret)}` : base
}

/** Absolute URL a member's personal "connect" code points at — their public
 *  profile (`app/(main)/people/[handle]`), where a scanner can friend/message.
 *  Still used for the in-app profile link; the SCANNABLE connect code now lands on
 *  the home splash instead. */
export function connectUrl(handle: string): string {
  return `${SITE_URL}/people/${handle}`
}

/** True when this deployment is production Frequency, the only one the short domain answers for. A
 *  preview or a local run keeps `<its origin>/q/<slug>`, so a link made there opens there. */
function onProductionOrigin(): boolean {
  return SITE_URL === 'https://frequencylocal.com'
}

/** Absolute short link a managed dynamic code encodes — the retargetable resolver
 *  (`app/q/[slug]`) that logs the scan then redirects to the code's destination. In production it is
 *  `https://frequ.co/<slug>` (LIVE-1961), which hops to `/q/<slug>` on Frequency; every older
 *  `frequencylocal.com/q/<slug>` link keeps working. */
export function shortLinkUrl(slug: string): string {
  return onProductionOrigin() ? `${SHORT_LINK_ORIGIN}/${slug}` : `${SITE_URL}/q/${slug}`
}

/** Absolute `/q/<slug>` link on the app origin, never frequ.co. An NFC tag written by CyberUnicorn
 *  carries this: the CUSK firmware only writes frequencylocal.com /n/, /q/ or /c/ links, so a frequ.co
 *  link is refused at the device ("not a Frequency /n/, /q/ or /c/ link"). */
export function appShortLinkUrl(slug: string): string {
  return `${SITE_URL}/q/${slug}`
}

/** True when `text` is one of our own links (absolute apex URL, a frequ.co short link, or a
 *  root-relative path). The QR endpoint refuses anything else, so it can't be used as an open
 *  generator for arbitrary third-party content. */
export function isSiteLink(text: string): boolean {
  return text.startsWith('/') || text.startsWith(`${SITE_URL}/`) || text.startsWith(`https://${SHORT_LINK_HOST}/`)
}

/** Resolve a same-site `text` (absolute or root-relative) to an absolute URL. */
export function toAbsoluteSiteUrl(text: string): string {
  return text.startsWith('/') ? `${SITE_URL}${text}` : text
}

/** The scan medium a code's URL is tagged with. 'qr' is the default (a printed
 *  code) and carries no marker; 'nfc' appends `?m=nfc` so the `/q` resolver and the
 *  `/n` check-in page can attribute the tap. Used when writing a tag: the same code,
 *  channel-stamped. */
type ScanMedium = 'qr' | 'nfc'

/** Read the `m` marker off a scanned URL. Anything but `nfc` is a printed code. */
export function readScanMedium(raw: string | null | undefined): ScanMedium {
  return raw === 'nfc' ? 'nfc' : 'qr'
}

/** Stamp a code URL with its scan medium for attribution. NFC tags encode the
 *  result so a tap records `medium='nfc'`; QR returns the URL unchanged. */
export function withMedium(url: string, medium: ScanMedium): string {
  if (medium !== 'nfc') return url
  return `${url}${url.includes('?') ? '&' : '?'}m=nfc`
}
