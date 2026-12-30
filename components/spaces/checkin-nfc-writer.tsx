'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Nfc, Check, X, Loader2 } from 'lucide-react'
import { nfcTagMessage, tagMatches, type NdefRecordLike } from '@/lib/qr/nfc-tag'
import { nfcRefusal } from '@/lib/device/browser-support'

// Writes the check-in link to an NFC tag from the browser (LIVE-1113). Web NFC is
// Chrome-for-Android only, so anywhere else we say where to program the tag instead of
// showing a dead button. A write replaces whatever the tag holds, so the first press only asks;
// nothing reaches the tag until the owner answers Write now. After the write we ask for one more
// tap and read the tag back, so the owner knows the tag holds the exact link before it goes on the wall.

interface NdefReaderLike {
  write(message: ReturnType<typeof nfcTagMessage>, options?: { signal?: AbortSignal }): Promise<void>
  scan(options?: { signal?: AbortSignal }): Promise<void>
  onreading: ((event: { message: { records: NdefRecordLike[] } }) => void) | null
  onreadingerror: (() => void) | null
}
type NdefReaderCtor = new () => NdefReaderLike

type Step = 'idle' | 'confirm' | 'writing' | 'verifying' | 'done' | 'error'

/** `link` is what goes on the tag: the placard URL (signed link plus `&m=nfc`), not the QR's link. */
const subscribe = () => () => {}
const supportedHere = () => typeof window !== 'undefined' && 'NDEFReader' in window
const unsupportedOnServer = () => false
const agentHere = () => navigator.userAgent
const agentOnServer = () => ''

type WriterProps = { link: string; kind?: 'checkin' | 'code'; className?: string }

export function CheckinNfcWriter({ link, kind = 'checkin', className }: WriterProps) {
  // A readback only verifies this destination. Start clean if the selected code changes.
  return <WriteSession key={`${kind}:${link}`} link={link} kind={kind} className={className} />
}

function WriteSession({ link, kind, className }: WriterProps) {
  const [step, setStep] = useState<Step>('idle')
  const [note, setNote] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  const supported = useSyncExternalStore(subscribe, supportedHere, unsupportedOnServer)
  // Read on the client only, and only to choose words: the server and the first paint say the plain sentence.
  const userAgent = useSyncExternalStore(subscribe, agentHere, agentOnServer)
  const label = kind === 'code' ? 'code link' : 'check-in link'
  useEffect(() => () => abort.current?.abort(), [link])
  const btn =
    'inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-meta font-semibold text-text transition-colors hover:bg-surface-elevated disabled:opacity-60'

  async function run() {
    const Ctor = (window as unknown as { NDEFReader: NdefReaderCtor }).NDEFReader
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    const { signal } = ctrl
    function finish(status: 'error' | 'done', msg: string) {
      if (signal.aborted) return
      ctrl.abort()
      setStep(status)
      setNote(msg)
    }
    function timeout(ms: number, message: string) {
      const id = setTimeout(() => finish('error', message), ms)
      signal.addEventListener('abort', () => clearTimeout(id), { once: true })
      return id
    }
    let written = false
    try {
      setStep('writing')
      setNote('Hold a blank tag to the back of your phone.')
      const timer = timeout(30000, 'No tag was written in time. Tap Write to NFC tag to try again.')
      await new Ctor().write(nfcTagMessage(link), { signal })
      clearTimeout(timer)
      if (signal.aborted) return
      written = true
      setStep('verifying')
      setNote('Written. Tap the tag once more to check it.')
      const failed = 'The tag was written but could not be verified. Tap Write to NFC tag to try again.'
      timeout(20000, failed)
      const reader = new Ctor()
      reader.onreading = (e) => {
        if (tagMatches(e.message.records, link)) finish('done', `Verified. The tag holds the ${label}.`)
        else finish('error', `The tag does not match the ${label}. Write it again.`)
      }
      reader.onreadingerror = () => finish('error', failed)
      await reader.scan({ signal })
    } catch (e) {
      finish('error', written ? 'The tag was written but could not be verified.' :
        e instanceof Error && e.name === 'NotAllowedError' ? 'NFC permission was denied.' : 'Write failed. Try again.')
    }
  }

  if (!supported) {
    // Safari, Firefox and every iPhone browser are named, so nobody hunts for a missing button.
    return <p className="text-meta text-muted">{nfcRefusal(userAgent)}</p>
  }

  const busy = step === 'writing' || step === 'verifying'
  const asking = step === 'confirm'
  function ask() {
    setStep('confirm')
    setNote(`This writes the ${label} and replaces whatever the tag holds now.`)
  }
  function back() {
    setStep('idle')
    setNote(null)
  }
  function cancel() {
    abort.current?.abort()
    setStep('idle')
    setNote(step === 'verifying'
      ? 'Verification canceled. The tag was written. Write and verify it again before sharing.'
      : 'Write canceled. Check the tag before using it.')
  }

  return (
    <div className="space-y-1">
      <button type="button" onClick={asking ? run : ask} disabled={busy} className={className ?? btn}>
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : step === 'done' ? (
          <Check className="h-3.5 w-3.5 text-success" aria-hidden />
        ) : step === 'error' ? (
          <X className="h-3.5 w-3.5 text-danger" aria-hidden />
        ) : (
          <Nfc className="h-3.5 w-3.5" aria-hidden />
        )}
        {asking ? 'Write now' : 'Write to NFC tag'}
      </button>
      {asking && (
        <button type="button" onClick={back} className={`${btn} ml-2`}>
          Cancel
        </button>
      )}
      {busy && (
        <button type="button" onClick={cancel} className={`${btn} ml-2`}>
          {step === 'verifying' ? 'Cancel verification' : 'Cancel write'}
        </button>
      )}
      {note && (
        <p className={`text-meta ${step === 'error' ? 'text-danger' : 'text-muted'}`} role="status">
          {note}
        </p>
      )}
    </div>
  )
}
