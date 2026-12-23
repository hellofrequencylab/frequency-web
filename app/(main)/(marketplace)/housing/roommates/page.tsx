import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Home, Users, MapPin, Sparkles } from 'lucide-react'
import { IndexTemplate } from '@/components/templates'
import { resolveIndexHero } from '@/lib/layout/index-hero'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'
import { PersonCard } from '@/components/cards/person-card'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { getMyProfileId } from '@/lib/auth'
import { getMyMatchPrefs } from '@/lib/match/prefs'
import { getMatchingConsent } from '@/lib/resonance/matches'
import { createClient } from '@/lib/supabase/server'
import {
  fitChips,
  getSeekerProfile,
  listMyRooms,
  matchRoommates,
  matchRoommateSeekers,
  matchRoomSeekers,
  roomCards,
  seekerPreferencesToLifestyle,
} from '@/lib/listings/housing'
import { ChartMatching } from './chart-matching'
import { SeekerForm } from './seeker-form'

// Roommate matching, both halves. A member says what they're looking for; the consent-gated RPCs rank
// roommate listings ("Rooms") and other active seekers ("People") by member-to-member compatibility,
// budget, area, timing, lifestyle and, when both people opted in, birth charts (ADR-2036). A member who
// listed a room also sees who fits it ("Your rooms"). Coordinates and birth details never leave the DB;
// we show a match score plus plain-English fit chips (never raw resonance — ADR-861).

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Roommate matches' }

function dollars(cents: number | null): string {
  return cents == null ? '' : String(Math.round(cents / 100))
}

function pct(score: number): number {
  return Math.round(Math.min(1, Math.max(0, score)) * 100)
}

function FitChips({ chips }: { chips: string[] }) {
  if (chips.length === 0) return null
  return (
    <span className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <span
          key={c}
          className="rounded-pill border border-border bg-surface-elevated px-2 py-0.5 text-meta text-subtle"
        >
          {c}
        </span>
      ))}
    </span>
  )
}

type Person = Awaited<ReturnType<typeof matchRoommateSeekers>>[number]

function PeopleGrid({ people }: { people: Person[] }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2">
        {people.map((m) => (
          <PersonCard
            key={m.profileId}
            handle={m.handle}
            displayName={m.displayName}
            avatarUrl={m.avatarUrl}
            context={
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
                {pct(m.score)}% match
                {m.city && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" aria-hidden />
                    {m.city}
                  </span>
                )}
              </span>
            }
            meta={<FitChips chips={fitChips(m.fits, { city: m.city })} />}
          />
        ))}
      </div>
    </div>
  )
}

/** Nothing to show. Says which of the two steps is missing instead of asking for one already done. */
function NoMatches({ title, optedIn, steps }: { title: string; optedIn: boolean; steps: string }) {
  return (
    <EmptyState
      icon={Users}
      variant="no-results"
      title={title}
      description={optedIn ? steps : `${steps} Matching is off for you right now. Turn it on so we can compare you with people who said yes too.`}
      action={
        optedIn ? undefined : (
          <Link href="/settings#matching" className={buttonClasses('primary', 'md')}>
            <Sparkles className="h-4 w-4" aria-hidden /> Turn on matching
          </Link>
        )
      }
    />
  )
}

export default async function RoommatesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in?next=/housing/roommates')

  const { tab } = await searchParams

  const supabase = await createClient()
  // The authed client carries the caller's JWT so the consent-gated RPCs resolve auth.uid().
  // Cast to the loose shapes the matchers expect (the generated client over-narrows args).
  const roomClient = supabase as unknown as Parameters<typeof matchRoommates>[0]
  const peopleClient = supabase as unknown as Parameters<typeof matchRoommateSeekers>[0]
  const [seeker, prefs, consent, matches, people, myRooms, hero] = await Promise.all([
    getSeekerProfile(profileId),
    getMyMatchPrefs(profileId),
    getMatchingConsent(profileId),
    matchRoommates(roomClient, 24).catch(() => []),
    matchRoommateSeekers(peopleClient, 24).catch(() => []),
    listMyRooms(profileId),
    resolveIndexHero('/housing/roommates'),
  ])
  const activeTab = tab === 'people' ? 'people' : tab === 'yours' && myRooms.length > 0 ? 'yours' : 'rooms'
  const [cards, fits] = await Promise.all([
    roomCards(matches.map((m) => m.listingId)),
    activeTab === 'yours'
      ? Promise.all(myRooms.map((r) => matchRoomSeekers(peopleClient, r.id, 12).catch(() => [])))
      : Promise.resolve([]),
  ])

  const base = '/housing/roommates'
  const place = prefs.birthData?.place
  const lifestyle = seekerPreferencesToLifestyle(seeker?.preferences)

  return (
    <IndexTemplate
      {...hero}
      title="Roommate matches"
      description="Tell us what you're after. We rank rooms and people by who you'd actually click with, your budget, and how close it is."
      back={{ href: '/housing', label: 'Housing' }}
    >
      <SeekerForm
        initial={{
          active: seeker?.active ?? true,
          budgetMin: dollars(seeker?.budgetMinCents ?? null),
          budgetMax: dollars(seeker?.budgetMaxCents ?? null),
          moveIn: seeker?.moveInFrom ?? '',
          city: seeker?.searchCity ?? '',
          lat: seeker?.searchLat ?? null,
          lng: seeker?.searchLng ?? null,
          radiusMiles: seeker ? Math.round(seeker.searchRadiusM / 1609.344) : 25,
          // Prefill the lifestyle block from the stored preferences so a re-save
          // keeps what the member already told us (the v2 wipe bug).
          lifestyle,
        }}
      />

      <ChartMatching
        initialOn={prefs.housingChartOptIn && !!prefs.birthData?.date}
        birth={{
          date: prefs.birthData?.date ?? '',
          time: prefs.birthData?.time ?? '',
          place: place && typeof place.lat === 'number' && typeof place.lng === 'number' ? { label: place.label, lat: place.lat, lng: place.lng } : null,
        }}
        privateSearch={lifestyle.arrangement === 'private'}
      />

      {/* The one tab vocabulary (UnderlineTabs), ?tab=-driven like the profile page. */}
      <div className="mb-4">
        <UnderlineTabs
          activeHref={activeTab === 'rooms' ? base : `${base}?tab=${activeTab}`}
          tabs={[
            { href: base, label: 'Rooms', count: matches.length },
            { href: `${base}?tab=people`, label: 'People', count: people.length },
            ...(myRooms.length > 0 ? [{ href: `${base}?tab=yours`, label: myRooms.length === 1 ? 'Your room' : 'Your rooms' }] : []),
          ]}
        />
      </div>

      {activeTab === 'rooms' &&
        (matches.length === 0 ? (
          <NoMatches title="No room matches yet." optedIn={consent.optedIn} steps="Save what you are looking for above. Rooms from people who opted in to matching show up here, and only you see them." />
        ) : (
          <div className="@container">
            <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2">
              {matches.map((m) => {
                const card = cards.get(m.listingId)
                const area = [card?.neighborhood, m.city].filter(Boolean).join(', ')
                return (
                  <Link
                    key={m.listingId}
                    href={`/housing/${m.listingId}`}
                    className="flex gap-4 rounded-card border border-border bg-surface p-4 lift-1 transition-colors hover:border-primary/60"
                  >
                    {card?.image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a listing photo can live on any host, as on the board
                      <img src={card.image} alt="" loading="lazy" decoding="async" className="h-24 w-24 shrink-0 rounded-control object-cover" />
                    ) : (
                      <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-control bg-surface-elevated text-subtle">
                        <Home className="h-6 w-6" aria-hidden />
                      </span>
                    )}
                    <span className="min-w-0 space-y-1">
                      <span className="block truncate font-medium text-text">{card?.title ?? 'A room to share'}</span>
                      <span className="flex items-center gap-1.5 text-body-sm font-medium text-text">
                        <Sparkles className="h-4 w-4 text-primary" aria-hidden />
                        {pct(m.score)}% match
                      </span>
                      <span className="flex flex-wrap items-center gap-2 text-body-sm text-subtle">
                        {area && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" aria-hidden />
                            {area}
                          </span>
                        )}
                        {m.rentCents != null && <span>${Math.round(m.rentCents / 100).toLocaleString('en-US')} a month</span>}
                      </span>
                      <FitChips chips={fitChips(m.fits, { city: m.city })} />
                    </span>
                  </Link>
                )
              })}
            </div>
          </div>
        ))}

      {activeTab === 'people' &&
        (people.length === 0 ? (
          <NoMatches title="No people matches yet." optedIn={consent.optedIn} steps="Save what you are looking for above and stay marked as looking. Other members searching for roommates show up here once they opt in to matching too." />
        ) : (
          <PeopleGrid people={people} />
        ))}

      {activeTab === 'yours' && (
        <div className="space-y-8">
          {myRooms.map((room, i) => (
            <section key={room.id} aria-labelledby={`room-${room.id}`}>
              <h2 id={`room-${room.id}`} className="mb-3 text-body font-semibold text-text">
                Who fits <Link href={`/housing/${room.id}`} className="underline">{room.title}</Link>
              </h2>
              {fits[i]?.length ? (
                <PeopleGrid people={fits[i]} />
              ) : (
                <NoMatches title="Nobody yet." optedIn={consent.optedIn} steps="People looking for a room show up here, best fit first." />
              )}
            </section>
          ))}
        </div>
      )}
    </IndexTemplate>
  )
}
