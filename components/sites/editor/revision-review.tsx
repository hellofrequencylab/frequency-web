'use client'

import { formatStamp } from '@/lib/utils'
import { useMemo, useState } from 'react'
import type { SiteLinkMap } from '@/lib/sites/house-theme'
import type { WebsiteEditorState, WebsiteSnapshot } from '@/lib/sites/editor/state'
import { checkDraftLinks, sectionChanges } from '@/lib/sites/editor/revision-review'

export function RevisionReview({ draft, persisted, links, host, onShow }: {
  draft: WebsiteSnapshot
  persisted: WebsiteEditorState
  links: SiteLinkMap
  host: string
  onShow: (slug: string, id: string) => void
}) {
  const [compare, setCompare] = useState('')
  const previous = persisted.versions.find(item => item.id === compare)?.snapshot ?? persisted.published
  const changes = useMemo(() => sectionChanges(draft, previous), [draft, previous])
  const { failures, checked } = useMemo(() => checkDraftLinks(draft, links, host), [draft, links, host])
  const show = (slug: string, id: string) => <button className="min-h-11 font-semibold underline" type="button"
    onClick={() => onShow(slug, id)}>{id ? 'Show section' : 'Open header'}</button>
  return <div className="my-3 divide-y divide-border rounded-card border border-border px-3 text-body-sm">
    <details className="py-2">
      <summary className="cursor-pointer py-2 font-semibold">Compare sections · {changes.length} {changes.length === 1 ? 'change' : 'changes'}</summary>
      {persisted.versions.length > 0 && <fieldset className="flex flex-wrap gap-2 py-2">
        <legend>Compare draft with</legend>
        {[{id: '', label: 'Live site'}, ...persisted.versions.map(item => ({ id: item.id, label: formatStamp(item.createdAt) }))].map(choice =>
          <button type="button" key={choice.id} aria-pressed={choice.id === compare}
            className="min-h-11 rounded-control border border-border px-2 aria-pressed:font-bold aria-pressed:underline"
            onClick={() => setCompare(choice.id)}>{choice.label}</button>)}
      </fieldset>}
      {changes.length === 0 && <p>These sections match.</p>}
      <ul className="max-h-72 divide-y divide-border overflow-auto">
        {changes.map(({slug, label, id, a, b, change}) => <li className="break-words py-3" key={slug + ':' + id}>
          <strong>{label} · {change} · {b?.type ?? a?.type}</strong>
          {a && <p>Before · {a.index + 1} · {a.preview || a.type}</p>}
          {b && <p>Draft · {b.index + 1} · {b.preview || b.type}</p>}
          {b && show(slug, id)}
        </li>)}
      </ul>
    </details>
    <details className="py-2">
      <summary className="cursor-pointer py-2 font-semibold">{failures.length ? 'Review ' + failures.length + (failures.length === 1 ? ' link' : ' links') : 'Link checks · ' + checked + ' checked'}</summary>
      <p>Checks your pages, section anchors and address format. External sites and individual listings stay unopened.</p>
      <ul className="max-h-56 divide-y divide-border overflow-auto">
        {failures.map((issue, i) => <li key={i} className="break-words py-2">
          <strong>{issue.label} · {issue.field.replace(/href$/i, 'Link')}</strong>
          <p>{issue.why}</p>{show(issue.page, issue.id)}
        </li>)}
      </ul>
    </details>
  </div>
}
