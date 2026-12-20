'use client'

import { lazy, Suspense, useState } from 'react'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'

const AuthoringPanel = lazy(() => import('./vera-space-authoring-panel'))

export type SpaceAuthoringProps = {
  palette: ReadonlySet<string>
  events: { href?: string; label: string }[]
  canUndo: boolean
  onUndo: () => void
} & (
  | { kind: 'node'; base: NodeLayout; apply: (next: NodeLayout) => boolean }
  | { kind: 'legacy'; base: BuilderLayout; apply: (next: BuilderLayout) => boolean }
)

export function VeraSpaceAuthoring(props: SpaceAuthoringProps) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-3 min-w-0">
      {open ? (
        <Suspense fallback={<p role="status">Opening Vera…</p>}>
          <AuthoringPanel {...props} close={() => setOpen(false)} />
        </Suspense>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setOpen(true)} className="grow rounded-control border border-border py-2.5 text-body-sm font-semibold text-text">
            Build from my words
          </button>
          {props.canUndo && <button type="button" className="py-2 text-body-sm text-muted" onClick={props.onUndo}>Undo last change</button>}
        </div>
      )}
    </div>
  )
}
