'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { SectionHeader } from '@/components/ui/section-header'
import { isError } from '@/lib/action-result'
import type { SpacePlan } from '@/lib/calendar/plans'
import type { PlanPlaybook } from '@/lib/calendar/playbooks'
import { PlanBoard } from './plan-board'
import { PlanDrawer } from './plan-drawer'
import { PlanTemplates } from './plan-templates'
import { rotatePrivateCalendarFeed, saveSpacePlan } from './plan-actions'

export function CalendarPlansPanel({
  slug,
  spaceId,
  plans,
  playbooks,
  pencilByPlan,
  initialPlanId,
}: {
  slug: string
  spaceId: string
  plans: SpacePlan[]
  playbooks: PlanPlaybook[]
  /** The date each Plan opens its Production from, so the Spark arrives prefilled (PROG-CAL3). */
  pencilByPlan?: Record<string, string>
  initialPlanId?: string | null
}) {
  const [pending, start] = useTransition()
  const [openPlan, setOpenPlan] = useState<SpacePlan | null>(() => plans.find((plan) => plan.id === initialPlanId) ?? null)
  const [title, setTitle] = useState('')
  const [feedUrl, setFeedUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="space-y-4 pt-2">
      <SectionHeader title="Plans" count={plans.length} />
      <p className="text-body-sm text-muted">
        A Plan is the working record behind dates on their way. Someday Plans with no dates live here too.
      </p>
      <PlanBoard spaceId={spaceId} spaceSlug={slug} plans={plans} pencilByPlan={pencilByPlan} onOpen={setOpenPlan} />
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="New Plan title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Someday idea"
        />
        <Button
          type="button"
          size="sm"
          disabled={pending || !title.trim()}
          onClick={() =>
            start(async () => {
              const res = await saveSpacePlan(slug, null, { title })
              if (isError(res)) setError(res.error)
              else setTitle('')
            })
          }
        >
          Start a plan
        </Button>
      </div>

      <SectionHeader title="Templates" />
      <PlanTemplates slug={slug} playbooks={playbooks} onError={setError} />

      <SectionHeader title="Private team feed" />
      <p className="text-body-sm text-muted">
        A secret link for your team calendar. It is never on the public Space page. Rotate it if it leaks.
      </p>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() =>
          start(async () => {
            const res = await rotatePrivateCalendarFeed(slug)
            if (isError(res)) setError(res.error)
            else setFeedUrl(`${window.location.origin}/calendar/private/${res.data.token}`)
          })
        }
      >
        Make a private feed
      </Button>
      {feedUrl && <p className="break-all text-body-sm text-text">{feedUrl}</p>}
      {error && (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      )}
      <PlanDrawer
        slug={slug}
        plan={openPlan}
        entryId={openPlan ? (pencilByPlan?.[openPlan.id] ?? null) : null}
        open={openPlan !== null}
        onClose={() => setOpenPlan(null)}
      />
    </div>
  )
}
