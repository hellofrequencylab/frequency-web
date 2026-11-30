'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { isError } from '@/lib/action-result'
import { setServiceHosts } from '@/lib/spaces/booking-actions'

// WHO TAKES EACH SERVICE (client, BOOK-019). For each service the owner ticks the teammates who take
// it and picks how: "By turns" gives each booking to one free teammate, "Together" needs all of them
// free. No one ticked means the service is booked one at a time, the way it always was. Each service
// saves on its own through the canEditProfile-gated setServiceHosts action; the server keeps only
// people on the Space's team, so this form is convenience, not the gate.
//
// COPY: plain labels, no em/en dashes (CONTENT-VOICE §10). Tokens only.

type Mode = 'turns' | 'together'

interface Props {
  spaceId: string
  services: { id: string; name: string }[]
  team: { id: string; name: string }[]
  initial: Record<string, { mode: Mode | null; hostIds: string[] } | undefined>
}

interface Draft {
  hostIds: string[]
  mode: Mode
}

export function BookingServiceHostsForm({ spaceId, services, team, initial }: Props) {
  const router = useRouter()
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      services.map((s) => [s.id, { hostIds: initial[s.id]?.hostIds ?? [], mode: initial[s.id]?.mode ?? 'turns' }]),
    ),
  )
  const [error, setError] = useState<{ id: string; text: string } | null>(null)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [pending, startSave] = useTransition()

  function change(serviceId: string, next: Partial<Draft>) {
    setDrafts((d) => ({ ...d, [serviceId]: { ...d[serviceId], ...next } }))
    setSavedId(null)
    setError(null)
  }

  function save(serviceId: string) {
    const draft = drafts[serviceId]
    setError(null)
    setSavedId(null)
    setSavingId(serviceId)
    startSave(async () => {
      const result = await setServiceHosts(spaceId, serviceId, draft)
      setSavingId(null)
      if (isError(result)) {
        setError({ id: serviceId, text: result.error })
        return
      }
      setSavedId(serviceId)
      router.refresh()
    })
  }

  return (
    <ul className="space-y-4">
      {services.map((service) => {
        const draft = drafts[service.id]
        const saving = pending && savingId === service.id
        return (
          <li key={service.id} className="space-y-4 rounded-card border border-border bg-surface p-5 lift-1 sm:p-6">
            <p className="text-body font-semibold text-text">{service.name}</p>
            <fieldset className="space-y-2">
              <legend className="text-meta font-medium text-muted">Who takes it</legend>
              {team.map((person) => (
                <Checkbox
                  key={person.id}
                  label={person.name}
                  checked={draft.hostIds.includes(person.id)}
                  onChange={(e) =>
                    change(service.id, {
                      hostIds: e.target.checked
                        ? [...draft.hostIds, person.id]
                        : draft.hostIds.filter((id) => id !== person.id),
                    })
                  }
                />
              ))}
            </fieldset>
            {draft.hostIds.length > 1 && (
              <label className="flex flex-col gap-1 sm:max-w-xs">
                <span className="text-meta font-medium text-muted">How they take it</span>
                <Select value={draft.mode} onChange={(e) => change(service.id, { mode: e.target.value as Mode })}>
                  <option value="turns">By turns: one of them takes each booking</option>
                  <option value="together">Together: all of them are in each booking</option>
                </Select>
              </label>
            )}
            {error?.id === service.id && (
              <p className="rounded-card bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger" role="alert">
                {error.text}
              </p>
            )}
            <div className="flex items-center gap-3">
              <Button type="button" disabled={pending} onClick={() => save(service.id)}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" aria-hidden /> Save
                  </>
                )}
              </Button>
              {savedId === service.id && (
                <span className="text-meta text-muted" role="status">
                  Saved
                </span>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
