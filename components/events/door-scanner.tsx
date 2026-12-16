'use client'

// THE HOST'S DOOR SCANNER (LIVE-4170). A full-screen camera that reads a guest's ticket QR and asks the
// server what the door should do (app/(main)/scan/door/[slug]/actions.ts). Decode is the in-app
// scanner's (components/scan/scanner.tsx): the native BarcodeDetector where it exists, a lazily loaded
// jsQR loop over downscaled frames on iPhone Safari. It never decides anything itself: it shows the
// answer, and the one button it offers (Collected, check in) goes back to the server.

import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { documentRefusesCamera, shouldReloadForCamera, type PolicyDocument } from '@/lib/scan/camera-policy'
import { admitAtDoor, scanTicketAtDoor, startDoorPayment, type ScanResult } from '@/app/(main)/scan/door/[slug]/actions'

type CameraState = 'starting' | 'scanning' | 'denied' | 'unsupported'

interface Props {
  eventId: string
  slug: string
  title: string
  initialCounts: { in: number; total: number }
}

const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`

function timeOf(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** What the result card says, and how loud. */
function describe(r: ScanResult): { tone: 'success' | 'warning' | 'danger' | 'info'; title: string; line: string } {
  if (!r.ok) {
    if (r.error === 'other_event') return { tone: 'danger', title: 'Wrong event', line: `This ticket is for ${r.otherTitle ?? 'another event'}.` }
    if (r.error === 'forbidden') return { tone: 'danger', title: 'Not allowed', line: 'Only the host and cohosts can check people in here.' }
    return { tone: 'danger', title: 'Not a ticket', line: 'That code is not a Frequency ticket. Ask them to open their ticket again.' }
  }
  const who = r.admits > 1 ? `${r.holderName} + ${r.admits - 1}` : r.holderName
  switch (r.verdict.kind) {
    case 'checked_in':
      return { tone: 'success', title: 'Checked in', line: who }
    case 'already_in':
      return { tone: 'info', title: 'Already in', line: `${who} was checked in at ${timeOf(r.verdict.at)}.` }
    case 'owes':
      return { tone: 'warning', title: `Owes ${money(r.verdict.cents)}`, line: `${who} registered but has no payment on file.` }
    case 'pending':
      return { tone: 'danger', title: 'Waiting for approval', line: `${who} asked to come and is not approved yet.` }
    case 'waitlist':
      return { tone: 'danger', title: 'On the waitlist', line: `${who} does not have a spot yet.` }
    case 'admit':
      return { tone: 'success', title: 'Good to go', line: who }
    default:
      return { tone: 'danger', title: 'Not valid', line: `${who}'s ticket was cancelled or refunded.` }
  }
}

const TONE: Record<'success' | 'warning' | 'danger' | 'info', string> = {
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  info: 'bg-info-bg text-info',
}

export function DoorScanner({ eventId, slug, title, initialCounts }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const busy = useRef(false)
  const [camera, setCamera] = useState<CameraState>('starting')
  const [result, setResult] = useState<ScanResult | null>(null)
  const [counts, setCounts] = useState(initialCounts)
  const [working, setWorking] = useState(false)
  // PAY AT THE DOOR BY CARD (LIVE-4171): the checkout QR the guest scans and pays on their own phone.
  const [payment, setPayment] = useState<{ token: string; qrSvg: string; cents: number } | null>(null)
  const [payError, setPayError] = useState<string | null>(null)

  const next = useCallback(() => {
    setResult(null)
    setPayment(null)
    setPayError(null)
    busy.current = false
  }, [])

  const show = useCallback((r: ScanResult) => {
    setResult(r)
    if (!(r.ok && r.verdict.kind === 'owes')) setPayment(null)
    if (r.ok) setCounts(r.counts)
    try {
      navigator.vibrate?.(r.ok && r.verdict.kind === 'checked_in' ? 30 : [60, 60, 60])
    } catch {
      // no vibration on this device
    }
  }, [])

  // A clean check-in clears itself so the line keeps moving; anything else waits for the host.
  useEffect(() => {
    if (!result || !result.ok || result.verdict.kind !== 'checked_in') return
    const t = setTimeout(next, 1800)
    return () => clearTimeout(t)
  }, [result, next])

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | undefined
    let cancelled = false

    function stop() {
      if (timer) clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
      stream = null
    }

    function onText(raw: string) {
      if (busy.current || !raw) return
      busy.current = true
      void scanTicketAtDoor(eventId, slug, raw)
        .then(show)
        .catch(() => show({ ok: false, error: 'not_a_ticket' }))
    }

    async function run() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera('unsupported')
        return
      }
      // A soft navigation keeps the page's camera=() policy; load this page as its own document once
      // (lib/scan/camera-policy.ts, LIVE-713).
      const loaded = performance.getEntriesByType?.('navigation')?.[0]?.name
      const refuses = documentRefusesCamera(document as unknown as PolicyDocument)
      if (shouldReloadForCamera(refuses, loaded, window.location.pathname)) {
        window.location.replace(window.location.href)
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      } catch {
        if (!cancelled) setCamera('denied')
        return
      }
      const video = videoRef.current
      if (!video || cancelled) {
        stop()
        return
      }
      video.srcObject = stream
      try {
        await video.play()
      } catch {
        // leaving mid-start
      }
      if (cancelled) return
      setCamera('scanning')

      const Detector = (
        window as Window & {
          BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
        }
      ).BarcodeDetector
      if (Detector) {
        const detector = new Detector({ formats: ['qr_code'] })
        timer = setInterval(() => {
          if (busy.current) return
          void detector
            .detect(video)
            .then((codes) => {
              if (codes[0]?.rawValue) onText(codes[0].rawValue)
            })
            .catch(() => {})
        }, 250)
      } else {
        const { default: jsQR } = await import('jsqr')
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        timer = setInterval(() => {
          if (busy.current || !ctx || video.readyState < 2) return
          const scale = Math.min(1, 640 / Math.max(video.videoWidth, 1))
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
          if (hit?.data) onText(hit.data)
        }, 250)
      }
    }

    void run()
    return () => {
      cancelled = true
      stop()
    }
  }, [eventId, slug, show])

  async function collected(token: string) {
    setWorking(true)
    try {
      show(await admitAtDoor(eventId, slug, token))
    } finally {
      setWorking(false)
    }
  }

  async function payByCard(token: string) {
    setWorking(true)
    setPayError(null)
    try {
      const r = await startDoorPayment(eventId, token)
      if (r.ok) setPayment({ token, qrSvg: r.qrSvg, cents: r.cents })
      else setPayError(r.error)
    } catch {
      setPayError('Could not open a card payment. Take cash instead.')
    } finally {
      setWorking(false)
    }
  }

  /** After the guest pays: read the same pass again. A settled payment now checks them in. */
  async function checkPaid(token: string) {
    setWorking(true)
    try {
      const r = await scanTicketAtDoor(eventId, slug, token)
      if (r.ok && r.verdict.kind === 'owes') setPayError('No payment yet. Give it a few seconds after they finish, then check again.')
      else show(r)
    } finally {
      setWorking(false)
    }
  }

  const card = result ? describe(result) : null

  return (
    <div className="fixed inset-0 z-50 bg-ink">
      <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-cover" />

      <div className="absolute inset-0 flex flex-col justify-between px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="mx-auto flex w-full max-w-md items-start justify-between gap-3">
          <div className="min-w-0 rounded-card bg-ink/60 px-3 py-2 text-on-ink">
            <p className="truncate text-body-sm font-bold">{title}</p>
            <p className="text-meta text-on-ink-muted" aria-live="polite">
              {counts.in} of {counts.total} checked in
            </p>
          </div>
          <a
            href={`/events/${encodeURIComponent(slug)}/manage?section=guests`}
            aria-label="Close scanner"
            className="shrink-0 rounded-pill bg-ink/60 p-2 text-on-ink/80 transition-colors hover:text-on-ink"
          >
            <X className="h-5 w-5" />
          </a>
        </div>

        {camera === 'scanning' && !card && (
          <div aria-hidden className="relative mx-auto h-60 w-60">
            {(['top-0 left-0 border-t-2 border-l-2 rounded-tl-card',
              'top-0 right-0 border-t-2 border-r-2 rounded-tr-card',
              'bottom-0 left-0 border-b-2 border-l-2 rounded-bl-card',
              'bottom-0 right-0 border-b-2 border-r-2 rounded-br-card'] as const).map((pos) => (
              <span key={pos} className={`absolute h-10 w-10 border-on-ink/80 ${pos}`} />
            ))}
          </div>
        )}

        <div className="mx-auto w-full max-w-md">
          {card && result ? (
            <div role="status" className={`space-y-3 rounded-card p-4 ${TONE[card.tone]}`}>
              <div>
                <p className="text-card-title font-black">{card.title}</p>
                <p className="text-body-sm">{card.line}</p>
              </div>
              {payment && (
                <div className="space-y-2">
                  <p className="text-body-sm font-bold">Have them scan this with their phone camera and pay.</p>
                  {/* KEEP bg-white: a QR reader needs a true-white quiet zone behind the modules, so this fill is a scanner requirement rather than a themed surface. */}
                  <div
                    className="mx-auto aspect-square w-full max-w-60 rounded-control bg-white p-2 [&>svg]:h-full [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: payment.qrSvg }}
                  />
                </div>
              )}
              {payError && <p className="text-body-sm font-bold">{payError}</p>}
              <div className="flex flex-wrap gap-2">
                {result.ok && result.verdict.kind === 'owes' && !payment && (
                  <Button size="sm" disabled={working} onClick={() => payByCard(result.token)}>
                    Pay by card
                  </Button>
                )}
                {result.ok && result.verdict.kind === 'owes' && payment && (
                  <Button size="sm" disabled={working} onClick={() => checkPaid(payment.token)}>
                    They paid, check in
                  </Button>
                )}
                {result.ok && result.verdict.kind === 'owes' && (
                  <Button size="sm" variant="secondary" disabled={working} onClick={() => collected(result.token)}>
                    Paid cash, check in
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={next}>
                  Scan next
                </Button>
              </div>
            </div>
          ) : (
            <p className="rounded-card bg-ink/60 px-4 py-3 text-center text-body-sm text-on-ink">
              {camera === 'denied'
                ? 'Camera is blocked. Allow the camera for this site in your browser settings, then reload.'
                : camera === 'unsupported'
                  ? 'This browser cannot use the camera. Check people in from the guest list instead.'
                  : 'Point at the ticket QR on their phone.'}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
