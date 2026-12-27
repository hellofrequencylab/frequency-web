'use client'

import { useContext, useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/field'
import { draftEmailFromAsk } from '@/lib/spaces/email-ask-actions'
import { VoiceDraftOn, VoiceInput } from './voice-input'

// "TELL VERA WHAT YOU WANT TO SEND" (EMAIL-152, screens D1 / D2 / P1; ADR-2044). One sentence in, a draft out:
// the action saves Vera's first draft as a campaign draft and the writer opens it, where the owner reads and
// changes it. Nothing sends from here. On any failure the owner keeps their sentence and gets a plain note.

export function VeraAskBox({ spaceId, slug }: { spaceId: string; slug: string }) {
  // EMAIL-161: Hold to speak, when Home wraps the box in <VoiceDraftOn value> (EMAIL_VOICE_DRAFT_ENABLED).
  const voice = useContext(VoiceDraftOn)
  const id = useId()
  const router = useRouter()
  const [ask, setAsk] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    start(async () => {
      const res = await draftEmailFromAsk(spaceId, ask)
      if ('error' in res) {
        setError(res.error)
        return
      }
      router.push(`/spaces/${slug}/settings/email?edit=${encodeURIComponent(res.data.id)}`)
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3" aria-busy={pending}>
      <label htmlFor={id} className="block text-body-sm font-semibold text-text">Tell Vera what you want to send</label>
      <Textarea
        id={id}
        rows={3}
        value={ask}
        maxLength={400}
        onChange={(e) => setAsk(e.target.value)}
        placeholder="Invite last month's guests to Sunday circle"
        disabled={pending}
      />
      {voice && (
        <VoiceInput
          disabled={pending}
          onText={(said) => setAsk((cur) => (cur.trim() ? `${cur.trim()} ${said}` : said).slice(0, 400))}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending} disabled={ask.trim().length < 3}>
          {pending ? 'Vera is writing' : 'Draft it'}
        </Button>
        <p className="text-meta text-muted">You read and change it before anything goes out.</p>
      </div>
      {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
    </form>
  )
}
