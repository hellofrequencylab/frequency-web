'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Download, Nfc } from 'lucide-react'
import { Input } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { CheckinNfcWriter } from '@/components/spaces/checkin-nfc-writer'
import { scheduleDestination, clearDestinationSchedule, readCodeDetails, retargetSpaceCode, type CodeDetails } from '@/lib/qr/code-details-actions'

// Keep the default list light. Load only the selected code's channel totals.
export function CodeTools({ codeId, space = false }: { codeId: string; space?: boolean }) {
  const [open, setOpen] = useState(false)
  const [details, setDetails] = useState<CodeDetails | null>(null)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()

  function load() {
    setError('')
    setDetails(null)
    start(async () => {
      try {
        const result = await readCodeDetails(codeId)
        if ('error' in result) setError(result.error)
        else setDetails(result.data)
      } catch {
        setError('Could not load the details. Check your connection and try again.')
      }
    })
  }

  return (
    <div className="mt-3 border-t border-border pt-2">
      <button
        type="button"
        className="inline-flex min-h-10 items-center gap-2 text-body-sm font-semibold text-primary-strong"
        aria-expanded={open}
        onClick={() => {
          if (!open && !pending) load()
          setOpen(!open)
        }}
      >
        <Nfc className="size-4" aria-hidden />
        {space ? 'Destination, downloads and NFC' : 'NFC and scan details'}
        <ChevronDown className={open ? 'size-4 rotate-180' : 'size-4'} aria-hidden />
      </button>
      {open && (
        <div className="space-y-4 pb-2 text-body-sm text-text">
          {pending && <p role="status">Loading code details…</p>}
          {error && <p role="alert" className="text-danger">{error}</p>}
          {details && (
            <>
              {space && details.schedule && <Scheduled codeId={codeId} schedule={details.schedule} reload={load} />}
              {space && details.redirect && <Destination codeId={codeId} redirect={details.redirect} reload={load} />}
              <div>
                <p className="flex flex-wrap gap-x-4">
                  <span>QR and link opens <b>{details.qr?.toLocaleString() ?? 'Unavailable'}</b></span>
                  <span>NFC taps <b>{details.nfc?.toLocaleString() ?? 'Unavailable'}</b></span>
                </p>
                <p className="text-meta text-muted">Tap counts use the marked NFC link below. Unmarked links count with QR.</p>
              </div>
              {details.active ? (
                <>
                  {space && <div className="flex flex-wrap items-center gap-3">
                    <CopyAddress link={details.printLink} label="Copy QR link" />
                    {['png', 'svg'].map((format) => (
                      <a
                        key={format}
                        className="inline-flex min-h-10 items-center gap-1 rounded-control border border-border px-3 font-semibold"
                        href={`/api/qr?code=${encodeURIComponent(codeId)}&format=${format}&download=frequency-code`}
                      >
                        <Download className="size-4" aria-hidden /> {format.toUpperCase()}
                      </a>
                    ))}
                  </div>}
                  <div className="space-y-2">
                    <p className="font-semibold">Program a tag or card</p>
                    <p className="text-meta text-muted">Copy this link into your tag writer or write it here on a supported phone.</p>
                    <p className="break-all text-meta">{details.tagLink}</p>
                    <CopyAddress link={details.tagLink} label="Copy NFC link" />
                    <CheckinNfcWriter link={details.tagLink} kind="code" />
                  </div>
                </>
              ) : <p>This code is off. Turn it on before sharing it.</p>}
            </>
          )}
          {!pending && <Button type="button" size="sm" variant="ghost" onClick={load}>{error ? 'Try again' : 'Refresh details'}</Button>}
        </div>
      )}
    </div>
  )
}

function CopyAddress({ link, label }: { link: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle')
  return (
    <div>
      <Button type="button" variant="secondary" size="sm" onClick={async () => {
        try {
          await navigator.clipboard.writeText(link)
          setState('copied')
        } catch {
          setState('manual')
        }
      }}>
        {state === 'copied' ? 'Copied' : label}
      </Button>
      {state === 'manual' && <Input readOnly aria-label={label} value={link} onFocus={e => e.target.select()} />}
    </div>
  )
}

function Destination({ codeId, redirect, reload }: {
  codeId: string
  redirect: NonNullable<CodeDetails['redirect']>
  reload: () => void
}) {
  const [when, setWhen] = useState('')
  const [value, setValue] = useState(redirect.target)
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const router = useRouter()
  const preview = /^(?:https?:\/\/|\/(?![\\/]))/i.test(value.trim()) ? value.trim() : null
  return (
    <form className="space-y-2" onSubmit={e => {
      e.preventDefault()
      if (pending || !value.trim()) return
      setError('')
      start(async () => {
        try {
          const date = new Date(when)
          if (when && (!Number.isFinite(+date) || +date <= Date.now())) return setError('Choose a future time.')
          const result = when
            ? await scheduleDestination(codeId, redirect.version, value, date.toISOString())
            : await retargetSpaceCode(codeId, value, redirect.version)
          if ('error' in result) return setError(result.error)
          reload()
          router.refresh()
        } catch {
          setError('The change could not be confirmed. Refresh details before trying again.')
        }
      })
    }}>
      <label className="block font-semibold">Destination
        <Input value={value} disabled={pending} onChange={e => { setValue(e.target.value); setError('') }} />
      </label>
      <label className="block font-semibold">Switch later (optional)
        <Input type="datetime-local" disabled={pending} value={when} onChange={e=>{ setWhen(e.target.value); setError('') }}/>
      </label>
      <p className="break-all text-meta text-muted" role="status">{when && Number.isFinite(Date.parse(when)) ?
        'Keep '+redirect.target+' until '+new Date(when).toLocaleString(undefined,{ dateStyle:'medium',timeStyle:'long' })+'.' :
        'Leave the time blank to switch immediately.'}</p>
      <p className="text-meta text-muted">Changing this link updates your printed codes and programmed tags. Previewing the destination skips the scan counter.</p>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="sm" disabled={pending || !value.trim() || value.trim() === redirect.target}>
          {pending ? 'Saving…' : when ? 'Schedule switch' : 'Save destination'}
        </Button>
        {preview && <a className="text-primary-strong underline" href={preview} target="_blank" rel="noreferrer">Preview destination</a>}
      </div>
      {error && <p className="text-danger" role="alert">{error}</p>}
    </form>
  )
}


function Scheduled({codeId,schedule,reload}:{
  codeId:string; schedule: NonNullable<CodeDetails['schedule']>; reload:()=>void
}) {
  const [pending,start] = useTransition()
  const [error,setError] = useState('')
  const router = useRouter()
  return <div className="space-y-2 break-all">
    <p className="font-semibold">Destination switch · {new Date(schedule.at).toLocaleString(undefined,{ dateStyle:'medium',timeStyle:'long' })}</p>
    <p>Before · {schedule.from}</p>
    <p>After · {schedule.to}</p>
    <p className="text-muted">Clearing cancels a future switch. If it already happened, the new destination stays in place.</p>
    <Button type="button" size="sm" disabled={pending} onClick={()=>start(async()=>{
      try {
        const result = await clearDestinationSchedule(codeId,schedule.version)
        if ('error' in result) return setError(result.error)
        reload()
        router.refresh()
      } catch { setError('Refresh the details to check the destination.') }
    })}>{pending ? 'Clearing…' : 'Clear schedule'}</Button>
    {error && <p role="alert" className="text-danger">{error}</p>}
  </div>
}
