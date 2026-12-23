'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Link2, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Textarea, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { isError } from '@/lib/action-result'
import { setSpaceServiceTypes } from '@/lib/spaces/booking-actions'
import type { ServiceType, ServiceTypeInput, BookingQuestion } from '@/lib/spaces/booking'
import { IconButton } from '@/components/ui/icon-button'
import {
  SERVICE_MINUTES_MAX,
  SERVICE_MINUTES_MIN,
  SERVICE_MINUTES_STEP,
  parseServiceMinutes,
  parseServicePrice,
  serviceLengthWords,
  servicePriceInput,
  type ServicePriceMode,
} from '@/lib/spaces/booking-terms'

// OWNER SERVICE TYPES EDITOR (client, P1, ADR-605). The Practitioner defines the reusable bookable
// offerings members pick from ("30 minute intro", "60 minute session"): a name, a duration, and an
// optional description. Saved through the canEditProfile-gated setSpaceServiceTypes action, which
// preserves existing ids so any window bound to a service keeps its binding. The server re-validates
// and normalizes, so this form is convenience, not the gate.
//
// BOOK-013: a saved service carries a "Copy link" control: /spaces/<slug>/book?service=<id> opens the
// Book page straight on that service, for a bio link, an email or a Spotlight Link card.
//
// LIVE-3887 (a salon's live setup): the length is any 5 minute step from 5 to 480 minutes, typed, with the
// common ones offered as you type (a haircut runs 40, a color 135; the old list stopped at six choices). Each
// service can show a price: a set price, or a starting price ("From $65"). With payments on, the owner
// chooses whether a set price is taken at booking or only shown; a starting price is only ever shown.
//
// COPY: plain labels, no narrated feelings, no em/en dashes (CONTENT-VOICE §10). Tokens only.

/** The lengths offered as you type. Any 5 minute step in range can be typed. */
const COMMON_MINUTES = [15, 30, 40, 45, 60, 75, 80, 90, 105, 120, 135, 150, 180, 240] as const

// Matches the server cap: cleanServiceInput in lib/spaces/booking.ts slices descriptions to
// 1,000 characters. The counter makes the cap visible, so a full field never silently swallows
// Return or Space.
const DESCRIPTION_MAX = 1000

interface ServiceDraft {
  id: string | null
  name: string
  description: string
  /** The length as typed, in minutes. Checked on save (parseServiceMinutes). */
  minutes: string
  /** LIVE-3887: the price as typed, in dollars. '' = no price shown. */
  price: string
  /** LIVE-3887: a starting price ("From $65"), which is only ever shown. */
  priceFrom: boolean
  /** LIVE-3887: take a set price at booking (only offered while the Space has payments on). */
  payAtBooking: boolean
  questions: BookingQuestion[]
  /** BOOK-010: where it happens. '' = not set. BOOK-024: 'zoom' = a Zoom meeting per booking (the link
   *  field is then the optional fallback). */
  locationKind: '' | 'in_person' | 'phone' | 'video' | 'zoom'
  locationValue: string
  roomKey: string
  /** BOOK-016: this service's own notice (minutes) and window (days). null = the Space's scheduling rule. */
  minNoticeMinutes: number | null
  bookingWindowDays: number | null
  /** LIVE-3912: the group it sits under on the Book page. '' = none. */
  category: string
}

// BOOK-016: a service can ask for its own notice and window. The first choice keeps the Space's rule.
const SERVICE_NOTICES = [
  { value: '', label: 'Same as your scheduling rules' },
  { value: '0', label: 'No minimum' },
  { value: '60', label: '1 hour' },
  { value: '120', label: '2 hours' },
  { value: '240', label: '4 hours' },
  { value: '720', label: '12 hours' },
  { value: '1440', label: '1 day' },
  { value: '2880', label: '2 days' },
  { value: '10080', label: '1 week' },
] as const
const SERVICE_WINDOWS = [7, 14, 30, 60, 90, 180] as const
const numberOrNull = (v: string): number | null => (v === '' ? null : Number(v))

// BOOK-010: the three places a session can happen, and what the owner types for each.
const LOCATION_KINDS = [
  { value: '', label: 'Not set' },
  { value: 'in_person', label: 'In person' },
  { value: 'phone', label: 'Phone call' },
  { value: 'video', label: 'Video call' },
  { value: 'zoom', label: 'Zoom, a new meeting each time' },
] as const
const LOCATION_PLACEHOLDER: Record<'in_person' | 'phone' | 'video' | 'zoom', string> = {
  in_person: 'The address people come to',
  phone: 'The number you call from, or ask them to call',
  video: 'Your meeting link, starting https://',
  zoom: 'Optional. Used when Zoom is not connected, starting https://',
}

function toDrafts(services: ServiceType[]): ServiceDraft[] {
  return services.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description ?? '',
    minutes: String(s.durationMinutes),
    price: servicePriceInput(s.priceCents),
    priceFrom: s.priceMode === 'from',
    payAtBooking: (s.priceCents ?? 0) > 0 && (s.priceMode ?? 'paid') === 'paid',
    questions: s.questions,
    locationKind: s.meetingProvider === 'zoom' ? 'zoom' : (s.location?.kind ?? ''),
    locationValue: s.location?.value ?? '',
    roomKey: s.roomKey ?? '',
    minNoticeMinutes: s.minNoticeMinutes,
    bookingWindowDays: s.bookingWindowDays,
    category: s.category ?? '',
  }))
}

let questionSeq = 0
function newQuestionId(): string {
  questionSeq += 1
  return `q_${Date.now().toString(36)}_${questionSeq}`
}

interface ServiceEditorProps {
  /** LIVE-3887: whether this Space's bookings take payment (bookingDepositsLive). Only then is "Take
   *  payment at booking" offered; a service that already takes payment keeps doing so either way. */
  paymentsOn?: boolean
  spaceId: string
  /** The Space slug, for each saved service's shareable Book link (BOOK-013). */
  slug: string
  initialServices: ServiceType[]
}

export function BookingServiceTypesForm(props: ServiceEditorProps) {
  // A save assigns real ids to new drafts. A refresh preserves client state, so without this key
  // a second save posts a null id again and replaces the service behind its booking links.
  const identity = [props.spaceId, ...props.initialServices.map((service) => service.id)].join('/')
  return <ServiceEditor key={identity} {...props} />
}

function ServiceEditor({ spaceId, slug, initialServices, paymentsOn = false }: ServiceEditorProps) {
  const router = useRouter()
  const [rows, setRows] = useState<ServiceDraft[]>(() => toDrafts(initialServices))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startSave] = useTransition()
  const [copiedId, setCopiedId] = useState<string | null>(null)

  async function copyLink(id: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/spaces/${slug}/book?service=${encodeURIComponent(id)}`)
      setCopiedId(id)
    } catch {
      setError('Could not copy the link. Open the Book page and copy it from the address bar.')
    }
  }

  function update(index: number, patch: Partial<ServiceDraft>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)))
    setSaved(false)
  }

  function addRow() {
    setRows((prev) => [...prev, {
        id: null,
        name: '',
        description: '',
        minutes: '30',
        price: '',
        priceFrom: false,
        payAtBooking: false,
        questions: [],
        locationKind: '',
        locationValue: '',
        roomKey: '',
        minNoticeMinutes: null,
        bookingWindowDays: null,
        category: '',
      }])
    setSaved(false)
  }

  function removeRow(index: number) {
    setRows((prev) => prev.filter((_, i) => i !== index))
    setSaved(false)
  }

  function addQuestion(serviceIndex: number) {
    setRows((prev) =>
      prev.map((r, i) =>
        i === serviceIndex
          ? { ...r, questions: [...r.questions, { id: newQuestionId(), label: '', type: 'short', required: false }] }
          : r,
      ),
    )
    setSaved(false)
  }
  function updateQuestion(serviceIndex: number, qIndex: number, patch: Partial<BookingQuestion>) {
    setRows((prev) =>
      prev.map((r, i) =>
        i === serviceIndex
          ? { ...r, questions: r.questions.map((q, j) => (j === qIndex ? { ...q, ...patch } : q)) }
          : r,
      ),
    )
    setSaved(false)
  }
  function removeQuestion(serviceIndex: number, qIndex: number) {
    setRows((prev) =>
      prev.map((r, i) =>
        i === serviceIndex ? { ...r, questions: r.questions.filter((_, j) => j !== qIndex) } : r,
      ),
    )
    setSaved(false)
  }

  function save() {
    setError(null)
    setSaved(false)

    const services: ServiceTypeInput[] = []
    for (const r of rows) {
      if (!r.name.trim()) {
        setError('Give every service a name, or remove the empty one.')
        return
      }
      if (r.locationKind === 'video' && !/^https?:\/\/\S+$/i.test(r.locationValue.trim())) {
        setError(`Add the meeting link for ${r.name.trim()}, starting https://`)
        return
      }
      if (r.locationKind === 'zoom' && r.locationValue.trim() && !/^https?:\/\/\S+$/i.test(r.locationValue.trim())) {
        setError(`The backup link for ${r.name.trim()} needs to start with https://`)
        return
      }
      const minutes = parseServiceMinutes(r.minutes)
      if (minutes === null) {
        setError(
          `Set a length for ${r.name.trim()} from ${SERVICE_MINUTES_MIN} to ${SERVICE_MINUTES_MAX} minutes, in ${SERVICE_MINUTES_STEP} minute steps.`,
        )
        return
      }
      const priceCents = parseServicePrice(r.price)
      if (priceCents === undefined) {
        setError(`Type the price for ${r.name.trim()} as a number, like 65 or 65.50. Leave it blank to show no price.`)
        return
      }
      const priceMode: ServicePriceMode = r.priceFrom ? 'from' : r.payAtBooking ? 'paid' : 'shown'
      const kind = r.locationKind === 'zoom' ? 'video' : r.locationKind
      services.push({
        id: r.id,
        name: r.name.trim(),
        description: r.description.trim() || null,
        durationMinutes: minutes,
        priceCents,
        priceMode,
        active: true,
        sortOrder: services.length,
        questions: r.questions
          .map((q) => ({ ...q, label: q.label.trim() }))
          .filter((q) => q.label),
        location:
          kind && r.locationValue.trim()
            ? { kind, value: r.locationValue.trim() }
            : null,
        meetingProvider: r.locationKind === 'zoom' ? 'zoom' : null,
        minNoticeMinutes: r.minNoticeMinutes,
        bookingWindowDays: r.bookingWindowDays,
        category: r.category.trim() || null,
        roomKey: r.roomKey.trim() || null,
      })
    }

    startSave(async () => {
      const result = await setSpaceServiceTypes(spaceId, services)
      if (isError(result)) {
        setError(result.error)
        return
      }
      setSaved(true)
      router.refresh()
    })
  }

  return (
    <form
      className="space-y-6 rounded-card border border-border bg-surface p-5 lift-1 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault()
        if (!pending) save()
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        {/* Heads the list of service rows. Not a <Label>: there is no single control under it,
            and each row's own fields are already labelled. */}
        <p className={`${labelClasses} font-semibold`}>Services</p>
        {rows.length === 0 && (
          <p className="rounded-card border border-dashed border-border px-3 py-4 text-center text-body-sm text-muted">
            No services yet. Add one so members know what they are booking.
          </p>
        )}
        <datalist id="service-category-options">
          {[...new Set(rows.map((r) => r.category.trim()).filter(Boolean))].map((c) => <option key={c} value={c} />)}
        </datalist>
        {rows.map((r, i) => (
          <div
            key={r.id ?? `new-${i}`}
            className="space-y-3 rounded-card border border-border bg-surface-elevated/40 p-3"
          >
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-48 flex-1 flex-col gap-1">
                <span className="text-meta font-medium text-muted">Name</span>
                <Input
                  value={r.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                  placeholder="30 minute session"
                  maxLength={120}
                />
              </label>
              <label className="flex w-28 flex-col gap-1">
                <span className="text-meta font-medium text-muted">Length (minutes)</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={SERVICE_MINUTES_MIN}
                  max={SERVICE_MINUTES_MAX}
                  step={SERVICE_MINUTES_STEP}
                  list="service-length-choices"
                  value={r.minutes}
                  onChange={(e) => update(i, { minutes: e.target.value })}
                  aria-describedby={`service-length-hint-${i}`}
                  data-service-length
                />
              </label>
              <label className="flex w-28 flex-col gap-1">
                <span className="text-meta font-medium text-muted">Price (optional)</span>
                <Input
                  inputMode="decimal"
                  value={r.price}
                  onChange={(e) => update(i, { price: e.target.value })}
                  placeholder="65"
                  maxLength={12}
                  data-service-price
                />
              </label>
              {r.id && (
                <IconButton
                  variant="bordered"
                  label={copiedId === r.id ? 'Link copied' : 'Copy a link to book this service'}
                  onClick={() => copyLink(r.id!)}
                  className="mb-1"
                >
                  {copiedId === r.id ? <Check className="h-4 w-4" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />}
                </IconButton>
              )}
              <IconButton
                variant="bordered"
                tone="danger"
                label="Remove this service"
                onClick={() => removeRow(i)}
                className="mb-1"
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </IconButton>
            </div>
            <p id={`service-length-hint-${i}`} className="text-meta text-muted">
              {parseServiceMinutes(r.minutes) === null
                ? `Any length from ${SERVICE_MINUTES_MIN} to ${SERVICE_MINUTES_MAX} minutes, in ${SERVICE_MINUTES_STEP} minute steps.`
                : `Runs ${serviceLengthWords(parseServiceMinutes(r.minutes) as number)}.`}
            </p>
            {r.price.trim() ? (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-service-price-kind>
                <Checkbox
                  label="Starting price, shown as From"
                  checked={r.priceFrom}
                  onChange={(e) => update(i, { priceFrom: e.target.checked })}
                />
                {(paymentsOn || r.payAtBooking) && !r.priceFrom ? (
                  <Checkbox
                    label="Take payment when they book"
                    checked={r.payAtBooking}
                    onChange={(e) => update(i, { payAtBooking: e.target.checked })}
                  />
                ) : null}
                <p className="basis-full text-meta text-muted">
                  {r.priceFrom
                    ? 'People see this as the starting price. Nothing is charged when they book.'
                    : r.payAtBooking
                      ? 'People pay this when they book.'
                      : 'People see this price on your booking page. Nothing is charged when they book.'}
                </p>
              </div>
            ) : null}
            <label className="flex flex-col gap-1">
              <span className="text-meta font-medium text-muted">Group (optional)</span>
              <Input
                value={r.category}
                onChange={(e) => update(i, { category: e.target.value })}
                placeholder="Like Color, Scalp Spa or Healing"
                maxLength={60}
                list="service-category-options"
                aria-describedby={`service-category-hint-${i}`}
              />
              <span id={`service-category-hint-${i}`} className="text-meta text-muted">
                Your booking page sorts services under these headings.
              </span>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-meta font-medium text-muted">Description (optional)</span>
              <Textarea
                value={r.description}
                onChange={(e) => update(i, { description: e.target.value })}
                placeholder="What this session covers and who it is for."
                rows={2}
                maxLength={DESCRIPTION_MAX}
                aria-describedby={`service-desc-count-${i}`}
              />
              <span
                id={`service-desc-count-${i}`}
                aria-live="polite"
                className={`text-meta ${r.description.length >= DESCRIPTION_MAX ? 'text-danger' : 'text-muted'}`}
              >
                {r.description.length.toLocaleString('en-US')} of {DESCRIPTION_MAX.toLocaleString('en-US')}
                {r.description.length >= DESCRIPTION_MAX ? (
                  <span className="block">You&apos;ve hit the limit. Trim a little to keep typing.</span>
                ) : null}
              </span>
            </label>

            {/* BOOK-010: where it happens. Sent in the confirmation, the reminder and the calendar invite. */}
            <div className="grid gap-2 sm:grid-cols-[12rem_1fr]">
              <label className="flex flex-col gap-1">
                <span className="text-meta font-medium text-muted">Where</span>
                <Select
                  value={r.locationKind}
                  onChange={(e) => update(i, { locationKind: e.target.value as ServiceDraft['locationKind'] })}
                >
                  {LOCATION_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </Select>
              </label>
              {r.locationKind ? (
                <label className="flex flex-col gap-1">
                  <span className="text-meta font-medium text-muted">
                    {r.locationKind === 'in_person'
                      ? 'Address'
                      : r.locationKind === 'phone'
                        ? 'Phone number'
                        : r.locationKind === 'zoom'
                          ? 'Backup link'
                          : 'Meeting link'}
                  </span>
                  <Input
                    value={r.locationValue}
                    onChange={(e) => update(i, { locationValue: e.target.value })}
                    placeholder={LOCATION_PLACEHOLDER[r.locationKind]}
                    maxLength={500}
                    inputMode={r.locationKind === 'phone' ? 'tel' : r.locationKind === 'video' || r.locationKind === 'zoom' ? 'url' : undefined}
                  />
                </label>
              ) : null}
            </div>
            {r.locationKind === 'zoom' ? (
              <p className="text-meta text-muted">
                Each booking gets its own Zoom meeting on the host&apos;s account. Hosts connect their Zoom under
                Your Zoom on this page. If nobody is connected, the backup link goes out instead.
              </p>
            ) : null}

            <label className="flex flex-col gap-1">
              <span className="text-meta font-medium text-muted">Shared room (optional)</span>
              <Input
                value={r.roomKey}
                onChange={(e) => update(i, { roomKey: e.target.value })}
                placeholder="Studio 1"
                maxLength={60}
              />
              <span className="text-meta text-muted">
                Use the same name for services that share a room. Only one can use it at a time.
                Changes apply to new bookings.
              </span>
            </label>

            {/* BOOK-016: this service's own notice and window. Left alone, the Space's scheduling rules apply. */}
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-meta font-medium text-muted">Minimum notice</span>
                <Select
                  value={r.minNoticeMinutes === null ? '' : String(r.minNoticeMinutes)}
                  onChange={(e) => update(i, { minNoticeMinutes: numberOrNull(e.target.value) })}
                >
                  {SERVICE_NOTICES.map((n) => (
                    <option key={n.value} value={n.value}>
                      {n.label}
                    </option>
                  ))}
                  {r.minNoticeMinutes !== null && !SERVICE_NOTICES.some((n) => n.value === String(r.minNoticeMinutes)) ? (
                    <option value={String(r.minNoticeMinutes)}>{r.minNoticeMinutes} min</option>
                  ) : null}
                </Select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-meta font-medium text-muted">Booking window</span>
                <Select
                  value={r.bookingWindowDays === null ? '' : String(r.bookingWindowDays)}
                  onChange={(e) => update(i, { bookingWindowDays: numberOrNull(e.target.value) })}
                >
                  <option value="">Same as your scheduling rules</option>
                  {SERVICE_WINDOWS.map((d) => (
                    <option key={d} value={d}>
                      {d} days out
                    </option>
                  ))}
                  {r.bookingWindowDays !== null && !(SERVICE_WINDOWS as readonly number[]).includes(r.bookingWindowDays) ? (
                    <option value={String(r.bookingWindowDays)}>{r.bookingWindowDays} days out</option>
                  ) : null}
                </Select>
              </label>
            </div>

            {/* Booking questions (P3): asked when a member books this service. */}
            <div className="space-y-2 rounded-card border border-dashed border-border p-3">
              <span className="text-meta font-semibold text-muted">Booking questions (optional)</span>
              {r.questions.map((q, j) => (
                <div key={q.id} className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label={`Question ${j + 1}`}
                    value={q.label}
                    onChange={(e) => updateQuestion(i, j, { label: e.target.value })}
                    placeholder="What would you like to focus on?"
                    maxLength={200}
                    className="min-w-40 flex-1"
                  />
                  {/* aria-label added with the primitive: this select sat bare in the row with
                      no label of any kind. */}
                  <Select
                    aria-label="Answer type"
                    value={q.type}
                    onChange={(e) => updateQuestion(i, j, { type: e.target.value === 'long' || e.target.value === 'phone' ? e.target.value : 'short' })}
                    wrapperClassName="inline-block w-max max-w-full"
                    options={[
                      { value: 'short', label: 'Short' },
                      { value: 'long', label: 'Long' },
                      { value: 'phone', label: 'Phone number' },
                    ]}
                  />
                  <Checkbox
                    label="Required"
                    checked={q.required}
                    onChange={(e) => updateQuestion(i, j, { required: e.target.checked })}
                  />
                  <IconButton
                    variant="bordered"
                    tone="danger"
                    label="Remove this question"
                    onClick={() => removeQuestion(i, j)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </IconButton>
                </div>
              ))}
              <button
                type="button"
                onClick={() => addQuestion(i)}
                className="inline-flex items-center gap-1.5 text-meta font-semibold text-primary-strong transition-colors hover:text-primary"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden /> Add a question
              </button>
            </div>
          </div>
        ))}
        <datalist id="service-length-choices">
          {COMMON_MINUTES.map((m) => (
            <option key={m} value={m} label={serviceLengthWords(m)} />
          ))}
        </datalist>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-strong transition-colors hover:text-primary"
        >
          <Plus className="h-4 w-4" aria-hidden /> Add a service
        </button>
      </fieldset>

      {error && (
        <p className="rounded-card bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3 pt-1">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving
            </>
          ) : (
            <>
              <Check className="h-4 w-4" aria-hidden /> Save services
            </>
          )}
        </Button>
        {saved && !pending && (
          <span className="inline-flex items-center gap-1 text-body-sm font-medium text-success" role="status">
            <Check className="h-4 w-4" aria-hidden /> Saved
          </span>
        )}
      </div>
    </form>
  )
}
