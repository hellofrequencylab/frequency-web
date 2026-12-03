import { Clock, MapPin, Phone, Tag, Video } from 'lucide-react'
import type { ServiceType } from '@/lib/spaces/booking'
import { durationLabel, whereLabel } from '@/lib/spaces/booking-format'
import { formatPriceCents } from '@/lib/commerce/types'

// THE BOOKING DETAILS COLUMN (booking polish, 2026-12-03). What the booker is booking, read at a glance in the
// picker's first column: the service name large, then one icon row each for the length, the price and where it
// happens (a camera for a video call, a phone, a pin for a place), then the description. The time zone menu and
// any "With" choice sit under it in the same column. Tokens only, no hex, no em/en dashes.

const ROW = 'flex items-start gap-2 text-body-sm text-text'
const ICON = 'mt-0.5 h-4 w-4 shrink-0 text-muted'

export function BookingSummary({ service }: { service: ServiceType }) {
  const where = service.location
  const WhereIcon = where?.kind === 'video' ? Video : where?.kind === 'phone' ? Phone : MapPin
  return (
    <div className="space-y-3" data-booking-summary>
      <h3 className="text-card-title font-bold tracking-tight text-text">{service.name}</h3>
      <p className={ROW}>
        <Clock className={ICON} aria-hidden />
        {durationLabel(service.durationMinutes)}
      </p>
      {typeof service.priceCents === 'number' && service.priceCents > 0 ? (
        <p className={ROW}>
          <Tag className={ICON} aria-hidden />
          {formatPriceCents(service.priceCents)}
        </p>
      ) : null}
      {where ? (
        <p className={ROW}>
          <WhereIcon className={ICON} aria-hidden />
          <span>{whereLabel(where)}</span>
        </p>
      ) : null}
      {service.description ? <p className="text-body-sm text-muted">{service.description}</p> : null}
    </div>
  )
}
