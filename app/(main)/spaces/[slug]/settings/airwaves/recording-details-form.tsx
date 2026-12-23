'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/field'
import { detailsForm, readRecordingDetails, type RecordingDetailsErrors, type RecordingDetailsForm as Form } from '@/lib/airwaves/recording-details'
import type { Recording } from '@/lib/airwaves/types'
import { saveRecordingDetailsAction } from './actions'

/** Edit what people read about a recording: its title, description, transcript and chapters. Shown to the
 *  people who may upload here; the save checks that again. A refused save keeps everything typed. */
export function RecordingDetailsForm({ slug, recording, onSaved, onClose }: { slug: string; recording: Recording; onSaved: (saved: Recording) => void; onClose: () => void }) {
  const [form, setForm] = useState<Form>(() => detailsForm(recording))
  const [errors, setErrors] = useState<RecordingDetailsErrors>({})
  const [message, setMessage] = useState('')
  const [pending, startTransition] = useTransition()
  const set = (key: keyof Form) => (e: { target: { value: string } }) => {
    setForm(prev => ({ ...prev, [key]: e.target.value }))
    setErrors(prev => ({ ...prev, [key]: undefined }))
  }
  const save = () => {
    setMessage('')
    const checked = readRecordingDetails(form, recording)
    if ('errors' in checked) { setErrors(checked.errors); return }
    startTransition(async () => {
      try {
        const res = await saveRecordingDetailsAction(slug, recording.id, form)
        if (res.ok) { onSaved(res.value); return }
        setErrors(res.fields ?? {})
        setMessage(res.error)
      } catch { setMessage('Your changes did not save. Try again.') }
    })
  }
  return (
    <form className="space-y-4 rounded-control border border-border p-4" aria-label={`Edit ${recording.title}`} onSubmit={e => { e.preventDefault(); save() }}>
      <Field label="Title" error={errors.title}>
        <Input value={form.title} onChange={set('title')} disabled={pending} aria-invalid={!!errors.title} />
      </Field>
      <Field label="Description" error={errors.description}>
        <Textarea rows={4} value={form.description} onChange={set('description')} disabled={pending} aria-invalid={!!errors.description} />
      </Field>
      <Field label="Chapters" hint="One per line, a time then a name, like 12:30 The second song." error={errors.chapters}>
        <Textarea rows={5} value={form.chapters} onChange={set('chapters')} disabled={pending} aria-invalid={!!errors.chapters} />
      </Field>
      <Field label="Transcript" error={errors.transcript}>
        <Textarea rows={8} value={form.transcript} onChange={set('transcript')} disabled={pending} aria-invalid={!!errors.transcript} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>{pending ? 'Saving' : 'Save'}</Button>
        <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={onClose}>Cancel</Button>
      </div>
      {message && <p role="alert" className="text-meta text-danger">{message}</p>}
    </form>
  )
}
