'use client'

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { SectionHeader } from '@/components/ui/section-header'
import { manageOwnerFlow, type FlowPreview } from '@/lib/flowweb/app-actions'
import { publicPulseCount } from '@/lib/flowweb/connections'
import { RECIPES } from '@/lib/flowweb/recipes-catalog'
import { FlowConnections } from './connections'

const choices = RECIPES.map(item => ({ label: item.title, value: item.id }))
const wrap = 'flex flex-wrap items-center gap-2'

function Lines({ lines }: { lines: string[] }) {
  return <ul className="list-disc space-y-1 pl-5">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
}

export function FlowWebApp({ spaceId }: { spaceId: string }) {
  const [ai, setAi] = useState(false)
  const [flow, setFlow] = useState<typeof RECIPES[number]>(RECIPES[0])
  const [result, setResult] = useState<FlowPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const lock = useRef(false)
  const aiButton = useRef<HTMLButtonElement>(null)
  const picker = useRef<HTMLSelectElement>(null)
  const source = result?.id === 'local-pulse' ? { ...result, lines: result.lines.slice(0, 2) } : null
  const hasCount = !!publicPulseCount(source)
  function choose(id: string) {
    const next = RECIPES.find(item => item.id === id)
    if (!next || lock.current) return
    if (flow.id !== id) setResult(null)
    setFlow(next)
    setError('')
    setNotice('')
    setAi(false)
  }
  async function preview() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setNotice('')
    setError('')
    setResult(null)
    try {
      const response = await manageOwnerFlow(spaceId, { command: 'preview', id: flow.id })
      if (!response.ok) {
        setError(response.error)
        return
      }
      setResult(response.preview)
      setNotice('Preview ready.')
    } catch {
      setError('Could not load the review. Refresh and try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function copy() {
    if (!result) return
    try {
      await navigator.clipboard.writeText([result.title, ...result.lines].join('\n'))
      setNotice('Report copied.')
    } catch { setNotice('Select the report text and copy it on your device.') }
  }
  return (
    <section id="flowweb" aria-labelledby="flowweb-title" className="min-w-0 space-y-4 rounded-card border border-border p-4 text-body-sm text-text [overflow-wrap:anywhere]">
      <SectionHeader title="FlowWeb" id="flowweb-title" />
      <p className="text-muted">Review your Space in one click. Nothing gets sent or published. These checks use no AI credits.</p>
      <div className={wrap} role="group" aria-label="FlowWeb tools">
        <Button type="button" variant={!ai ? 'primarySoft' : 'ghost'} aria-pressed={!ai} onClick={() => setAi(false)}>Flows</Button>
        <Button ref={aiButton} type="button" variant={ai ? 'primarySoft' : 'ghost'} aria-pressed={ai} onClick={() => setAi(true)} disabled={busy}>AI connections</Button>
      </div>
      <div hidden={!ai}>
        {ai && <FlowConnections spaceId={spaceId} source={source} />}
        {!hasCount && <Button type="button" className="mt-3" variant="secondary" onClick={() => {
          choose('local-pulse')
          requestAnimationFrame(() => picker.current?.focus())
        }}>Go to Local pulse</Button>}
      </div>
      <div hidden={ai}>
        <div className="space-y-4" aria-busy={busy}>
          <Field label="What would you like to review?">
            <Select ref={picker} disabled={busy} value={flow.id} options={choices} onChange={e => choose(e.target.value)} />
          </Field>
          <div className="space-y-1">
            <p>{flow.description}</p>
            <p className="text-muted">Source · {flow.source}</p>
          </div>
          <Button type="button" disabled={busy} onClick={preview}>
            {busy ? 'Working…' : result ? 'Refresh preview' : 'Preview flow'}
          </Button>
          {result && <div className="space-y-3 rounded-card border border-border p-4">
            <h3 className="text-body font-semibold">{flow.destination}</h3>
            <Lines lines={result.lines} />
            <div className={wrap}>
              <Button type="button" disabled={busy} variant="secondary" onClick={copy}>Copy report</Button>
              {hasCount && <Button type="button" disabled={busy} onClick={() => { setAi(true); aiButton.current?.focus() }}>Use my AI</Button>}
            </div>
          </div>}
          <p role="status" className="text-muted empty:hidden">{notice}</p>
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
    </section>
  )
}
