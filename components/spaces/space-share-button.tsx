'use client'

import { useMemo, useState } from 'react'
import { QrCode, Link2, Check, ExternalLink, Contact, Send, Download } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { renderStyledQrSvg } from '@/lib/qr/render-styled'
import { DEFAULT_STYLE, withCenterLogo } from '@/lib/qr/style'
import { publicShareUrl } from '@/lib/qr/public-url'
import { useShortShareUrl } from '@/components/share/use-short-share-url'
import { LinkOpensNote } from '@/components/share/link-opens-note'
import {
  inlineQrStyleLogo,
  downloadQrSvgString,
  downloadQrSvgStringAsPng,
} from '@/lib/qr/client-download'
import { cn } from '@/lib/utils'
import { capsLabel } from '@/components/ui/caps-label'

// THE SPACE "Connect" AFFORDANCE (root-cause fix for the reported bug). The Space header used to point
// its QR/Connect button at `/codes` — the VIEWER's personal code hub, which renders the VIEWER's own
// code + avatar. So opening the QR on a business Space ("Justice Massage") showed the scanner's personal
// code, not the Space's. This control encodes the SPACE's OWN public page (`/spaces/<slug>`) and centers
// the SPACE's brand logo (never the viewer's avatar), so a scan lands on the Space and the printed mark
// carries the Space's identity.
//
// ATTRIBUTION: the share url carries the SHARER's own id as `?ref=` (publicShareUrl now attaches a ref on
// any entity share, not just people), so a new visitor who follows the link/scan is credited to whoever
// shared it at signup (proxy drops fq_ref → applyReferralAttribution). Anonymous / self shares are no-ops.
//
// SAVE CONTACT: when the Space offers a vCard, a "Save contact" link points at `/spaces/<slug>/vcard`.
//
// Shown to ANY viewer (this is the public "connect with the business" action). VOICE (CONTENT-VOICE §10):
// plain labels, no narrated feelings, no em/en dashes. Tokens only, no hex.
export function SpaceShareButton({
  slug,
  brandName,
  brandLogoUrl,
  sharerProfileId,
  hasContactCard,
  claimUrl,
  className,
  iconOnly = false,
}: {
  slug: string
  brandName: string
  brandLogoUrl: string | null
  /** The viewer's profile id — rides the share url as `?ref=` so a signup is credited to the sharer.
   *  Null for a signed-out viewer (no ref attached). */
  sharerProfileId: string | null
  /** Whether the Space exposes a "Save contact" vCard (always true today; kept explicit + fail-soft). */
  hasContactCard: boolean
  /** For a SEEDED, still-unclaimed Space shown to an operator (admin/janitor): the shareable claim link
   *  (`/spaces/claim/<token>`) to send the real owner. Absent (undefined) for a normal viewer or once
   *  claimed, so the row simply does not appear. */
  claimUrl?: string
  className?: string
  /** Compact icon-only trigger (the mobile action band); otherwise the labelled "QR" button. */
  iconOnly?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [claimCopied, setClaimCopied] = useState(false)

  function copyClaim() {
    if (!claimUrl) return
    const full = typeof window !== 'undefined' ? new URL(claimUrl, window.location.origin).toString() : claimUrl
    navigator.clipboard?.writeText(full).then(() => {
      setClaimCopied(true)
      setTimeout(() => setClaimCopied(false), 1500)
    })
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const { path, url: longUrl } = publicShareUrl(origin, `/spaces/${slug}`, { ref: sharerProfileId })
  // The short /s/<code> once the panel is open (LIVE-1960); the long URL until then or if it cannot be made.
  const { url, opens } = useShortShareUrl(longUrl, path, origin, open)

  // The SPACE's brand logo centered in the code (never the viewer's avatar). Render-time only.
  const svg = useMemo(
    () => renderStyledQrSvg(url, withCenterLogo({ ...DEFAULT_STYLE }, brandLogoUrl), 240),
    [url, brandLogoUrl],
  )

  // QR file downloads: re-render at print size with the logo INLINED (a data URL), so the .svg is
  // self-contained anywhere and the PNG raster carries the logo (an SVG-as-image never fetches
  // external resources). PNG at 1024 prints crisply on a flyer.
  async function downloadQr(format: 'png' | 'svg') {
    const style = await inlineQrStyleLogo(withCenterLogo({ ...DEFAULT_STYLE }, brandLogoUrl))
    const big = renderStyledQrSvg(url, style, 1024)
    if (format === 'svg') downloadQrSvgString(big, `${slug}-qr`)
    else await downloadQrSvgStringAsPng(big, `${slug}-qr`, 1024)
  }

  function copy() {
    navigator.clipboard?.writeText(url).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        // The spoken name starts with the visible "QR" so voice control users can say what they see (WCAG 2.5.3, SCAN-1656).
        aria-label={iconOnly ? `Connect with ${brandName}` : `QR: connect with ${brandName}`}
        title="Connect"
        className={className}
      >
        {!iconOnly && 'QR'}
        <QrCode className={iconOnly ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden />
      </button>

      <Dialog open={open} onClose={() => setOpen(false)} ariaLabel={`Connect with ${brandName}`} className="max-w-md">
        <div className="rounded-card border border-border bg-surface p-4 shadow-pop sm:p-6">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:gap-6">
            <div className="shrink-0">
              <p className={capsLabel('mb-2 flex items-center gap-1.5 text-2xs font-semibold text-muted')}>
                <QrCode className="h-3.5 w-3.5" /> Scan to open
              </p>
              <div
                aria-label={`QR code for ${brandName}`}
                // KEEP bg-white: a QR reader needs a true-white quiet zone behind the modules, so this fill is a scanner requirement rather than a themed surface.
                className="mx-auto aspect-square w-40 rounded-card border border-border bg-white p-2 lift-1 [&>svg]:h-full [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: svg }}
              />

              {/* Take the code with you: PNG for flyers and socials, SVG for print at any size. */}
              <div className="mt-2 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadQr('png')}
                  className="inline-flex items-center gap-1 rounded-control border border-border bg-surface px-2 py-1 text-2xs font-semibold text-text transition-colors hover:bg-surface-elevated"
                >
                  <Download className="h-3 w-3" /> PNG
                </button>
                <button
                  type="button"
                  onClick={() => void downloadQr('svg')}
                  className="inline-flex items-center gap-1 rounded-control border border-border bg-surface px-2 py-1 text-2xs font-semibold text-text transition-colors hover:bg-surface-elevated"
                >
                  <Download className="h-3 w-3" /> SVG
                </button>
              </div>            </div>
            <div className="w-full min-w-0 space-y-3">
              <p className={capsLabel('flex items-center gap-1.5 text-2xs font-semibold text-muted')}>
                <Link2 className="h-3.5 w-3.5" /> Share link
              </p>
              <code
                className="block truncate rounded-control border border-border bg-surface-elevated/50 px-2.5 py-1.5 font-mono text-2xs text-muted"
                title={url}
              >
                {url}
              </code>
              <LinkOpensNote opens={opens} />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copy}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1.5 text-2xs font-semibold text-text transition-colors hover:bg-surface-elevated"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Link2 className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Link'}
                </button>
                <a
                  href={path}
                  target="_blank"
                  rel="noreferrer"
                  title="Open in a new tab"
                  className="inline-flex shrink-0 items-center rounded-control border border-border bg-surface p-1.5 text-muted transition-colors hover:bg-surface-elevated hover:text-text"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              {hasContactCard && (
                <a
                  href={`/spaces/${slug}/vcard`}
                  download={`${slug}.vcf`}
                  className={cn(
                    'inline-flex w-full items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1.5 text-2xs font-semibold text-text transition-colors hover:bg-surface-elevated',
                  )}
                >
                  <Contact className="h-3.5 w-3.5" /> Save contact
                </a>
              )}
              <p className="text-2xs text-muted">Anyone with the link or the code lands on {brandName}.</p>

              {/* Operator-only (admin/janitor): the claim link for a seeded, unclaimed Space. Sending it
                  lets the real owner claim the Space and take ownership. Hidden for everyone else and
                  once claimed (the parent only passes claimUrl when eligible). */}
              {claimUrl && (
                <div className="mt-1 border-t border-border pt-3">
                  <p className={capsLabel('mb-1.5 flex items-center gap-1.5 text-2xs font-semibold text-muted')}>
                    <Send className="h-3.5 w-3.5" /> Claim link (staff)
                  </p>
                  <p className="mb-2 text-2xs text-muted">
                    Send this to the owner. Opening it lets them claim {brandName} and take ownership.
                  </p>
                  <button
                    type="button"
                    onClick={copyClaim}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1.5 text-2xs font-semibold text-text transition-colors hover:bg-surface-elevated"
                  >
                    {claimCopied ? <Check className="h-3.5 w-3.5 text-success" /> : <Link2 className="h-3.5 w-3.5" />}
                    {claimCopied ? 'Copied' : 'Copy claim link'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </Dialog>
    </>
  )
}
