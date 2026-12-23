'use client'

import { LocalTime } from '@/components/ui/local-time'
import { useState } from 'react'
import { layout, type Mindmap } from '@/lib/mindmap-studio/model'
import { styledMap } from '@/lib/mindmap-studio/guide'
import { Board } from './board'
import { MapCanvas } from './canvas'

/** A map opened from a view link, or from a Space's list when `space` names one. Moving ideas rearranges this page only. Nothing here can save. */
export function SharedMapView({ map, savedAt, space }: { map: Mindmap; savedAt: string; space?: string }) {
  const [doc, setDoc] = useState(map)
  const [active, focus] = useState('root')
  const styled = styledMap(map)
  const node = doc.ideas.find(n => n.id === active) ?? doc.ideas[0]
  return (
    <section aria-label="Shared map" className="space-y-4">
      <p className="text-body-sm text-muted" role="status">
        View only. Shared with you by its owner, last saved <LocalTime iso={savedAt} />. {space ? 'The team of ' + space + ' can view it until the owner stops sharing.' : 'The owner can turn this link off at any time.'}
      </p>
      {styled ? <MapCanvas map={styled} className="h-[clamp(32rem,78vh,60rem)]" /> : <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0"><Board doc={doc} active={node.id} onFocus={focus} onChange={setDoc} /></div>
        <aside className="min-w-0 space-y-3 rounded-card bg-surface p-4 sm:p-6">
          <h2 className="font-semibold [overflow-wrap:anywhere]">{node.label}</h2>
          {node.note && <p className="whitespace-pre-wrap text-body-sm [overflow-wrap:anywhere]">{node.note}</p>}
          {node.url && <a className="block text-body-sm text-primary underline" href={node.url} target="_blank" rel="noopener noreferrer">Open link</a>}
          <h3 className="border-t border-border pt-3 text-body-sm font-semibold">Outline</h3>
          <div className="max-h-[40vh] space-y-1 overflow-auto">
            {layout({ ...doc, ideas: doc.ideas.map(n => ({ ...n, folded: false })) }).map(n => <div key={n.id} className={'rounded-card ' + (n.id === node.id ? 'bg-primary-bg text-primary' : 'text-text')}>
              <button type="button" aria-current={n.id === node.id || undefined}
                className="block min-h-11 w-full rounded-card py-2 pr-2 text-left [overflow-wrap:anywhere]"
                style={{ paddingLeft: Math.min(9, n.depth) * 14 + 12 }} onClick={() => focus(n.id)}>{n.label}</button>
            </div>)}
          </div>
        </aside>
      </div>}
    </section>
  )
}
