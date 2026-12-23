'use client'

// THE HOST'S DOOR SCANNER (LIVE-4170). A full-screen camera that reads a guest's ticket QR and asks the
// server what the door should do (app/(main)/scan/door/[slug]/actions.ts). Decode is the in-app
// scanner's (components/scan/scanner.tsx): the native BarcodeDetector where it exists, a lazily loaded
// jsQR loop over downscaled frames on iPhone Safari. It never decides anything itself: it shows the
// answer, and the one button it offers (Collected, check in) goes back to the server.

import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Input } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { tokenFromScan } from '@/lib/events/ticket-token'
import { queueScan } from '@/lib/events/door-queue'
import { DoorQueue } from './door-queue'
import { documentRefusesCamera, shouldReloadForCamera, type PolicyDocument } from '@/lib/scan/camera-policy'
import { admitAtDoor, scanTicketAtDoor, startDoorPayment, type ScanResult } from '@/app/(main)/scan/door/[slug]/actions'

type CameraState = 'starting' | 'scanning' | 'denied' | 'unsupported' | 'unavailable'

interface Props {
  eventId: string
  slug: string
  title: string
  initialCounts: { in: number; total: number }
  /** Signed when the page opened (lib/events/door-shift.ts). Travels with every scan kept on this phone. */
  shift?: string | null
  /** Offline scans waiting for a manager. */
  reviewCount?: number
  /** False for someone who runs the door and cannot open the Manage page (an accepted cohost). They
   *  get the event page as the way out, and no link to a guest list that would answer not found. */
  guestList?: boolean
}

/** The server's answer, or what this phone did when none came. */
type DoorCard = ScanResult | { ok: false; error: 'kept' } | { ok: false; error: 'kept_before'; at: string }

const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`

function timeOf(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** What the result card says, and how loud. */
function describe(r: DoorCard, guestList: boolean): { tone: 'success' | 'warning' | 'danger' | 'info'; title: string; line: string } {
  if (!r.ok) {
    if (r.error === 'cancelled') return { tone: 'danger', title: 'Event cancelled', line: 'Check-in is closed for this event.' }
    if (r.error === 'unconfirmed') return { tone: 'warning', title: 'Check-in unconfirmed', line: guestList ? 'Check the guest list before admitting anyone or collecting payment again.' : 'Ask the host to check the guest list before admitting anyone or collecting payment again.' }
    if (r.error === 'kept') return { tone: 'warning', title: 'Saved, not checked in yet', line: 'No answer from the server. This scan sends itself when you are back online. Check their name before you let them in.' }
    if (r.error === 'kept_before') return { tone: 'danger', title: 'Already scanned on this phone', line: `This ticket was scanned at ${timeOf(r.at)} and is waiting to send.` }
    if (r.error === 'other_event') return { tone: 'danger', title: 'Wrong event', line: `This ticket is for ${r.otherTitle ?? 'another event'}.` }
    if (r.error === 'forbidden') return { tone: 'danger', title: 'Not allowed', line: 'Only the host, cohosts and the Events team can check people in here.' }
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

export function DoorScanner({ eventId, slug, title, initialCounts, shift = null, reviewCount = 0, guestList = true }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const busy = useRef(false)
  const [camera, setCamera] = useState<CameraState>('starting')
  const [attempt, setAttempt] = useState(0)
  const [manual, setManual] = useState(false)
  const [ticket, setTicket] = useState('')
  const [result, setResult] = useState<DoorCard | null>(null)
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

  const show = useCallback((r: DoorCard) => {
    setResult(r)
    setPayError(null)
    if (!(r.ok && r.verdict.kind === 'owes')) setPayment(null)
    if (r.ok) setCounts(r.counts)
    try {
      navigator.vibrate?.(r.ok && r.verdict.kind === 'checked_in' ? 30 : [60, 60, 60])
    } catch {
      // no vibration on this device
    }
  }, [])

  // No answer came back. The scan may or may not have landed, so keep it on this phone: the server gives a
  // ticket that did land the same answer again, and admits one that did not.
  const keep = useCallback((raw: string): DoorCard => {
    const token = tokenFromScan(raw)
    if (!token) return { ok: false, error: 'unconfirmed' }
    try {
      const kept = queueScan(window.localStorage, { id: crypto.randomUUID(), eventId, token, scannedAt: new Date().toISOString(), shift })
      if (kept.kind === 'saved') return { ok: false, error: 'kept' }
      if (kept.kind === 'repeat') return { ok: false, error: 'kept_before', at: kept.at }
    } catch {
      // This browser will not store it, so say plainly that nothing is confirmed.
    }
    return { ok: false, error: 'unconfirmed' }
  }, [eventId, shift])

  // A clean check-in clears itself so the line keeps moving; anything else waits for the host.
  useEffect(() => {
    if (!result || !result.ok || result.verdict.kind !== 'checked_in') return
    const t = setTimeout(next, 1800)
    return () => clearTimeout(t)
  }, [result, next])

  useEffect(() => {
    // Keep the camera from processing a different ticket while the operator is typing.
    if (manual) return
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | undefined
    let cancelled = false

    function stop() {
      if (timer) clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
      stream = null
    }

    function onText(raw: string) {
      if (cancelled || busy.current || !raw) return
      busy.current = true
      setWorking(true)
      void scanTicketAtDoor(eventId, slug, raw)
        .then((r) => { if (!cancelled) show(r) })
        .catch(() => { const kept = keep(raw); if (!cancelled) show(kept) })
        .finally(() => { if (!cancelled) setWorking(false) })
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
      } catch (error) {
        if (!cancelled) setCamera(error instanceof Error && error.name === 'NotAllowedError' ? 'denied' : 'unavailable')
        return
      }
      const video = videoRef.current
      if (!video || cancelled) {
        stop()
        return
      }
      video.srcObject = stream
      await video.play()
      if (cancelled) return

      const Detector = (
        window as Window & {
          BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
        }
      ).BarcodeDetector
      // Some browsers expose BarcodeDetector without supporting QR. A startup or decode
      // failure switches to jsQR once. Only advertise readiness after a decoder is ready.
      if (Detector) {
        try {
          const detector = new Detector({ formats: ['qr_code'] })
          let decoding = false
          timer = setInterval(async () => {
            if (cancelled || busy.current || decoding || video.readyState < 2) return
            decoding = true
            try {
              const codes = await detector.detect(video)
              if (codes[0]?.rawValue) onText(codes[0].rawValue)
            } catch {
              if (cancelled) return
              clearInterval(timer)
              setCamera('starting')
              void startFallback(video).catch(failed)
            } finally {
              decoding = false
            }
          }, 250)
          setCamera('scanning')
          return
        } catch {
          // Continue with the software reader.
        }
      }
      await startFallback(video)
    }

    function failed() {
      if (cancelled) return
      stop()
      setCamera('unavailable')
    }

    async function startFallback(video: HTMLVideoElement) {
      const { default: jsQR } = await import('jsqr')
      if (cancelled) return
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return failed()
      timer = setInterval(() => {
        if (cancelled || busy.current || video.readyState < 2) return
        try {
          const scale = Math.min(1, 640 / Math.max(video.videoWidth, 1))
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
          if (hit?.data) onText(hit.data)
        } catch {
          failed()
        }
      }, 250)
      setCamera('scanning')
    }

    void run().catch(failed)
    return () => {
      cancelled = true
      stop()
    }
  }, [eventId, slug, show, keep, attempt, manual])

  async function submitTicket() {
    if (busy.current || !ticket.trim()) return
    busy.current = true
    setWorking(true)
    try {
      const response = await scanTicketAtDoor(eventId, slug, ticket.trim())
      if (response.ok || response.error !== 'unconfirmed') setTicket('')
      show(response)
    } catch {
      const kept = keep(ticket)
      if (!kept.ok && kept.error !== 'unconfirmed') setTicket('')
      show(kept)
    } finally {
      setWorking(false)
    }
  }

  async function collected(token: string) {
    setWorking(true)
    try {
      show(await admitAtDoor(eventId, slug, token))
    } catch {
      show({ ok: false, error: 'unconfirmed' })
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
    } catch {
      setPayError('Could not confirm payment. Check again before taking another payment.')
    } finally {
      setWorking(false)
    }
  }

  const card = result ? describe(result, guestList) : null
  const eventHref = `/events/${encodeURIComponent(slug)}`
  const guestsHref = `${eventHref}/manage?section=guests`
  // Access that ended closes the guest list as well, so that card offers the event page.
  const lostAccess = !!result && !result.ok && result.error === 'forbidden'

  return (
    <div className="fixed inset-0 z-50 bg-ink">
      <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-cover" />

      <div className="absolute inset-0 flex flex-col justify-between gap-3 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="mx-auto flex w-full max-w-md items-start justify-between gap-3">
          <div className="min-w-0 rounded-card bg-ink/60 px-3 py-2 text-on-ink">
            <p className="truncate text-body-sm font-bold">{title}</p>
            <p className="text-meta text-on-ink-muted" aria-live="polite">
              {counts.in} of {counts.total} checked in
            </p>
          </div>
          <a
            href={guestList ? guestsHref : eventHref}
            aria-label="Close scanner"
            className="shrink-0 rounded-pill bg-ink/60 p-2 text-on-ink/80 transition-colors hover:text-on-ink"
          >
            <X className="h-5 w-5" />
          </a>
        </div>

        <div className="mx-auto w-full max-w-md space-y-2">
          <DoorQueue eventId={eventId} onCounts={setCounts} />
          {reviewCount > 0 && (
            <a
              href={`/scan/door/${encodeURIComponent(slug)}?view=review`}
              className="block rounded-card bg-warning-bg px-3 py-2 text-body-sm font-bold text-warning underline"
            >
              {reviewCount === 1 ? '1 offline scan to review' : `${reviewCount} offline scans to review`}
            </a>
          )}
        </div>

        {camera === 'scanning' && !manual && !card && (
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
                {lostAccess ? (
                  <a className="inline-flex items-center underline" href={eventHref}>Back to the event</a>
                ) : guestList && (!result.ok || result.verdict.kind !== 'checked_in') && (
                  <a className="inline-flex items-center underline" href={guestsHref}>Check guest list</a>
                )}
                {manual && ticket && !result.ok && result.error === 'unconfirmed' && (
                  <Button size="sm" disabled={working} onClick={next}>Review entered ticket</Button>
                )}
                <Button size="sm" variant="secondary" disabled={working} onClick={() => { setTicket(''); next() }}>
                  Scan next
                </Button>
              </div>
            </div>
          ) : manual ? (
            <form className="space-y-3 rounded-card bg-surface p-4 text-body-sm text-text"
              onSubmit={e => { e.preventDefault(); void submitTicket() }}>
              <label htmlFor="door-ticket" className="font-semibold">Ticket link or code</label>
              <Input id="door-ticket" value={ticket} onChange={e => setTicket(e.target.value)}
                disabled={working} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={1500} required />
              <p className="text-muted">A valid ticket checks in immediately. {guestList ? 'Check the guest list first' : 'Ask the host to check the guest list first'} if a previous scan was interrupted.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={!ticket.trim() || working}>{working ? 'Checking ticket' : 'Check ticket'}</Button>
                <Button type="button" size="sm" variant="secondary" disabled={working} onClick={() => {
                  setTicket(''); setCamera('starting'); setManual(false)
                }}>Use camera</Button>
                {guestList && <a className="inline-flex items-center underline" href={guestsHref}>Guest list</a>}
              </div>
            </form>
          ) : (
            <div className="space-y-3 rounded-card bg-surface px-4 py-3 text-center text-body-sm text-text">
              <p role="status">
                {camera === 'starting' && 'Starting the camera…'}
                {camera === 'denied' && 'Allow camera access in your browser settings, then try again.'}
                {camera === 'unsupported' && 'This browser cannot use the camera.'}
                {camera === 'unavailable' && 'The scanner could not start. Close other apps using the camera and try again.'}
                {camera === 'scanning' && (working ? 'Checking ticket' : 'Point at the ticket QR on their phone.')}
              </p>
              {camera !== 'scanning' && (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {(camera === 'denied' || camera === 'unavailable') && (
                    <Button size="sm" onClick={() => { setCamera('starting'); setAttempt((n) => n + 1) }}>
                      Retry camera
                    </Button>
                  )}
                  <a className="underline" href={guestList ? guestsHref : eventHref}>
                    {guestList ? 'Open guest list' : 'Back to the event'}
                  </a>
                </div>
              )}
              <Button type="button" size="sm" variant="secondary" disabled={working} onClick={() => {
                if (!busy.current) setManual(true)
              }}>Enter ticket manually</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
