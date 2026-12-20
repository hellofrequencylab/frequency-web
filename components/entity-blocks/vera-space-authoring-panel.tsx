'use client'

import { useState } from 'react'
import { AuthoringForm } from '@/components/studio/vera-authoring'
import type { LayoutMemoryProps } from '@/components/studio/vera-layout-memory'
import { BlockStyleFrame, ContentBlockView } from './content-block-view'
import { DesignBlockView } from './design-block-view'
import { buildSpaceAdditions, eventDestinations } from './vera-space-authoring-plan'
import type { SpaceAuthoringProps } from './vera-space-authoring'

// Loading the optional preference controls is independent of local preview, editing and saving.
type Controls = typeof import('@/components/studio/vera-layout-memory').LayoutMemoryControls
function SpaceLayoutPreference(props: LayoutMemoryProps) {
  const [Panel, setPanel] = useState<Controls | null>(null)
  const [failed, setFailed] = useState(false)
  async function load() {
    setFailed(false)
    try {
      const { LayoutMemoryControls } = await import('@/components/studio/vera-layout-memory')
      setPanel(() => LayoutMemoryControls)
    } catch {
      setFailed(true)
    }
  }
  return (
    <details onToggle={event => { if (event.currentTarget.open && !Panel) void load() }}>
      <summary>My layout preference</summary>
      {Panel ? <Panel {...props} /> : failed
        ? <button type="button" className={props.buttonClass} onClick={load}>Retry loading preferences</button>
        : <p role="status">Loading preferences…</p>}
    </details>
  )
}

type Review = Extract<ReturnType<typeof buildSpaceAdditions>, { next: unknown }> & { snapshot: string }

export default function AuthoringPanel(props: SpaceAuthoringProps & { close: () => void }) {
  const [review, setReview] = useState<Review | null>(null)
  const [conflict, setConflict] = useState(false)
  const destinations = eventDestinations(props.events)
  const snapshot = JSON.stringify([props.base, [...props.palette], destinations])
  const current = review?.snapshot === snapshot ? review : null
  function clear() {
    setReview(null)
    setConflict(false)
  }
  return (
    <AuthoringForm
      destinations={destinations}
      renderMemory={(choice, buttonClass) => <SpaceLayoutPreference choice={choice} buttonClass={buttonClass} />}
      first={!props.base.rows.length}
      reviewing={!!current}
      onClear={clear}
      onClose={props.close}
      onPreview={(words, layout) => {
        clear()
        const plan = buildSpaceAdditions(props.base, props.palette, destinations.map(d => d.slug), words, layout)
        if ('error' in plan) return plan.error
        setReview({ ...plan, snapshot })
        return null
      }}
      onAccept={() => {
        if (!current) return
        const { next } = current
        const applied = 'bench' in next ? props.kind === 'node' && props.apply(next) : props.kind === 'legacy' && props.apply(next)
        if (applied) props.close()
        else {
          setReview(null)
          setConflict(true)
        }
      }}
      spacePreview={current ? (
        <div className="min-w-0 space-y-3 break-words rounded-control border border-border p-3 [overflow-wrap:anywhere]" aria-label="New blocks" role="group">
          <p className="text-meta text-muted">Preview of new blocks</p>
          <div inert className="space-y-3">
            {current.additions.map(({ id, props: content, style }) => (
              <BlockStyleFrame key={id} style={style}>
                {id === 'callout' ? <ContentBlockView id={id} props={content} /> : <DesignBlockView id={id} props={content} />}
              </BlockStyleFrame>
            ))}
          </div>
        </div>
      ) : review || conflict ? <p role="alert">This page changed. Preview again to keep your latest edits.</p> : null}
    />
  )
}
