'use client'

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Textarea } from '@/components/ui/field'
import {
  checkConnectionReply, prepareConnection, publicPulseCount, type ConnectionSource,
} from '@/lib/flowweb/connections'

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
          You copy the request into ChatGPT or Claude. Your plan there covers the chat and its limits.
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
  const [reply, setReply] = useState('')
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')

  function start() {
    const code = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0')
    setRequest(prepareConnection(pulse, code))
  }

  function discard() {
    setRequest(null)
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

  if (!request) {
    return (
      <div className="space-y-3 rounded-card border border-border p-4">
        <p className="font-medium text-text">{pulse.lines[0]}</p>
        <p className="text-body-sm text-muted">
          Review the count before sharing. Event details, member records and Space identifiers stay here.
        </p>
        <Button type="button" onClick={start}>Review request</Button>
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
            The reply matches this request. Check the wording and calendar before sharing.
          </p>
        </>
      ) : (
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
