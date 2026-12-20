'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Textarea } from '@/components/ui/field'
import {
  checkConnectionReply, prepareConnection, prepareDevicePrompt, publicPulseCount, type ConnectionSource,
} from '@/lib/flowweb/connections'
import { prepareBrowserModel, runDeviceDraft } from '@/lib/flowweb/connections-device'

type Props = { spaceId: string; source: ConnectionSource | null }

export function FlowConnections({ spaceId, source }: Props) {
  // Owner-only event details can follow the fixed public summary. Only the
  // summary enters this workflow. Changing Space or evidence clears the draft.
  const pulse = source && Array.isArray(source.lines)
    ? { id: source.id, title: source.title, lines: source.lines.slice(0, 2) }
    : null
  const count = publicPulseCount(pulse)
  return (
    <section className="min-w-0 space-y-4" aria-label="Use your own assistant">
      <div className="space-y-1">
        <h3 className="text-body font-semibold text-text">Use your own assistant</h3>
        <p className="text-body-sm text-muted">
          Choose a model on this device or copy a request to your own chat.
          Frequency does not link accounts, spend AI credits or send anything for you.
        </p>
      </div>
      {spaceId.trim() && pulse && count ? (
        <Roundup key={JSON.stringify([spaceId, count])} pulse={pulse} />
      ) : (
        <p className="rounded-card border border-border p-4 text-body-sm text-muted">
          Run Local pulse and choose Use my AI when a public event starts in the next 14 days.
          Only the event count and time window can be shared.
        </p>
      )}
    </section>
  )
}

function Roundup({ pulse }: { pulse: ConnectionSource }) {
  const [request, setRequest] = useState<ReturnType<typeof prepareConnection>>(null)
  const [devicePrompt, setDevicePrompt] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')

  function start() {
    const code = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0')
    setRequest(prepareConnection(pulse, code))
  }

  function discard() {
    setRequest(null)
    setDevicePrompt(null)
    setReply('')
    setDraft('')
    setError('')
  }

  function check() {
    if (!request) return
    const result = checkConnectionReply(request, reply)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError('')
    setReply('')
    setDraft(result.draft)
  }

  if (!request && !devicePrompt) {
    return (
      <div className="space-y-3 rounded-card border border-border p-4">
        <p className="font-medium text-text">{pulse.lines[0]}</p>
        <p className="text-body-sm text-muted">
          Review the count before sharing. Event details, member records and Space identifiers stay here.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <h4 className="font-medium text-text">On this device</h4>
            <p className="text-body-sm text-muted">Use this browser’s built-in AI. First use may need a separate download.</p>
            <Button type="button" onClick={() => setDevicePrompt(prepareDevicePrompt(pulse))}>Review on-device request</Button>
          </div>
          <div className="space-y-2">
            <h4 className="font-medium text-text">Copy to your own chat</h4>
            <p className="text-body-sm text-muted">Paste into ChatGPT or Claude. Your plan there covers the chat and its limits.</p>
            <Button type="button" variant="secondary" onClick={start}>Review request</Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-4">
      {draft ? (
        <>
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-2 rounded-card border border-border p-4">
              <h4 className="font-medium text-text">Local pulse</h4>
              <p className="text-body-sm text-text">{pulse.lines[0]}</p>
              <p className="text-body-sm text-muted">{pulse.lines[1]}</p>
            </div>
            <CopyText label="Proposed draft" text={draft} action="Copy draft" rows={6} />
          </div>
          <p role="status" className="text-body-sm text-muted">
            {devicePrompt ? 'Drafted on this device.' : 'The reply matches this request.'} Check the wording and calendar before sharing.
          </p>
        </>
      ) : devicePrompt ? (
        <DeviceReview pulse={pulse} prompt={devicePrompt} onResult={setDraft} />
      ) : request && (
        <>
          <CopyText label="Review the full request" text={request.prompt} action="Copy request" rows={10} />
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary"><a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a></Button>
            <Button asChild variant="secondary"><a href="https://claude.ai/" target="_blank" rel="noopener noreferrer">Open Claude</a></Button>
          </div>
          <Field label="Paste the full reply" hint="Include the first line. Leave out personal details and account keys." error={error}>
            <Textarea
              rows={4}
              value={reply}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!error}
              onChange={e => { setReply(e.target.value); setError('') }}
            />
          </Field>
          <Button type="button" onClick={check} disabled={!reply.trim()}>Compare draft</Button>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="ghost" onClick={discard}>Discard</Button>
        <span className="text-body-sm text-muted">Leaving this panel clears your work here. Your clipboard and other chats stay as they are.</span>
      </div>
    </div>
  )
}

function DeviceReview({ pulse, prompt, onResult }: { pulse: ConnectionSource; prompt: string; onResult: (draft: string) => void }) {
  const active = useRef<AbortController | null>(null)
  const [running, setRunning] = useState<'draft' | 'setup' | null>(null)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => () => {
    active.current?.abort()
    active.current = null
  }, [])

  function stop(reason: string) {
    active.current?.abort()
    active.current = null
    setRunning(null)
    setNotice(reason)
  }

  async function run(mode: 'draft' | 'setup') {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setRunning(mode)
    setNotice(mode === 'draft' ? 'Drafting on this device…' : 'Getting the browser model ready…')
    const timer = window.setTimeout(() => {
      if (active.current === controller) stop('This took too long. Try again or discard the request.')
    }, mode === 'setup' ? 300_000 : 30_000)
    controller.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true })
    try {
      if (mode === 'setup') {
        const ready = await prepareBrowserModel(controller.signal, percent => {
          if (active.current === controller) setNotice('Setting up the browser model. ' + percent + '% complete.')
        })
        if (active.current !== controller) return
        setNeedsSetup(!ready)
        setNotice(ready ? 'Model ready. Review the request before drafting.' : 'Setup could not finish. Retry or discard the request.')
        return
      }
      const response = await runDeviceDraft(pulse, prompt, controller.signal)
      if (active.current !== controller) return
      if (response.ok) onResult(response.draft)
      else {
        setNeedsSetup('setup' in response && response.setup === true)
        setNotice(response.error)
      }
    } finally {
      window.clearTimeout(timer)
      if (active.current === controller) {
        active.current = null
        setRunning(null)
      }
    }
  }

  return (
    <div className="space-y-3">
      <h4 className="font-medium text-text">Review the on-device request</h4>
      <p className="whitespace-pre-wrap rounded-card border border-border p-4 text-body-sm text-text">{prompt}</p>
      <p className="text-body-sm text-muted">
        Allow one draft on this device. You can stop it at any time. If the model is unavailable, this request stops here.
      </p>
      {needsSetup && (
        <p className="text-body-sm text-muted">
          Your browser may download a large model and keep it on this device. Use an unmetered connection.
          Setup receives no event information and does not start a draft.
        </p>
      )}
      {running ? (
        <Button type="button" variant="secondary" onClick={() => stop(running === 'setup' ? 'Stopped waiting for setup.' : 'Drafting stopped.')}>
          {running === 'setup' ? 'Stop waiting' : 'Stop drafting'}
        </Button>
      ) : needsSetup ? (
        <Button type="button" onClick={() => run('setup')}>Set up browser model</Button>
      ) : (
        <Button type="button" onClick={() => run('draft')}>Draft on this device</Button>
      )}
      <p role="status" className="text-body-sm text-muted">{notice}</p>
    </div>
  )
}

function CopyText({ label, text, action, rows }: { label: string; text: string; action: string; rows: number }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [notice, setNotice] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Copied to your clipboard.')
    } catch {
      field.current?.focus()
      field.current?.select()
      setNotice('Copy the selected text using your device.')
    }
  }
  return (
    <div className="min-w-0 space-y-2">
      <Field label={label}>
        <Textarea ref={field} readOnly rows={rows} spellCheck={false} value={text} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={copy}>{action}</Button>
        <span role="status" className="text-body-sm text-muted">{notice}</span>
      </div>
    </div>
  )
}
