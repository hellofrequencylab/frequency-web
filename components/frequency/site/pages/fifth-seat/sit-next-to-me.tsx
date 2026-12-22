import 'server-only'

// A HOLDER'S OWN LINK (LIVE-4601): the link as text, two buttons, and the same link as a code a phone
// camera can read, for showing someone in person.
//
// The link earns its holder nothing, and the card says so. Nothing here counts a copy, a share or a scan:
// the code holds the plain link itself, not a redirect and not a short link, so no server sees it being read.
//
// Server Component, and it stays one: the code is drawn on the server so the library that draws it is never
// sent to a browser. Only the two buttons need a browser, and they live in invite-actions.tsx.

import { renderStyledQrSvg } from '@/lib/qr/render-styled'
import { DEFAULT_STYLE, type QrStyle } from '@/lib/qr/style'
import { safeImageSrc } from '@/lib/safe-image-src'
import { InviteActions } from './invite-actions'

/** The side of the code in CSS pixels, before the page's own styles size it. */
const CODE_SIZE = 240

// Plain squares with nothing in the middle: the easiest code for one phone to read off another. The two
// colours are the repo's standard dark on white, so it reads on a dark page too, and the quiet border is the
// full four modules a reader expects, so the code scans whatever the box around it adds.
const PLAIN_CODE: QrStyle = { ...DEFAULT_STYLE, logo: null, moduleShape: 'square', eyeShape: 'square', pupilShape: 'square', margin: 4 }

/** The link as a picture, or null when it could not be drawn. The card still shows the link as text. */
function codeImage(url: string): string | null {
  try {
    const src = safeImageSrc(`data:image/svg+xml,${encodeURIComponent(renderStyledQrSvg(url, PLAIN_CODE, CODE_SIZE))}`)
    if (!src) throw new Error('the drawing is not an image this site allows')
    return src
  } catch (error) {
    console.error('[fifth-seat] no code drawn for a personal link:', error instanceof Error ? error.message : error)
    return null
  }
}

/** A holder's own "Sit next to me" link and its code.
 *  `live` is false while reservations are closed and the holder is not staff: the link works from opening day. */
export function SitNextToMe({ url, live }: { url: string; live: boolean }) {
  const code = codeImage(url)
  return (
    <div className="fst-card">
      <h2 className="fst-card-title">Sit next to me</h2>
      <p className="fst-card-note">This is your own link. Send it to the people you want sitting next to you.</p>
      {!live && (
        <p className="fst-card-note">
          <strong>Your link is not working yet.</strong> It starts working on the day reservations open to everyone.
        </p>
      )}
      <p className="fst-link" translate="no">
        {url}
      </p>
      <InviteActions url={url} />
      {code && (
        <>
          <div className="fst-qr">
            {/* eslint-disable-next-line @next/next/no-img-element -- drawn on the server and carried inline: there is no file for the image optimizer to fetch */}
            <img src={code} alt="A code that opens your link when a phone camera reads it." width={CODE_SIZE} height={CODE_SIZE} />
          </div>
          <p className="fst-card-note">In person, show this code. A phone camera reads it and opens your link.</p>
        </>
      )}
      <p className="fst-card-note">The link shows who sat next to whom, and it earns nobody anything. No points, no prizes.</p>
    </div>
  )
}
