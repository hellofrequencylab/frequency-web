'use client'

import { useState } from 'react'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { AUTHOR_LAYOUTS, type AuthorWords } from '@/lib/sites/editor/vera-authoring'
import styles from './vera-rail.module.css'

type Layout = keyof typeof AUTHOR_LAYOUTS
export function VeraAuthoring({ destinations, first, reviewing, onPreview, onClear, onAccept, onClose }: {
  destinations: { slug: string; label: string }[]
  first: boolean
  reviewing: boolean
  onPreview: (words: AuthorWords, layout: Layout) => string | null
  onClear: () => void
  onAccept: () => void
  onClose: () => void
}) {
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
  return (
    <section className={styles.root} aria-label="Vera" data-vera-rail>
      <h2>Build from my words</h2>
      <p className={styles.status}>{first ? 'Start this page' : 'Add to the end of this page'} with a heading. A story and invitation each add a section. Your words stay in this editor until you add them to the draft.</p>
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
      {!!destinations.length && <details>
        <summary>Add a button to the invitation</summary>
        <Field label="Button text"><Input maxLength={60} value={words.button} onChange={e => change('button', e.target.value)} /></Field>
        <Field label="Destination">
          <Select value={words.page} onChange={e => change('page', e.target.value)}>
            <option value="">Choose a page</option>
            {destinations.map(p => <option key={p.slug} value={p.slug}>{p.label}</option>)}
          </Select>
        </Field>
      </details>}
      <div className={styles.actions} role="group" aria-label="Preview a layout">
        {(Object.keys(AUTHOR_LAYOUTS) as Layout[]).map(id => (
          <button key={id} type="button" className={styles.btn} aria-pressed={reviewing && layout === id} disabled={!words.title.trim()} onClick={() => preview(id)}>{AUTHOR_LAYOUTS[id]}</button>
        ))}
      </div>
      <p role="status" className={styles.status}>{error || (reviewing ? 'Compare the layouts on your page. Undo removes all the additions together.' : 'Pick a layout to preview your words before adding them.')}</p>
      <div className={styles.actions}>
        {reviewing && <button type="button" className={styles.btn} onClick={onClear}>Show original</button>}
        <button type="button" className={styles.btn} onClick={onClose}>Discard</button>
        <button type="button" className={styles.btn + ' ' + styles.primary} disabled={!reviewing} onClick={onAccept}>Add to draft</button>
      </div>
    </section>
  )
}
