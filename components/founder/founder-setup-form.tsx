'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChoiceTile } from '@/components/spaces/create-flow/choice-tile'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { isError } from '@/lib/action-result'
import { saveFounderSetup } from '@/lib/founder/pay-first-actions'
import { ThemeUpsellSlot } from './theme-upsell-slot'

// THE OPTIONAL HALF OF THE WELCOME STEP (LIVE-4210, owner card 2026-12-16). Under the setup call: a business name and
// one line on what they offer, both optional, then the look: the theme the Space already wears plus three suggestions,
// "change any time". Nothing here is required; Skip goes straight to the Space.
export function FounderSetupForm({
  spaceId,
  slug,
  initialName,
  initialOffer,
  currentTheme,
  themes,
}: {
  spaceId: string
  slug: string
  initialName: string
  initialOffer: string
  currentTheme: string
  /** The default first, then the suggestions: id, label and one-line pitch. */
  themes: readonly { id: string; label: string; hint: string }[]
}) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [offer, setOffer] = useState(initialOffer)
  const [theme, setTheme] = useState(currentTheme)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function save() {
    setError(null)
    start(async () => {
      const r = await saveFounderSetup({ spaceId, name, offer, theme: theme === currentTheme ? null : theme })
      if (isError(r)) setError(r.error)
      else router.push(`/spaces/${r.data.slug}`)
    })
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-4">
        <Field label="Business name (optional)">
          <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Sunrise Sound Studio" autoComplete="organization" />
        </Field>
        <Field label="What you offer, in one line (optional)">
          <Input value={offer} maxLength={160} onChange={(e) => setOffer(e.target.value)} placeholder="Sound baths and breathwork in Encinitas" />
        </Field>
      </div>

      <div className="grid gap-3">
        <div>
          <h3 className="text-h4 font-bold text-text">Your look (optional)</h3>
          <p className="text-body-sm text-muted">You start in the first one. Change it any time, or leave it for the call.</p>
        </div>
        <div className="grid gap-3 @xl:grid-cols-2" role="group" aria-label="Your look">
          {themes.map((t, i) => (
            <ChoiceTile key={t.id} on={theme === t.id} title={t.label} hint={t.hint} tag={i === 0 ? 'Default' : undefined} onSelect={() => setTheme(t.id)} />
          ))}
        </div>
        <ThemeUpsellSlot spaceId={spaceId} themeId={theme} />
      </div>

      {error ? <p className="text-body-sm text-danger" role="alert">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={save} loading={pending} disabled={pending}>
          {pending ? 'Saving' : 'Save and open my Space'}
        </Button>
        <Button variant="ghost" onClick={() => router.push(`/spaces/${slug}`)} disabled={pending}>
          Skip for now
        </Button>
      </div>
    </div>
  )
}
