'use client'

import { useState, type ReactNode } from 'react'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { AUTHOR_LAYOUTS, type AuthorWords } from '@/lib/sites/editor/vera-authoring'

type Layout = keyof typeof AUTHOR_LAYOUTS
export type AuthoringProps = {
  spacePreview?: ReactNode
  destinations: { slug: string; label: string }[]
  first: boolean
  reviewing: boolean
  onPreview: (words: AuthorWords, layout: Layout) => string | null
  onClear: () => void
  onAccept: () => void
  onClose: () => void
}

const spaceStyles = {
  root: 'grid min-w-0 gap-3 py-2 text-text',
  status: 'text-meta text-muted',
  actions: 'flex flex-wrap gap-2',
  btn: 'min-h-10 rounded-control border border-border px-3 text-body-sm disabled:opacity-50 aria-pressed:border-primary aria-pressed:font-bold',
  primary: 'bg-primary text-on-primary',
}

// Space uses native controls. Only the website editor imports its rail stylesheet.
export function AuthoringForm({
  destinations, first, reviewing, onPreview, onClear, onAccept, onClose, spacePreview, styles = spaceStyles, renderMemory,
}: AuthoringProps & {
  styles?: Readonly<Record<string, string>>
  renderMemory: (choice: Layout | null, buttonClass: string) => ReactNode
}) {
  const space = spacePreview !== undefined
  const { btn, primary } = styles
  const [words, setWords] = useState<AuthorWords>({ title: '', lead: '', story: '', invite: '', button: '', page: '' })
  const [error, setError] = useState('')
  const [layout, setLayout] = useState<Layout>('theme')
  const change = (field: keyof AuthorWords, value: string) => {
    onClear()
    setError('')
    setWords(previous => ({ ...previous, [field]: value }))
  }
  const preview = (choice: Layout) => {
    setLayout(choice)
    setError(onPreview(words, choice) ?? '')
  }
  const reviewHint = space
    ? 'Review your new blocks below. Undo removes all the additions together.'
    : 'Compare the layouts on your page. Undo removes all the additions together.'
  return (
    <section className={styles.root} aria-label="Vera" data-vera-rail>
      <h2 className={space ? 'text-body-sm font-bold' : undefined}>Build from my words</h2>
      <p className={styles.status}>{first ? 'Start this page' : 'Add to the end of this page'} with a heading. {space ? 'Your introduction and story form one paragraph block. A closing line adds a callout.' : 'A story and invitation each add a section.'} Your words stay in this editor until you add them to the draft.</p>
      <Field label="Heading" hint="What should someone remember?">
        <Input required maxLength={120} value={words.title} onChange={e => change('title', e.target.value)} />
      </Field>
      <Field label="Introduction" hint="Who is this for?">
        <Textarea rows={2} maxLength={280} value={words.lead} onChange={e => change('lead', e.target.value)} />
      </Field>
      <Field label="Story" hint="Up to five paragraphs, one per line.">
        <Textarea rows={4} maxLength={1700} value={words.story} onChange={e => change('story', e.target.value)} />
      </Field>
      <Field label="Closing line" hint="What can the reader do next?">
        <Input maxLength={120} value={words.invite} onChange={e => change('invite', e.target.value)} />
      </Field>
      {(!!destinations.length || !!words.page || !!words.button) && <details>
        <summary>Add a button to the invitation</summary>
        <Field label="Button text"><Input maxLength={60} value={words.button} onChange={e => change('button', e.target.value)} /></Field>
        <Field label="Destination">
          <Select value={words.page} onChange={e => change('page', e.target.value)}>
            <option value="">{space ? 'Choose an event' : 'Choose a page'}</option>
            {words.page && !destinations.some(p => p.slug === words.page) && <option disabled value={words.page}>No longer available</option>}
            {destinations.map(p => <option key={p.slug} value={p.slug}>{p.label}</option>)}
          </Select>
        </Field>
      </details>}
      <div className={styles.actions} role="group" aria-label="Preview a layout">
        {(Object.keys(AUTHOR_LAYOUTS) as Layout[]).map(id => (
          <button key={id} type="button" className={btn} aria-pressed={reviewing && layout === id} disabled={!words.title.trim()} onClick={() => preview(id)}>{AUTHOR_LAYOUTS[id]}</button>
        ))}
      </div>
      <p role="status" className={styles.status}>{error || (reviewing ? reviewHint : 'Pick a layout to preview your words before adding them.')}</p>
      {renderMemory(reviewing ? layout : null, btn)}
      {spacePreview}
      <div className={styles.actions}>
        {reviewing && <button type="button" className={btn} onClick={onClear}>Show original</button>}
        <button type="button" className={btn} onClick={onClose}>Discard</button>
        <button type="button" className={btn + ' ' + primary} disabled={!reviewing} onClick={onAccept}>Add to draft</button>
      </div>
    </section>
  )
}
