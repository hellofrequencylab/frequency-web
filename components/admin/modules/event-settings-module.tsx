'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { Check, ImagePlus } from 'lucide-react'
import { Input, labelClasses } from '@/components/ui/field'
import { RailAutosaveForm, useRailSaveNow, useRailSaveSoon, useRailSaveState } from '@/components/admin/rail/rail-autosave-form'
import { RailManifestFields, type RailManifestFieldsProps } from '@/components/admin/rail/rail-manifest-fields'
import { RailManifestRepeat } from '@/components/admin/rail/rail-manifest-repeat'
import { Radio } from '@/components/ui/radio'
import { Button } from '@/components/ui/button'
import { scopeAfterSave, seriesWritePlan, type SeriesScope } from '@/lib/events/series-scope'
import { ticketSellerVerdict } from '@/lib/events/ticket-eligibility'
import { createClient } from '@/lib/supabase/client'
import {
  getEventAdminData,
  getEventCoreStats,
  updateEventSettings,
  updateEventPermalink,
  removeEventPoster,
  setEventGalleryImages,
  uploadEventGalleryImage,
  // Aliased: it's a server action, not a React hook — the `use*` name would trip the
  // rules-of-hooks lint when called inside a callback.
  useEventPosterAsCover as promotePosterToCover,
} from '@/app/(main)/events/admin-actions'
import { EventCoreStatsCards } from '@/components/events/event-core-stats'
import type { EventCoreStats } from '@/lib/events/event-stats-core'
import { MultiImageUpload } from '@/components/ui/multi-image-upload'
import { Banner } from '@/components/admin/status'
import { EventLoomPicker } from '@/components/admin/modules/event-loom-picker'
import { VenueAutocomplete } from '@/components/admin/venue-autocomplete'
import { EventHeaderControls } from '@/components/admin/modules/event-header-controls'
import { EventCohostChooser } from '@/components/admin/modules/event-cohost-chooser'
import { EventZoomButton } from '@/components/admin/modules/event-zoom-button'
import { KeptDatesNotice } from '@/components/admin/modules/event-kept-dates-notice'
import { EventPlacementField } from '@/components/events/event-placement-field'
import { EventShareField } from '@/components/events/event-share-field'
import { EventRevenueSplitField } from '@/components/events/event-revenue-split-field'
import { readEventHeroHeight } from '@/lib/events/hero-height'
import { readEventCoverAspect } from '@/lib/events/cover-aspect'
import { readEventCoverFocus } from '@/lib/events/cover-focus'
import { CHECK_IN_HELP } from '@/lib/events/checkin-enabled'
import { MARKET_LISTING_HELP } from '@/lib/events/market-listing'
import { SPECIAL_INSTRUCTIONS_HELP } from '@/lib/events/special-instructions'
import type { PlaceResult } from '@/lib/geocode'
import type { FieldDef } from '@/lib/studio/kernel/manifest'
import {
  EVENT_RAIL,
  EVENT_REPEAT_CAPS,
  eventRailValues,
  eventRepeatRows,
  eventSettingsFormData,
  eventSettingsGroups,
  eventVisibilityField,
  type EventPin,
  type EventRailValues,
  type EventRepeatPath,
  type EventRepeatRows,
} from './event-rail-plan'
import { useEntityRailRead } from './entity-rail-data'

// In-place "Event settings" (EMBEDDED-ADMIN.md / ADR-133) on /events/[slug]. This is the SINGLE host
// field editor for the event (the old Place & Time and Engage editor modules folded in here). The rail
// section header is the single title. Every field autosaves and reflects on the page live (text on
// blur, a choice instantly). Images self-save through their own actions; the permalink keeps its own
// action (a rename redirects the page).
//
// THE FIELDS COME FROM THE MANIFEST (ADR-1240, ADR-1281). This module declares no field: `EVENT_RAIL`
// is EVENT_MANIFEST filtered through the kernel's `railForm()` for the columns each save path writes,
// so a label, a kind, an option, or a placement changed on the manifest changes here with no edit to
// this file. The settings form is the plan's fields grouped by manifest section, headed by the
// manifest's own section titles. What this file adds is the six COMPOSITES the plan names
// (`EVENT_COMPOSITES`): the gallery, the venue search, the map pin, co-hosts, placement, and sharing.
//
// THE `details` BAG IS EDITABLE HERE NOW (ADR-1309). Everything Vera harvests off a flyer lands in
// `events.details` and renders as its own movable block, and none of it had an editor anywhere: the
// two lists (Good to know, Sponsors) are ordinary manifest fields the widened writes list now
// carries, and the four collections (Pricing, Schedule, Links, Details) come through the plan's
// `repeats` and render as `RailManifestRepeat` list editors under their manifest section.
//
// HOW THE SETTINGS SAVE READS ITS VALUES. The form's action ignores the FormData snapshot the rail hands
// it and builds the action's FormData from `values` through the plan's key map (camelCase paths to the
// action's snake_case keys, a checkbox always present as on/off) plus the pin. The form still decides
// WHEN (text on blur, a choice instantly); a venue pick or a pin drag commits through `useRailSaveNow`.

// maplibre must never run on the server → dynamically imported, client-only.
const EventLocationPicker = dynamic(() => import('@/components/events/event-location-picker'), {
  ssr: false,
  loading: () => (
    <div className="h-56 w-full animate-pulse rounded-card border border-border bg-surface-elevated" />
  ),
})

type EventData = NonNullable<Awaited<ReturnType<typeof getEventAdminData>>>

const fieldLabel = labelClasses

/** Ghost text is the surface's, not the manifest's (see FieldControlProps.placeholder). */
const PLACEHOLDERS: Record<string, string> = {
  capacity: 'Any',
  priceCents: 'Free',
  onlineUrl: 'https://…',
  venueName: 'e.g. Torus Co.',
}

/** Standing guidance under a control. Also the surface's. */
const HINTS: Record<string, string> = {
  hideAddress: 'People browsing see the city only. The venue, street, map pin, and directions show after they RSVP or get a ticket.',
  rsvpRequiresApproval:
    'Requests land in your approval queue instead of taking a spot straight away. A full event still sends approved people to the waitlist.',
  checkInEnabled: CHECK_IN_HELP,
  marketListed: MARKET_LISTING_HELP,
  'details.specialInstructions': SPECIAL_INSTRUCTIONS_HELP,
  'details.replayUrl': 'A link to the recording. Once it is set, everyone who saved a seat gets it in one email, whether or not they came.',
}

const [COVER, MORE_PHOTOS] = EVENT_RAIL.gallery.fields
const [PERMALINK] = EVENT_RAIL.permalink.fields
const GROUPS = eventSettingsGroups()

/** A human one-line location string composed from a venue pick, so the public page's location line
 *  and the Maps deep link still have text even though the structured fields are hidden. */
function composeLocation(p: PlaceResult): string {
  const head = p.name ?? p.street
  const parts = [head, p.city, p.region].filter(Boolean) as string[]
  const seen = new Set<string>()
  const line = parts.filter((x) => (seen.has(x) ? false : (seen.add(x), true))).join(', ')
  return line || p.label
}

export function EventSettingsModule() {
  const pathname = usePathname()
  const slug = pathname.match(/^\/events\/([^/]+)/)?.[1] ?? null
  // The first read comes from the rail's one bundled request (ADR-1685); a reload calls the getter.
  const readAdmin = useEntityRailRead('event', 'admin', getEventAdminData)
  const readCoreStats = useEntityRailRead('event', 'coreStats', getEventCoreStats)

  const [data, setData] = useState<EventData | null>(null)
  const [engage, setEngage] = useState<EventCoreStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!slug) return
    let active = true
    readAdmin(slug)
      .then((d) => {
        if (active) {
          setData(d)
          setLoading(false)
        }
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    // Core stats — its own read; failure just hides the box. Same shape the Manage
    // dashboard leads with (lib/events/event-stats), rendered via the shared component.
    readCoreStats(slug)
      .then((e) => {
        if (active) setEngage(e)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [slug, readAdmin, readCoreStats])

  if (!slug) return null
  if (loading) {
    return <div className="h-64 animate-pulse rounded-card border border-border bg-surface-elevated/50" />
  }
  if (!data) return null

  return <EventSettingsRail key={data.id} data={data} engage={engage} />
}

function EventSettingsRail({ data, engage }: { data: EventData; engage: EventCoreStats | null }) {
  const router = useRouter()
  const eventId = data.id
  const eventSlug = data.slug

  // ONE controlled state for every field on the settings form, keyed by manifest path, plus a ref the
  // form's action reads at save time (a debounced save runs after the render that changed the value).
  const [values, setValues] = useState<EventRailValues>(() => eventRailValues(data))
  // The collections the manifest names by `optionsFrom` and the surface loads (LIVE-237).
  const loaded = { journeys: data.journeyOptions }
  const valuesRef = useRef(values)
  // Takes a full Record rather than a Partial: every caller sets concrete strings, and a Partial
  // would widen each value to `string | undefined` and carry that into the merged state.
  const patch = useCallback((next: EventRailValues) => {
    const merged = { ...valuesRef.current, ...next }
    valuesRef.current = merged
    setValues(merged)
  }, [])
  const update = useCallback((path: string, next: string) => patch({ [path]: next }), [patch])

  // The repeat groups keep their own state: a collection is a table of rows, not a string, so it
  // cannot live in the values bag. Same ref-beside-state shape, for the same reason (a debounced
  // save runs after the render that changed it).
  const [repeatRows, setRepeatRows] = useState<EventRepeatRows>(() => eventRepeatRows(data))
  const repeatsRef = useRef(repeatRows)
  const setRepeat = useCallback((arrayPath: string, rows: EventRepeatRows[string]) => {
    const merged = { ...repeatsRef.current, [arrayPath]: rows }
    repeatsRef.current = merged
    setRepeatRows(merged)
  }, [])

  // The pin is not a field (EVENT_PIN_KEYS): it rides on the map control and is sent beside the values.
  const [pin, setPinState] = useState<EventPin>({ lat: data.lat ?? null, lng: data.lng ?? null })
  const pinRef = useRef(pin)
  const setPin = useCallback((next: EventPin) => {
    pinRef.current = next
    setPinState(next)
  }, [])

  // ── "THIS EVENT, OR THE WHOLE SERIES?" (ADR-1307) ──────────────────────────────────────────────
  // Asked only when the row belongs to a series, and defaulted to the NARROW answer: the wide one
  // rewrites dates the host cannot see, so it is the one they choose rather than the one they get.
  // `isAnchor` is what is saved, so a standalone event turning its first repeat on is not asked a
  // question about a series it is not in yet.
  const [scope, setScope] = useState<SeriesScope>('this')
  // Turning the first repeat on makes this row a series the moment it saves, so the question has to
  // follow the save: read from the loaded row alone, it stayed away until a reload (LIVE-4708).
  const [isAnchor, setIsAnchor] = useState(
    (data.parent_event_id ?? null) === null && (data.recurrence_type ?? 'none') !== 'none',
  )
  const anchorRef = useRef(isAnchor)
  const scopeRef = useRef(scope)
  const pickScope = useCallback((next: SeriesScope) => {
    scopeRef.current = next
    setScope(next)
  }, [])
  const plan = seriesWritePlan(
    {
      id: eventId,
      parentEventId: data.parent_event_id ?? null,
      isAnchor,
    },
    scope,
  )

  // WHAT THE SAVE LEFT BEHIND (LIVE-279). A rule change retires the future dates the new rule no
  // longer produces, except the ones people are attached to, and the action reports that number
  // as `occurrencesKept`. The autosave form drops an action's result by design (one shared cue for
  // every rail), so the module keeps this one for itself: the latest save's count, rendered as one
  // line beside the save cue while it is above zero, and gone the moment a save reports none.
  const [occurrencesKept, setOccurrencesKept] = useState(0)
  const saveSettings = async () => {
    const repeats = !data.parent_event_id && valuesRef.current.recurrenceRule !== ''
    const result = await updateEventSettings(
      eventId,
      eventSlug,
      eventSettingsFormData(valuesRef.current, pinRef.current, repeatsRef.current, scopeRef.current),
    )
    setOccurrencesKept(result?.occurrencesKept ?? 0)
    if (!data.parent_event_id && !result?.error) {
      pickScope(scopeAfterSave({ wasSeries: anchorRef.current, isSeries: repeats }, scopeRef.current))
      anchorRef.current = repeats
      setIsAnchor(repeats)
    }
    return result
  }

  const [imgErr, setImgErr] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [posterUrl, setPosterUrl] = useState<string | null>(data.posterUrl ?? null)
  const [galleryPaths, setGalleryPaths] = useState<string[]>(data.galleryPaths ?? [])
  const [coverUrl, setCoverUrl] = useState<string | null>(data.coverUrl ?? null)

  const [permalink, setPermalink] = useState(data.slug)
  const [permaErr, setPermaErr] = useState<string | null>(null)
  const [permaPending, startPerma] = useTransition()

  // Resolve an event-media gallery PATH to its public URL (the header preview for the focus control).
  const eventMediaUrl = useCallback(
    (path: string) => createClient().storage.from('event-media').getPublicUrl(path).data.publicUrl,
    [],
  )

  function handleUsePosterAsCover() {
    if (pending) return
    startTransition(async () => {
      const res = await promotePosterToCover(eventId, eventSlug)
      if ('url' in res) {
        // The poster is now the FIRST gallery tile (the header). Reflect both live.
        setCoverUrl(res.url)
        setGalleryPaths(res.paths)
      } else setImgErr(res.error)
    })
  }

  // A picked Loom image was copied into the gallery server-side; apply the returned order + header.
  function handleAddedFromLoom(paths: string[]) {
    setGalleryPaths(paths)
    setCoverUrl(paths[0] ? eventMediaUrl(paths[0]) : null)
  }

  function handleRemovePoster() {
    if (pending) return
    startTransition(async () => {
      try {
        await removeEventPoster(eventId, eventSlug)
        setPosterUrl(null)
      } catch {
        /* best-effort; the thumbnail stays if it failed */
      }
    })
  }

  function handleGalleryChange(next: string[]) {
    setGalleryPaths(next)
    // The FIRST photo is the header/cover — keep the focus-control preview in sync with gallery[0].
    setCoverUrl(next[0] ? eventMediaUrl(next[0]) : null)
    setImgErr(null)
    startTransition(async () => {
      // The result used to be dropped, so a rejected reorder/removal left the new arrangement on
      // screen and the old one in the database: the gallery lied until the next load.
      const res = await setEventGalleryImages(eventId, eventSlug, next)
      if ('error' in res) setImgErr(res.error)
    })
  }

  function handlePermalink() {
    setPermaErr(null)
    startPerma(async () => {
      const res = await updateEventPermalink(eventId, eventSlug, permalink)
      if ('error' in res) {
        setPermaErr(res.error)
      } else {
        router.push(`/events/${res.slug}`)
      }
    })
  }

  // The one derived field: "My circle" is offered only when the event's home IS a Circle (ADR-883).
  // The Journey control (LIVE-237) draws only when there is a Journey to pick: the viewer runs one, or
  // the event is already on one. Its value still rides in every save either way, so the action sees
  // "unchanged", never "blank", for a host with no Journeys to offer.
  const fieldsFor = (fields: readonly FieldDef[]) =>
    fields
      .filter((f) => f.path !== 'journeyId' || data.journeyOptions.length > 0)
      .map((f) => (f.path === 'visibility' ? eventVisibilityField(f, data.scope_type) : f))
  /** Drop the repeat control when the chosen scope has no authority over the pattern. The server
   *  enforces the same answer from the same function, so the two cannot disagree. */
  const repeatGated = (fields: readonly FieldDef[]) =>
    plan.ruleEditable ? fields : fields.filter((f) => f.path !== 'recurrenceRule')
  // The price hint carries the seller verdict (LIVE-126): the SAME predicate the buy path refuses on,
  // so a host is told beside the price what a buyer would otherwise hit at checkout. It sat on the
  // retired edit page's price control until LIVE-237; a rail hint is a string, so the setup step is
  // named rather than linked (Settings, then Billing).
  const verdict = ticketSellerVerdict({ payoutsReady: data.payoutsReady })
  const priceLine = `Leave blank for a free RSVP event. Set a price in ${(data.currency ?? 'usd').toUpperCase()} to sell tickets.`
  const hints: Record<string, string> = {
    ...HINTS,
    journeyId: 'Attaching or detaching a Journey never moves the event. Only Journeys you run are offered.',
    priceCents: verdict.allowed
      ? `${priceLine} Your payout account is ready, so ticket money lands in your bank.`
      : `${priceLine} ${verdict.reason} Set that up under Settings, then Billing, before or after you publish.`,
  }

  return (
    <div className="space-y-4">
      {/* STATS — the shared core-stats row, pinned at the very top. Same read + component the
          Manage dashboard leads with, in the rail's compact panel variant. */}
      {engage && <EventCoreStatsCards stats={engage} variant="panel" />}

      {/* GALLERY (the plan's `gallery` composite): ONE ordered gallery persists the zone's two
          fields, the cover as its first tile and the rest as more photos. Then the Loom picker, the
          scanned-poster shortcut, and the header controls (focus, aspect, height ride on the cover). */}
      {COVER && MORE_PHOTOS && (
        <div className="space-y-4">
          <div className="space-y-2">
            <span className={fieldLabel}>
              {COVER.label} and {MORE_PHOTOS.label.toLowerCase()}
            </span>
            <MultiImageUpload
              label="Gallery photos"
              value={galleryPaths}
              onChange={handleGalleryChange}
              folder="event-gallery"
              hint="These show on the event page in this order. The first photo is the header. Drag a photo, or use the arrows, to reorder."
              disabled={pending}
              reorderable
              upload={uploadEventGalleryImage.bind(null, eventId, eventSlug)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <EventLoomPicker eventId={eventId} slug={eventSlug} disabled={pending} onAdded={handleAddedFromLoom} />
            </div>

            {/* Scanned-poster shortcut: when this event was captured from a poster and has no photos yet,
                one tap makes the original flyer the header. It becomes a normal reorderable tile after. */}
            {posterUrl && galleryPaths.length === 0 && (
              <div className="space-y-2 rounded-card border border-border bg-surface-elevated/40 p-3">
                <div className="flex items-start gap-3">
                  <div className="relative shrink-0 overflow-hidden rounded-card border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={posterUrl} alt={data.title} className="h-24 w-24 object-cover" />
                  </div>
                  <div className="space-y-2">
                    <p className="text-meta text-subtle">This event was captured from a scanned poster.</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        onClick={handleUsePosterAsCover}
                        disabled={pending}
                        variant="secondary"
                        size="xs"
                      >
                        <ImagePlus className="h-3.5 w-3.5" /> Use it as the header photo
                      </Button>
                      <button
                        type="button"
                        onClick={handleRemovePoster}
                        disabled={pending}
                        className="text-2xs font-medium text-muted underline underline-offset-2 transition-colors hover:text-danger disabled:opacity-50"
                      >
                        Remove the scanned poster
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <EventHeaderControls
            eventId={eventId}
            slug={eventSlug}
            imageUrl={coverUrl}
            initialFocus={readEventCoverFocus(data.theme)}
            initialAspect={readEventCoverAspect(data.theme)}
            initialHeight={readEventHeroHeight(data.theme)}
          />
          {imgErr && <p className="text-meta font-medium text-danger">{imgErr}</p>}
        </div>
      )}

      {/* THE SETTINGS ZONE: the plan's fields, one group per manifest section, headed by the manifest's
          own titles. The venue search and the map pin (two composites) sit under the `where` group. */}
      <RailAutosaveForm action={saveSettings} className="space-y-4">
        {/* THE SCOPE QUESTION, above everything it governs. It is not a manifest field: it changes
            nothing about the event, it changes what a save REACHES, so it belongs beside the save
            rather than among the values. */}
        {plan.inSeries && (
          <div className="space-y-2 rounded-card border border-primary/30 bg-primary-bg/40 p-3">
            <div>
              <p className={labelClasses} id="series-scope-label">
                This is one date in a repeating series
              </p>
              <p className="mt-0.5 text-2xs text-muted">Apply what you change here to:</p>
            </div>
            <div className="space-y-1.5" role="radiogroup" aria-labelledby="series-scope-label">
              <Radio
                name="series-scope"
                label="This event only"
                checked={scope === 'this'}
                onChange={() => pickScope('this')}
              />
              <Radio
                name="series-scope"
                label="This event and all future dates"
                checked={scope === 'future'}
                onChange={() => pickScope('future')}
              />
            </div>
          </div>
        )}
        {GROUPS.map(({ section, fields, repeats }) => (
          <div key={section.key} className="space-y-3 rounded-card border border-border bg-canvas/40 p-3">
            <div>
              <p className={labelClasses}>{section.title}</p>
              <p className="mt-0.5 text-2xs text-muted">{section.desc}</p>
            </div>
            <SettingsFields fields={repeatGated(fieldsFor(fields))} values={values} onChange={update} placeholders={PLACEHOLDERS} hints={hints} loaded={loaded} />
            {/* 🔴 THE REPEAT EDITOR IS REMOVED, NOT DISABLED, UNDER THE NARROW SCOPE — and it says
                where it went. A control that renders, accepts a change and is then silently
                refused by the server is the failure ADR-1307 is about. This governs the repeat
                PATTERN only; the repeat GROUPS below are ordinary per-row content, and a host
                editing one date's schedule under "this event only" is doing exactly that. */}
            {section.key === 'when' && plan.inSeries && !plan.ruleEditable && (
              <p className="text-2xs text-muted">
                How often this repeats belongs to the whole series. Choose <strong>This event and all
                future dates</strong> above to change it.
              </p>
            )}
            {/* The section's repeat groups (ADR-1309): one list editor per collection, its rows and
                its per-row controls both from the manifest, capped where the server caps it. */}
            {repeats.map((def) => (
              <RailManifestRepeat
                key={def.arrayPath}
                def={def}
                rows={repeatRows[def.arrayPath] ?? []}
                onChange={(next) => setRepeat(def.arrayPath, next)}
                max={EVENT_REPEAT_CAPS[def.arrayPath as EventRepeatPath]}
              />
            ))}
            {section.key === 'where' && (
              <WhereComposites
                attendanceMode={values.attendanceMode}
                pin={pin}
                viewerHome={data.viewerHome ?? null}
                onVenuePick={(p) => {
                  // A venue pick fills the FULL address, sets the one-line place, and drops the pin. Every
                  // part is written UNCONDITIONALLY (null → '') so a fresh pick fully replaces the prior
                  // address rather than leaving a stale part behind. The venue name is left alone: the
                  // host sets that label independently of the map pick.
                  patch({
                    street: p.street ?? '',
                    city: p.city ?? '',
                    region: p.region ?? '',
                    postalCode: p.postalCode ?? '',
                    country: p.country ?? '',
                    location: composeLocation(p),
                  })
                  setPin({ lat: p.lat, lng: p.lng })
                }}
                onPin={setPin}
              />
            )}
            {/* LIVE-3926: an online event with no join link can get a meeting on the host's own Zoom. */}
            {section.key === 'where' && values.attendanceMode !== 'in_person' && !values.onlineUrl?.trim() && (
              <EventZoomButton eventId={eventId} slug={eventSlug} onMade={(url) => update('onlineUrl', url)} />
            )}
          </div>
        ))}
        {/* The dates a rule change could not retire because people are attached to them, beside
            the save cue that reported them (LIVE-279). Zero renders nothing. */}
        <KeptDatesNotice kept={occurrencesKept} />
      </RailAutosaveForm>

      {/* Permalink: its own action, a rename redirects the page to the new URL. */}
      {PERMALINK && (
        <div className="space-y-1.5">
          <span className={fieldLabel}>{PERMALINK.label}</span>
          <div className="flex items-center gap-2">
            <span className="flex min-w-0 flex-1 items-center rounded-control border border-border bg-surface px-3 text-body-sm text-subtle">
              <span className="shrink-0">/events/</span>
              <Input
                variant="seamless"
                aria-label={PERMALINK.label}
                value={permalink}
                onChange={(e) => setPermalink(e.target.value)}
                disabled={permaPending}
                className="min-w-0 flex-1 py-2 text-text"
              />
            </span>
            <Button
              type="button"
              onClick={handlePermalink}
              disabled={permaPending || !permalink.trim() || permalink.trim() === eventSlug}
              variant="secondary"
              size="sm"
              className="shrink-0"
            >
              {permaPending ? 'Saving…' : 'Update'}
            </Button>
          </div>
          {permaErr && <span className="text-meta font-medium text-danger">{permaErr}</span>}
        </div>
      )}

      {/* COHOSTS (composite): invite someone to help host, straight from the editor. Its own action. */}
      <EventCohostChooser eventId={eventId} slug={eventSlug} />

      {/* PLACEMENT (composite, the plan's `placement` zone): where the event lives, under a Space or a
          Circle, steward-approved, plus Transfer host. Its own actions. */}
      <EventPlacementField eventId={eventId} slug={eventSlug} />

      {/* SHARE (composite): co-host elsewhere, onto ANOTHER Space's calendar too (Events EC3), without
          moving where it lives. Steward-approved on the other side. Its own actions. */}
      <EventShareField eventId={eventId} slug={eventSlug} />

      {/* TICKET SHARES (composite, LIVE-767): what each accepted Collaborator earns from every ticket.
          Home Space owner only; renders nothing for anyone else or with no Collaborator. Its own actions. */}
      <EventRevenueSplitField eventId={eventId} slug={eventSlug} />
    </div>
  )
}

/**
 * The plan's fields inside the autosave form. A COMPOSITE control fires no native change or blur the
 * form could hear — a tag chip is added by a click, not by typing into the box that keeps the focus
 * — so a tags change commits through the form's own `saveNow`, the way the Journey rail's does.
 *
 * 🔴 THE REPEAT PICKER IS THE SAME KIND OF COMPOSITE, AND IT WAS NOT WIRED (LIVE-381). Its switch and
 * weekday pills are buttons, so turning a repeat on or picking Wednesday fired nothing the form could
 * hear, and the change only landed when some LATER field happened to save. The owner's workaround was
 * to scroll to the page layout editor's Save button, which saves a different thing entirely. A repeat
 * change now commits through `saveSoon` (debounced, because the interval box changes per keystroke),
 * and an explicit "Update changes" button sits right under the picker for a host who wants to be sure.
 */
function SettingsFields(props: RailManifestFieldsProps) {
  const saveNow = useRailSaveNow()
  const saveSoon = useRailSaveSoon()
  const { onChange, fields } = props
  const handleChange = (path: string, next: string) => {
    onChange(path, next)
    const kind = fields.find((f) => f.path === path)?.kind
    if (kind === 'tags') saveNow()
    else if (kind === 'repeat') saveSoon()
  }
  const repeatAt = fields.findIndex((f) => f.kind === 'repeat')
  if (repeatAt < 0) return <RailManifestFields {...props} onChange={handleChange} />
  return (
    <>
      <RailManifestFields {...props} fields={fields.slice(0, repeatAt + 1)} onChange={handleChange} />
      <RepeatUpdateButton onUpdate={saveNow} />
      <RailManifestFields {...props} fields={fields.slice(repeatAt + 1)} onChange={handleChange} />
    </>
  )
}

/** "Update changes" under the repeat picker: commits now and says what happened right beside it. */
function RepeatUpdateButton({ onUpdate }: { onUpdate: () => void }) {
  const { state, error } = useRailSaveState()
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {state === 'saving' && <span className="text-meta text-subtle" aria-live="polite">Saving…</span>}
      {state === 'saved' && (
        <span className="flex items-center gap-1 text-meta font-medium text-success" aria-live="polite">
          <Check className="h-3.5 w-3.5" aria-hidden /> Updated
        </span>
      )}
      {state === 'error' && (
        <span role="alert" className="text-meta font-medium text-danger">
          {error ?? 'Could not save. Try again.'}
        </span>
      )}
      <Button type="button" variant="secondary" size="sm" onClick={onUpdate} disabled={state === 'saving'}>
        Update changes
      </Button>
    </div>
  )
}

/**
 * The two `where` composites: a live venue search that fills the address fields and the pin, and the
 * draggable map pin. Both change the form programmatically, which fires no native change or blur the
 * form could hear, so each commits through the form's own `saveNow`. Meaningful only for an event with
 * a physical place: an online event has no pin to miss, so both step aside for it.
 */
function WhereComposites({
  attendanceMode,
  pin,
  viewerHome,
  onVenuePick,
  onPin,
}: {
  attendanceMode: string | undefined
  pin: EventPin
  viewerHome: { lat: number; lng: number } | null
  onVenuePick: (p: PlaceResult) => void
  onPin: (next: EventPin) => void
}) {
  const saveNow = useRailSaveNow()
  if (attendanceMode === 'online') return null

  // The venue autocomplete biases to the event's pin, else the viewer's home (local-first search).
  const bias = pin.lat != null && pin.lng != null ? { lat: pin.lat, lng: pin.lng } : viewerHome

  return (
    <div className="space-y-3">
      {/* 🔴 THE EVENT HAS NO MAP PIN, AND UNTIL ADR-1029 NOTHING SAID SO. `saveEventLocation` is
          best-effort by contract: a geocode miss leaves `geog` NULL and the save still succeeds, which is
          right. What was missing is the other half: an event with no point vanished from every map and
          every radius-based audience with the host given no reason to suspect it. `lib/event-recurrence.ts`
          carries `geog` in INHERITED_COLUMNS, so one unnoticed miss on a weekly series is sixty invisible
          rows. The condition costs no new read: the pin is hydrated from the decoded `geog`. */}
      {pin.lat == null && pin.lng == null && (
        <Banner tone="warning" title="This event is not on the map yet">
          We could not turn this address into a location. Your event is still published and people can
          still find it, but it will not show on the map until there is a pin. Search for the venue below,
          or drag the pin on the map.
        </Banner>
      )}

      <div className="space-y-1.5">
        <span className={fieldLabel}>
          Search a venue <span className="font-normal text-subtle">(fills the address and drops the pin)</span>
        </span>
        <VenueAutocomplete
          onPick={(p) => {
            onVenuePick(p)
            saveNow()
          }}
          bias={bias}
        />
      </div>

      <div className="space-y-1.5">
        <span className={fieldLabel}>Pin the exact spot</span>
        <EventLocationPicker
          lat={pin.lat}
          lng={pin.lng}
          onChange={(lat, lng) => {
            onPin({ lat, lng })
            saveNow()
          }}
        />
        <p className="text-2xs text-muted">
          Drag the pin or tap the map to set the exact spot. This is the precise venue, not the city-level
          area shown to people browsing.
        </p>
      </div>
    </div>
  )
}
