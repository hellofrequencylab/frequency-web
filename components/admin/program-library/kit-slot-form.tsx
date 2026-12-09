'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Save } from 'lucide-react'
import { Input, Textarea, Label } from '@/components/ui/field'
import { ImageUpload } from '@/components/ui/image-upload'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { StatusChip } from '@/components/admin/status'
import { isError } from '@/lib/action-result'
import type { KitSlotView } from '@/lib/programs/kit'
import { saveKitSlotAction, startProgramPlanAction } from '@/app/(main)/admin/program-library/actions'

const STATUS_LABEL: Record<KitSlotView['status'], string> = { filler: 'Filler', draft: 'Draft', ready: 'Ready' }
const STATUS_TONE = { filler: 'warning', draft: 'info', ready: 'success' } as const

// One kit slot: the filler prompt shows as the placeholder until someone writes it. Image slots
// upload a picture (or take its URL) plus an optional note, link slots take a URL plus a note; text slots take the words. Saving empties a slot back to filler.
export function KitSlotForm({ channelId, programSlug, slot }: { channelId: string; programSlug: string; slot: KitSlotView }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [imageUrl, setImageUrl] = useState(slot.imageUrl ?? '')

  function submit(fd: FormData) {
    setError(null)
    setSaved(false)
    start(async () => {
      const res = await saveKitSlotAction(fd)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setSaved(true)
      router.refresh()
    })
  }

  const id = `kit-${slot.key}`
  return (
    <form action={submit} className="rounded-lg border border-border p-4">
      <input type="hidden" name="channelId" value={channelId} />
      <input type="hidden" name="programSlug" value={programSlug} />
      <input type="hidden" name="slot" value={slot.key} />
      <div className="mb-2 flex items-center justify-between gap-3">
        <Label htmlFor={slot.kind === 'image' ? undefined : id}>{slot.label}</Label>
        <StatusChip tone={STATUS_TONE[slot.status]} size="sm">
          {STATUS_LABEL[slot.status]}
        </StatusChip>
      </div>

      {slot.kind === 'image' ? (
        <div className="space-y-2">
          {/* Upload straight in, or paste the address of a picture that came in with the Program's design
              system (https://frequencylocal.com/programs/<program>/...). A hidden field carries the value. */}
          <input type="hidden" name="imageUrl" value={imageUrl} />
          <ImageUpload
            label="Picture"
            value={imageUrl || null}
            onChange={(url) => setImageUrl(url ?? '')}
            folder="program-kit"
            hint={slot.fillerText}
            disabled={pending}
          />
          <Textarea name="body" rows={2} aria-label={`${slot.label} note`} defaultValue={slot.body} placeholder={slot.fillerText} />
        </div>
      ) : slot.kind === 'link' ? (
        <div className="space-y-2">
          <Input id={id} name="linkUrl" aria-label={slot.label} defaultValue={slot.linkUrl ?? ''} placeholder="https:// or /journeys/..." />
          <Textarea name="body" rows={2} aria-label={`${slot.label} note`} defaultValue={slot.body} placeholder={slot.fillerText} />
        </div>
      ) : (
        <Textarea id={id} name="body" aria-label={slot.label} rows={slot.body.length > 400 ? 10 : 4} defaultValue={slot.body} placeholder={slot.fillerText} />
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Checkbox name="status" value="ready" defaultChecked={slot.status === 'ready'} label="Ready to use" />
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
          Save
        </Button>
        {saved && !pending ? <span className="text-body-sm text-muted">Saved</span> : null}
        {error ? <span className="text-body-sm text-danger">{error}</span> : null}
      </div>
    </form>
  )
}

export function StartPlanButton({ channelId, programSlug }: { channelId: string; programSlug: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function submit(fd: FormData) {
    setError(null)
    start(async () => {
      const res = await startProgramPlanAction(fd)
      if (isError(res)) {
        setError(res.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <form action={submit} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="channelId" value={channelId} />
      <input type="hidden" name="programSlug" value={programSlug} />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Start the to-do list
      </Button>
      {error ? <span className="text-body-sm text-danger">{error}</span> : null}
    </form>
  )
}
