'use client'

// Journeys v2 — the author Settings panel (ADR-252, JOURNEYS.md §11). The single home for a
// Journey's identity, delivery, rewards, and publishing — the half of authoring that isn't the
// structure tree. Sits above <JourneyEditor> on /journeys/[slug]/edit and reuses the existing
// owner-checked plan actions (so the season Studio builder can retire). Autosaves: text on blur,
// toggles/selects on change; never blocks the editor.

import { capsLabel } from '@/components/ui/caps-label'
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Globe, Lock, Link2, Award, CalendarClock, Gem, PartyPopper, Trophy, Sparkles, RefreshCw, Repeat, ListOrdered, Video, MapPin, Users, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ImageUpload } from '@/components/ui/image-upload'
import { HeaderImageField } from '@/components/ui/header-image-field'
import { isError, type ActionResult } from '@/lib/action-result'
import { saveJourneyMeta, setJourneyRewards, setJourneyVisibility, setJourneyDelivery, submitJourneyForReview, setJourneyAttributes, setJourneyMeeting, setJourneyHeaderFocus } from '@/app/(main)/journeys/actions'
// The pure meeting coercion, NOT from '@/lib/journey-plans' — that module is `server-only` (it
// opens the service-role client), and this is a client component. lib/journeys/meeting.ts is the
// dependency-free half it re-exports (LIVE-009).
import { normalizeJourneyMeeting } from '@/lib/journeys/meeting'
import type { JourneyMeeting, JourneyTouchpoint } from '@/lib/journeys/meeting'
import { readJourneyCoverFocus } from '@/lib/journeys/header'
import type { PlanStatus, PlanVisibility, StoredVeraReview } from '@/lib/journey-plans'
import { Toggle } from '@/components/admin/toggle'
import { JourneyEventLink } from './journey-event-link'
import { Input, Textarea } from '@/components/ui/field'
import { chipClasses } from '@/components/ui/chip'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { choiceTileClasses } from '@/components/ui/choice-tile'

const DIFFICULTIES = ['gentle', 'standard', 'deep'] as const
// Meeting formats (ADR-302): how a Circle gathers around the Journey. Icon + label per option.
const MEETING_FORMATS = [
  ['virtual', Video, 'Virtual'],
  ['in_person', MapPin, 'In person'],
  ['hybrid', Users, 'Hybrid'],
] as const

/** A blank touchpoint (all fields null) — the starting shape for the Weekend Gathering before the
 *  author fills anything in. The action re-normalizes on save. */
const emptyTouchpoint = (): JourneyTouchpoint => ({
  format: null,
  schedule: null,
  timezone: null,
  location: null,
  link: null,
  notes: null,
  eventId: null,
})

export interface JourneySettingsProps {
  planId: string
  initialTitle: string
  initialSummary: string | null
  initialIntro: string | null
  initialEmoji: string | null
  initialAccent: string | null
  initialVisibility: PlanVisibility
  initialStatus: PlanStatus
  initialCompletionGems: number
  initialCertificateEnabled: boolean
  initialDripIntervalDays: number
  /** Repeats each year (journey_plans.ongoing). Absent = a Journey that ends. */
  initialOngoing?: boolean
  /** Strict step order (JRN-044). Off = learners open steps in any order. */
  initialSequential?: boolean
  /** A team onboarding track is always any order, so the switch is shown off and fixed. */
  orderFixedFree?: boolean
  initialCoverImage: string | null
  /** The saved cover HEADER focal point (CSS object-position "x% y%"). Null/absent = centered. */
  initialCoverFocus?: string | null
  /** The Journey's logo / profile image (square), shown as the header's leading chip. */
  initialLogoImage?: string | null
  /** Header overlay style ('none' | 'shadow' | 'fade', labeled None/Shade/Blend) + optional hex color. */
  initialOverlayStyle?: string | null
  initialOverlayColor?: string | null
  /** Vera's last rank-eligibility review, if this Journey has been published/reviewed. */
  initialReview: StoredVeraReview | null
  // Discovery + delivery attributes (ADR-302).
  initialDifficulty?: string | null
  initialCategory?: string | null
  initialTags?: string[]
  initialDailyMinutes?: number | null
  initialEnrollCap?: number | null
  /** Meeting + format details (ADR-302): how a Circle gathers around the Journey. Defaults to a
   *  normalized empty meeting (all null). */
  initialMeeting?: JourneyMeeting
  /** Hide the title, subtitle, and cover controls — the single-page editor (ADR-301) owns those in
   *  the page header, so the sidebar shows only the rest of the settings. */
  hideIdentity?: boolean
}

export function JourneySettings(props: JourneySettingsProps) {
  const router = useRouter()
  const [, start] = useTransition()
  // JRN-007: a refused or failed save says so (a member-tier gate with no Space, a write error)
  // instead of leaving the author believing a setting stuck.
  const [saveError, setSaveError] = useState<string | null>(null)
  const save = (fn: () => Promise<unknown>) =>
    start(async () => {
      const res = (await fn()) as ActionResult<unknown> | undefined
      if (res && typeof res === 'object' && isError(res)) {
        setSaveError(res.error)
        return
      }
      setSaveError(null)
      router.refresh()
    })

  const [coverImage, setCoverImage] = useState<string | null>(props.initialCoverImage)
  const [logoImage, setLogoImage] = useState<string | null>(props.initialLogoImage ?? null)
  // Header OVERLAY — the shared None / Shade / Blend control (values none/shadow/fade), editable per Journey.
  const [overlayStyle, setOverlayStyle] = useState(props.initialOverlayStyle || 'shadow')
  const [overlayColor, setOverlayColor] = useState(props.initialOverlayColor || '')

  // HEADER FOCUS — where the cover sits in its cropped hero window (a CSS object-position). The SAME
  // reusable control the Space rail uses (ImageFocalPicker): the marker moves live while a drag DEBOUNCES
  // the write (400ms), so a drag never fires a save per pixel. Reposition only; never changes the height.
  const [focus, setFocus] = useState(() => readJourneyCoverFocus(props.initialCoverFocus))
  const [, startFocus] = useTransition()
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onFocusChange = (next: string) => {
    setFocus(next)
    if (focusTimer.current) clearTimeout(focusTimer.current)
    focusTimer.current = setTimeout(() => {
      startFocus(async () => {
        const res = await setJourneyHeaderFocus(props.planId, next)
        setSaveError(isError(res) ? res.error : null)
      })
    }, 400)
  }

  const [gems, setGems] = useState(props.initialCompletionGems)
  const [difficulty, setDifficulty] = useState<string>(props.initialDifficulty ?? '')
  const [category, setCategory] = useState(props.initialCategory ?? '')
  const [tags, setTags] = useState((props.initialTags ?? []).join(', '))
  const [dailyMinutes, setDailyMinutes] = useState(props.initialDailyMinutes ?? 0)
  const [enrollCap, setEnrollCap] = useState(props.initialEnrollCap ?? 0)
  const attrs = (patch: Parameters<typeof setJourneyAttributes>[1]) => save(() => setJourneyAttributes(props.planId, patch))

  // Two touchpoints, one record (ADR-302). The FLAT fields are the mid-week Circle Meetup; the
  // nested `gathering` is the weekend Gathering. Held as one normalized object; every change/blur
  // autosaves the whole meeting through setJourneyMeeting (the action re-normalizes, so partial
  // edits are safe).
  const [meeting, setMeeting] = useState<JourneyMeeting>(() => normalizeJourneyMeeting(props.initialMeeting))
  const saveMeeting = (next: JourneyMeeting) => save(() => setJourneyMeeting(props.planId, next))

  // Circle Meetup edits the flat touchpoint fields in place.
  const patchMeeting = (patch: Partial<JourneyTouchpoint>) => { setMeeting((m) => ({ ...m, ...patch })) }
  const commitMeeting = (patch: Partial<JourneyTouchpoint>) => { const next = { ...meeting, ...patch }; setMeeting(next); saveMeeting(next) }

  // Weekend Gathering edits the nested `gathering` touchpoint. Editing any field for the first time
  // lifts `gathering` from null into a fresh touchpoint; an empty (all-null) gathering is left as a
  // record (the action re-normalizes), which keeps the form's controlled inputs simple.
  const gathering = meeting.gathering
  const patchGathering = (patch: Partial<JourneyTouchpoint>) => {
    setMeeting((m) => ({ ...m, gathering: { ...emptyTouchpoint(), ...m.gathering, ...patch } }))
  }
  const commitGathering = (patch: Partial<JourneyTouchpoint>) => {
    const next = { ...meeting, gathering: { ...emptyTouchpoint(), ...meeting.gathering, ...patch } }
    setMeeting(next)
    saveMeeting(next)
  }
  const [certificate, setCertificate] = useState(props.initialCertificateEnabled)
  const [drip, setDrip] = useState(props.initialDripIntervalDays)
  const [ongoing, setOngoing] = useState(props.initialOngoing ?? false)
  const [sequential, setSequential] = useState(props.initialSequential ?? false)

  // The publish flow is shared with the Inspector rail (ADR-1246), so it lives in one hook below.
  const { visibility, status, review, reviewError, reviewing, celebrate, publishError, changeVisibility, resubmitForReview } =
    useJourneyPublishing({
      planId: props.planId,
      initialVisibility: props.initialVisibility,
      initialStatus: props.initialStatus,
      initialReview: props.initialReview,
    })

  const meta = (patch: Parameters<typeof saveJourneyMeta>[1]) => save(() => saveJourneyMeta(props.planId, patch))

  return (
    <section className="space-y-6">
      <PublishCelebration celebrate={celebrate} error={publishError} />

      {/* Identity — just the Journey title + a one-line summary. Both the icon picker AND the accent-dot
          picker were removed from this rail (owner ask): the Journey's leading mark is the logo/profile
          image below, set through the Loom picker. Hidden in the single-page editor (ADR-301). */}
      {!props.hideIdentity && (
        <div className="min-w-0">
          {/* Both are seamless inline fields that READ as the Journey's title and subtitle, so a
              visible label would put chrome where the design deliberately has none. They carry an
              aria-label instead: the placeholder was the only other name they had, and it is gone
              the moment the Journey is named. */}
          <Input
            variant="seamless"
            aria-label="Journey title"
            defaultValue={props.initialTitle}
            onBlur={(e) => meta({ title: e.target.value })}
            maxLength={120}
            placeholder="Name your Journey"
            className="w-full text-lead font-bold text-text"
          />
          <Input
            variant="seamless"
            aria-label="Journey summary"
            defaultValue={props.initialSummary ?? ''}
            onBlur={(e) => meta({ summary: e.target.value })}
            maxLength={280}
            placeholder="One line on what this is and who it's for"
            className="mt-1 w-full text-body-sm text-muted"
          />
        </div>
      )}

      {/* The story/intro write-up moved out of Settings to sit above the curriculum (ADR-302). */}

      {/* Header images — the wide cover banner (with the same drag-to-focus control every header uses)
          plus a square logo / profile image shown as the header's leading chip. Both open the ONE Loom
          picker, scoped to the author's own uploads. Hidden when the single-page editor (ADR-301) renders
          the cover upload in the page header instead. */}
      {!props.hideIdentity && (
        <div className="space-y-4">
          <HeaderImageField
            label="Cover image"
            value={coverImage}
            onChange={(url) => {
              setCoverImage(url)
              meta({ coverImage: url })
            }}
            focus={focus}
            onFocusChange={onFocusChange}
            aspect={16 / 6}
            scopeKey="mine"
            hint="Wide banner shown across the top of the Journey and on its cards."
          />
          <div className="w-[11rem]">
            <ImageUpload
              label="Logo or profile image"
              value={logoImage}
              onChange={(url) => {
                setLogoImage(url)
                meta({ logoImage: url })
              }}
              folder="journey-logos"
              scopeKey="mine"
              kinds={['image', 'icon']}
              noUrlPaste
              hint="The Journey's leading mark. Opens the Loom to pick an image or icon, or upload your own."
            />
          </div>
          {/* Header overlay — the shared None / Shade / Blend control (ADR-794). None keeps a clean photo,
              Shade darkens it, Blend fades it into the page; Shade/Blend take a pickable color. Autosaves. */}
          <div>
            <span className={capsLabel('mb-1 block text-2xs font-semibold text-muted')}>Header overlay</span>
            <div className="flex flex-wrap gap-2">
              {([['none', 'None'], ['shadow', 'Shade'], ['fade', 'Blend']] as const).map(([v, label]) => {
                const active = overlayStyle === v
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => { setOverlayStyle(v); meta({ headerOverlayStyle: v }) }}
                    aria-pressed={active}
                    className={choiceTileClasses(active, 'rounded-control px-3 py-1.5 text-body-sm font-medium')}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            {overlayStyle !== 'none' && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Overlay color"
                  // token-ok: native color input requires a hex value (picker starting swatch, not UI chrome)
                  value={overlayColor || (overlayStyle === 'shadow' ? '#111111' : '#fbf8f1')}
                  onChange={(e) => { setOverlayColor(e.target.value); meta({ headerOverlayColor: e.target.value }) }}
                  className="h-8 w-12 cursor-pointer rounded border border-border bg-surface"
                />
                <span className="text-meta text-subtle">Overlay color</span>
                {overlayColor && (
                  <button type="button" onClick={() => { setOverlayColor(''); meta({ headerOverlayColor: null }) }} className="text-meta text-subtle transition-colors hover:text-text">
                    Reset
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delivery + rewards */}
      <div className="space-y-2.5">
        <p className={capsLabel('text-2xs font-semibold text-muted')}>Delivery and rewards</p>
        <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className={capsLabel('inline-flex items-center gap-1.5 text-2xs font-semibold text-muted')}>
            <Gem className="h-3.5 w-3.5" /> Completion Gems
          </span>
          <Input
            type="number"
            min={0}
            max={100}
            value={gems}
            onChange={(e) => setGems(Number(e.target.value))}
            onBlur={() => save(() => setJourneyRewards(props.planId, gems))}
            className="px-2.5 py-1.5"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={capsLabel('inline-flex items-center gap-1.5 text-2xs font-semibold text-muted')}>
            <CalendarClock className="h-3.5 w-3.5" /> Phase drip (days)
          </span>
          <Input
            type="number"
            min={1}
            max={30}
            value={drip}
            onChange={(e) => setDrip(Number(e.target.value))}
            onBlur={() => save(() => setJourneyDelivery(props.planId, { dripIntervalDays: drip }))}
            className="px-2.5 py-1.5"
          />
          <span className="text-2xs text-muted">30 opens one phase on the same date each month.</span>
        </label>
        </div>
        {/* Ongoing (owner, 2026-10-07): the cycle starts again at phase 1 instead of ending. */}
        <div className="flex items-center justify-between gap-3 rounded-control border border-border bg-canvas px-3 py-2.5">
          <span className="flex min-w-0 flex-col">
            <span className="inline-flex items-center gap-1.5 text-body-sm font-medium text-text">
              <Repeat className="h-4 w-4 text-primary-strong" aria-hidden /> Repeats each year
            </span>
            <span className="text-2xs text-muted">After the last phase it starts again at phase 1, so people can join any time.</span>
          </span>
          <Toggle
            checked={ongoing}
            ariaLabel="Repeats each year"
            onChange={(next) => {
              setOngoing(next)
              save(() => setJourneyDelivery(props.planId, { ongoing: next }))
            }}
          />
        </div>
        {/* Step order (JRN-044, owner 2026-12-15): any order by default; the host can require the order. */}
        <div className="flex items-center justify-between gap-3 rounded-control border border-border bg-canvas px-3 py-2.5">
          <span className="flex min-w-0 flex-col">
            <span className="inline-flex items-center gap-1.5 text-body-sm font-medium text-text">
              <ListOrdered className="h-4 w-4 text-primary-strong" aria-hidden /> Steps in order
            </span>
            <span className="text-2xs text-muted">
              {props.orderFixedFree
                ? 'Team training is always open in any order, so people can jump to what they need.'
                : sequential
                  ? 'Each step opens once the step before it is done.'
                  : 'People can open any step in a week that has started, in any order.'}
            </span>
          </span>
          <Toggle
            checked={props.orderFixedFree ? false : sequential}
            ariaLabel="Steps in order"
            disabled={props.orderFixedFree}
            onChange={(next) => {
              setSequential(next)
              save(() => setJourneyDelivery(props.planId, { sequential: next }))
            }}
          />
        </div>
        {/* Certificate — a proper on/off switch (the shared settings Toggle), in its own clear row
            so the control isn't cramped beside the number inputs. */}
        <div className="flex items-center justify-between gap-3 rounded-control border border-border bg-canvas px-3 py-2.5">
          <span className="flex min-w-0 flex-col">
            <span className="inline-flex items-center gap-1.5 text-body-sm font-medium text-text">
              <Award className="h-4 w-4 text-rank-gold" aria-hidden /> Certificate
            </span>
            <span className="text-2xs text-muted">A printable certificate when someone finishes.</span>
          </span>
          <Toggle
            checked={certificate}
            ariaLabel="Completion certificate"
            onChange={(next) => {
              setCertificate(next)
              save(() => setJourneyDelivery(props.planId, { certificateEnabled: next }))
            }}
          />
        </div>
      </div>

      {/* Publish / visibility */}
      <div className="space-y-2.5">
        <p className={capsLabel('text-2xs font-semibold text-muted')}>Who can see it</p>
        <div className="flex flex-wrap items-center gap-2 text-meta">
        <SegmentedControl
          size="xs"
          label="Who can see it"
          value={visibility}
          onChange={changeVisibility}
          segments={([
            ['private', Lock, 'Just me'],
            ['unlisted', Link2, 'Anyone with the link'],
            ['public', Globe, 'Community library'],
          ] as const).map(([v, Icon, label]) => ({
            value: v,
            className: 'px-2',
            label: (
              <>
                <Icon className="h-3 w-3" aria-hidden /> {label}
              </>
            ),
          }))}
        />
        {visibility === 'public' && status === 'pending' && (
          <span className="inline-flex items-center gap-1 rounded-pill bg-warning-bg px-2.5 py-1 text-warning">In review</span>
        )}
        </div>
      </div>

      {/* Discovery + delivery attributes (ADR-302) */}
      <div className="space-y-2.5">
        <p className={capsLabel('text-2xs font-semibold text-muted')}>More</p>

        <div>
          <span className="mb-1 block text-2xs font-medium text-muted">Difficulty</span>
          <div className="flex flex-wrap gap-1.5">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => { const next = difficulty === d ? '' : d; setDifficulty(next); attrs({ difficulty: next || null }) }}
                aria-pressed={difficulty === d}
                className={chipClasses(difficulty === d, 'px-2.5 py-1 text-meta capitalize')}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-2xs font-medium text-muted">Category</span>
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            onBlur={() => attrs({ category: category || null })}
            placeholder="e.g. Rest and recovery"
            className="px-2.5 py-1.5"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-2xs font-medium text-muted">Tags (comma-separated)</span>
          <Input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            onBlur={() => attrs({ tags: tags.split(',').map((t) => t.trim()).filter(Boolean) })}
            placeholder="e.g. sleep, calm, screens"
            className="px-2.5 py-1.5"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-2xs font-medium text-muted">Minutes a day</span>
            <Input
              type="number"
              min={0}
              max={600}
              value={dailyMinutes || ''}
              onChange={(e) => setDailyMinutes(Number(e.target.value))}
              onBlur={() => attrs({ dailyMinutes: dailyMinutes || null })}
              placeholder="optional"
              className="px-2.5 py-1.5"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-2xs font-medium text-muted">Max people</span>
            <Input
              type="number"
              min={0}
              value={enrollCap || ''}
              onChange={(e) => setEnrollCap(Number(e.target.value))}
              onBlur={() => attrs({ enrollCap: enrollCap || null })}
              placeholder="no limit"
              className="px-2.5 py-1.5"
            />
            <span className="text-2xs text-muted">A Run of about 8 to 12 keeps real accountability.</span>
          </label>
        </div>
      </div>

      {/* Two touchpoints (ADR-302) — how a Circle gathers around the Journey. The Circle Meetup is the
          mid-week check-in; the Weekend Gathering is the weekend social event whose purpose the group
          chooses. Both share the same controls and persist through one setJourneyMeeting call (the
          flat fields for the Meetup, the nested `gathering` for the Gathering). */}
      <div className="space-y-5">
        <p className={capsLabel('text-2xs font-semibold text-muted')}>How the Circle gathers</p>

        {/* Circle Meetup — the mid-week touchpoint, on the flat fields. */}
        <TouchpointForm
          planId={props.planId}
          title="Circle Meetup"
          hint="The mid-week check-in where the Circle keeps the Journey on track."
          touchpoint={meeting}
          onPatch={patchMeeting}
          onCommit={commitMeeting}
        />

        {/* Weekend Gathering — the weekend touchpoint, on the nested `gathering`. Same controls. */}
        <TouchpointForm
          planId={props.planId}
          title="Weekend Gathering"
          hint="The weekend social event. The group chooses what it is for: a meal, a walk, a project, or just time together."
          touchpoint={gathering}
          onPatch={patchGathering}
          onCommit={commitGathering}
        />
      </div>

      {/* Vera's rank gate — coaching for the author. Publishing is open; this is only about
          whether finishing this Journey can count toward season rank. Shown once it's public. */}
      {visibility === 'public' && (review || reviewing || reviewError) && (
        <VeraRankPanel review={review} error={reviewError} reviewing={reviewing} onResubmit={resubmitForReview} />
      )}

      {saveError && (
        <p
          role="alert"
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-card border border-danger/50 bg-danger-bg px-4 py-3 text-body-sm font-medium text-danger lift-3"
        >
          {saveError}
        </p>
      )}
    </section>
  )
}

/** What the publish flow tells the author right after a change of visibility. */
export type PublishCelebration = null | 'live' | 'review'

/**
 * The publish flow (docs/JOURNEYS.md §11–§12): visibility + the moderation state it resolves to +
 * Vera's rank-eligibility gate. ONE copy, used by this editor and by the Inspector rail's settings
 * module (ADR-1246), so the two surfaces cannot celebrate, revert, or re-review differently.
 */
export function useJourneyPublishing({
  planId,
  initialVisibility,
  initialStatus,
  initialReview,
}: {
  planId: string
  initialVisibility: PlanVisibility
  initialStatus: PlanStatus
  initialReview: StoredVeraReview | null
}) {
  const router = useRouter()
  const [, start] = useTransition()
  const [visibility, setVisibility] = useState<PlanVisibility>(initialVisibility)
  const [status, setStatus] = useState<PlanStatus>(initialStatus)
  const [celebrate, setCelebrate] = useState<PublishCelebration>(null)
  // JRN-005: a refused publish (not ready, a paid-only listing) says why instead of quietly reverting.
  const [publishError, setPublishError] = useState<string | null>(null)

  // Vera's rank-eligibility gate: the verdict + coaching, refreshed on publish/resubmit.
  const [review, setReview] = useState<StoredVeraReview | null>(initialReview)
  const [reviewing, setReviewing] = useState(false)

  const [reviewError, setReviewError] = useState<string | null>(null)
  const request = useRef(0)
  const connectivityError = 'Vera could not confirm the rank review. Refresh and try again.'

  const changeVisibility = (v: PlanVisibility) => {
    const current = ++request.current
    const prev = visibility
    setVisibility(v)
    setPublishError(null)
    setCelebrate(null)
    setReview(null)
    setReviewError(null)
    setReviewing(v === 'public')
    start(async () => {
      try {
        const res = await setJourneyVisibility(planId, v)
        if (current !== request.current) return
        if (isError(res)) {
          setVisibility(prev)
          setPublishError(res.error)
          if (prev === 'public') setReviewError(connectivityError)
        } else {
          setStatus(res.data.status)
          if (v === 'public') {
            setCelebrate(res.data.status === 'approved' ? 'live' : 'review')
            setTimeout(() => setCelebrate(null), 3500)
            setReview(res.data.review)
            setReviewError(res.data.reviewError ?? null)
          }
        }
      } catch {
        if (current !== request.current) return
        setVisibility(prev)
        setPublishError('Could not confirm visibility. Refresh and try again.')
        if (prev === 'public') setReviewError(connectivityError)
      } finally {
        if (current === request.current) {
          setReviewing(false)
          router.refresh()
        }
      }
    })
  }

  // Do not display a prior approval during a retry, or restore one after a
  // visibility change supersedes the review.
  const resubmitForReview = () => {
    if (reviewing || visibility !== 'public') return
    const current = ++request.current
    setReview(null)
    setReviewError(null)
    setReviewing(true)
    start(async () => {
      try {
        const res = await submitJourneyForReview(planId)
        if (current !== request.current) return
        if (isError(res)) setReviewError(res.error)
        else setReview(res.data.review)
      } catch {
        if (current === request.current) setReviewError(connectivityError)
      } finally {
        if (current === request.current) {
          setReviewing(false)
          router.refresh()
        }
      }
    })
  }

  return { visibility, status, review, reviewError, reviewing, celebrate, publishError, changeVisibility, resubmitForReview }
}

/** The moment-after-publish banner: live in the library, or submitted for a Guide's review. */
export function PublishCelebration({ celebrate, error }: { celebrate: PublishCelebration; error?: string | null }) {
  if (error) {
    return (
      <p role="alert" className="rounded-card border border-danger/50 bg-danger-bg px-4 py-3 text-body-sm font-medium text-danger">
        {error}
      </p>
    )
  }
  if (celebrate === 'live') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-success/50 bg-success-bg px-4 py-3 text-body-sm font-medium text-success">
        <PartyPopper className="h-5 w-5 shrink-0" /> Live in the community library. Anyone can adopt it now.
      </div>
    )
  }
  if (celebrate === 'review') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-warning/50 bg-warning-bg px-4 py-3 text-body-sm font-medium text-warning">
        <PartyPopper className="h-5 w-5 shrink-0" /> Submitted. A Guide reviews it, then it goes live in the library.
      </div>
    )
  }
  return null
}

/** One touchpoint's form (ADR-302) — the same set of controls for the Circle Meetup and the Weekend
 *  Gathering: format, schedule + timezone, the format-fitted location/join-link, a linked event, and
 *  notes. `touchpoint` may be null (a Gathering that hasn't been started); a blank touchpoint renders
 *  with empty fields. All tokens only; no hex, no hardcoded sizes. */
function TouchpointForm({
  planId,
  title,
  hint,
  touchpoint,
  onPatch,
  onCommit,
}: {
  planId: string
  title: string
  hint: string
  touchpoint: JourneyTouchpoint | null
  /** Update local state without saving (text-field onChange). */
  onPatch: (patch: Partial<JourneyTouchpoint>) => void
  /** Update local state and autosave (toggles, blur). */
  onCommit: (patch: Partial<JourneyTouchpoint>) => void
}) {
  const t = touchpoint
  const format = t?.format ?? null
  return (
    <div className="space-y-2.5 rounded-card border border-border bg-canvas/40 p-3">
      <div>
        <p className="text-body-sm font-semibold text-text">{title}</p>
        <p className="mt-0.5 text-2xs text-muted">{hint}</p>
      </div>

      <div>
        <span className="mb-1 block text-2xs font-medium text-muted">Format</span>
        <div className="flex flex-wrap gap-1.5">
          {MEETING_FORMATS.map(([value, Icon, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => onCommit({ format: format === value ? null : value })}
              aria-pressed={format === value}
              className={chipClasses(format === value, 'inline-flex items-center gap-1.5 px-2.5 py-1 text-meta')}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
        {format && (
          <p className="mt-1.5 text-2xs text-muted">
            {format === 'virtual' && 'People join online. Add a join link below.'}
            {format === 'in_person' && 'People meet in person. Add a location below.'}
            {format === 'hybrid' && 'Some join online, some in person. Add both a location and a join link.'}
          </p>
        )}
      </div>

      {/* Schedule + its timezone, side by side so "when" reads as one thing. */}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="flex flex-col gap-1">
          <span className="inline-flex items-center gap-1.5 text-2xs font-medium text-muted">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden /> Schedule
          </span>
          <Input
            value={t?.schedule ?? ''}
            onChange={(e) => onPatch({ schedule: e.target.value })}
            onBlur={(e) => onCommit({ schedule: e.target.value })}
            maxLength={120}
            placeholder="e.g. Sundays 7pm"
            className="px-2.5 py-1.5"
          />
        </label>
        <label className="flex flex-col gap-1 sm:w-28">
          <span className="inline-flex items-center gap-1.5 text-2xs font-medium text-muted">
            <Clock className="h-3.5 w-3.5" aria-hidden /> Timezone
          </span>
          <Input
            value={t?.timezone ?? ''}
            onChange={(e) => onPatch({ timezone: e.target.value })}
            onBlur={(e) => onCommit({ timezone: e.target.value })}
            maxLength={40}
            placeholder="e.g. ET"
            className="px-2.5 py-1.5"
          />
        </label>
      </div>

      {(format === 'in_person' || format === 'hybrid') && (
        <label className="flex flex-col gap-1">
          <span className="inline-flex items-center gap-1.5 text-2xs font-medium text-muted">
            <MapPin className="h-3.5 w-3.5" aria-hidden /> Location
          </span>
          <Input
            value={t?.location ?? ''}
            onChange={(e) => onPatch({ location: e.target.value })}
            onBlur={(e) => onCommit({ location: e.target.value })}
            maxLength={200}
            placeholder="e.g. The community hall, 14 Main St"
            className="px-2.5 py-1.5"
          />
        </label>
      )}

      {(format === 'virtual' || format === 'hybrid') && (
        <label className="flex flex-col gap-1">
          <span className="inline-flex items-center gap-1.5 text-2xs font-medium text-muted">
            <Video className="h-3.5 w-3.5" aria-hidden /> Join link
          </span>
          <Input
            type="url"
            value={t?.link ?? ''}
            onChange={(e) => onPatch({ link: e.target.value })}
            onBlur={(e) => onCommit({ link: e.target.value })}
            maxLength={500}
            placeholder="https://"
            className="px-2.5 py-1.5"
          />
        </label>
      )}

      {/* Link or create an event this touchpoint ties to (stores eventId via setJourneyMeeting). */}
      <JourneyEventLink
        planId={planId}
        eventId={t?.eventId ?? null}
        onChange={(eventId) => onCommit({ eventId })}
      />

      <label className="flex flex-col gap-1">
        <span className="text-2xs font-medium text-muted">Notes</span>
        <Textarea
          value={t?.notes ?? ''}
          onChange={(e) => onPatch({ notes: e.target.value })}
          onBlur={(e) => onCommit({ notes: e.target.value })}
          maxLength={500}
          rows={2}
          placeholder="Any other details people should know before they join"
          className="resize-none px-2.5 py-1.5"
        />
      </label>
    </div>
  )
}

/** Vera's rank-eligibility verdict + coaching. Three faces: approved (in the ranked library),
 *  rejected (notes to fix, with a resubmit), and pending (Vera couldn't reach a verdict — try
 *  again). All tokens only; no hex, no hardcoded sizes. */
export function VeraRankPanel({
  review,
  error,
  reviewing,
  onResubmit,
}: {
  review: StoredVeraReview | null
  error?: string | null
  reviewing: boolean
  onResubmit: () => void
}) {
  if (reviewing) {
    return (
      <div className="flex items-center gap-2 rounded-card border border-border bg-canvas px-4 py-3 text-body-sm text-muted">
        <Sparkles className="h-4 w-4 shrink-0 animate-pulse text-primary-strong" aria-hidden /> Vera is reading your
        Journey to see if it can count toward rank.
      </div>
    )
  }
  if (error) {
    return (
      <div className="space-y-2">
        <p role="alert" className="text-body-sm text-danger">{error}</p>
        <Button type="button" onClick={onResubmit} variant="secondary" size="sm">Retry rank review</Button>
      </div>
    )
  }
  if (!review) return null

  const approved = review.status === 'approved'
  const pending = review.status === 'pending'

  const tone = approved
    ? { border: 'border-success/50', bg: 'bg-success-bg', text: 'text-success', Icon: Trophy }
    : pending
      ? { border: 'border-border', bg: 'bg-canvas', text: 'text-muted', Icon: Sparkles }
      : { border: 'border-warning/50', bg: 'bg-warning-bg', text: 'text-warning', Icon: Sparkles }

  const headline = approved
    ? 'Vera approved this Journey for season rank. Library publication is reviewed separately.'
    : pending
      ? "Vera couldn't reach a verdict this time, so it isn't counting toward rank yet."
      : "Vera's notes before this can count toward rank:"

  return (
    <div className={`space-y-3 rounded-xl border ${tone.border} ${tone.bg} px-4 py-3`}>
      <p className={`flex items-start gap-2 text-body-sm font-medium ${tone.text}`}>
        <tone.Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {headline}
      </p>
      {review.feedback.length > 0 && (
        <ul className="space-y-1.5 text-body-sm text-text">
          {review.feedback.map((line, i) => (
            <li key={i} className="flex gap-2">
              <span aria-hidden className="select-none text-subtle">·</span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" onClick={onResubmit} variant="secondary" size="sm">
        <RefreshCw className="h-4 w-4" aria-hidden />
        {approved ? 'Review my changes' : pending ? 'Retry rank review' : 'Revise and submit for review'}
      </Button>
    </div>
  )
}
