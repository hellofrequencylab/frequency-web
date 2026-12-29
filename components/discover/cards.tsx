import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, Users, MapPin, CalendarDays, Map as MapIcon } from 'lucide-react'
import { getInitials, relativeTime } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { eventDateBadge, formatEventDate } from '@/lib/discover'
import type { PublicCircle, PublicEvent, PublicPost, TopicalChannel } from '@/lib/discover'
import type { JourneyPlan } from '@/lib/journey-plans'
import { Button, Card } from '@/components/marketing/marketing-ui'
import { isPostPhotoUrl } from '@/lib/feed/post-photo-path'

// Presentational building blocks shared by the /discover hub and detail pages.
// Social items (circles, events, authors) link STRAIGHT AT the real in-app community
// item. Topic cards stay on the public /discover/topics browse.
//
// These links used to run through communityHref(path, isAuthed), which rewrote them to
// `/sign-in?next=<path>` for a signed-out reader — and that boolean was the only reason six
// statically-rendered /discover pages awaited `supabase.auth.getUser()`, which is a dynamic API
// and silently voided every one of their `export const revalidate = 3600` (LIVE-012).
//
// The rewrite is now redundant, and it was also making the WORSE choice of the two:
//   · proxy.ts sets `?next=<destination>` on its own sign-in redirect (since #2132), so a
//     signed-out visitor who lands on a protected path keeps their destination anyway — the
//     rewrite bought nothing on /people;
//   · /circles/<slug> is no longer a bounce at all. It has a public twin, so proxy.ts lets it
//     through and the (main) layout redirects to /discover/circles/<slug> — the reader SEES the
//     Circle instead of a sign-in form;
//   · /events/<slug> is anon-readable outright (isPublicEventView), so the rewrite was sending
//     people to a login wall in front of an already-public page.
// Crawlers gain too: /circles and /people are robots-disallowed, so a bot now skips these links
// entirely instead of fetching a /sign-in?next= dead end it can only discover is noindex.

// ── Channel card ──────────────────────────────────────────────────────────────

export function ChannelCard({
  channel,
  circleCount,
}: {
  channel: TopicalChannel
  circleCount?: number
}) {
  return (
    <Link href={`/discover/topics/${channel.slug}`} className="group block h-full">
      <Card tone="feature" className="h-full hover:border-border-strong transition-colors flex flex-col">
        <h3 className="break-words text-body font-bold text-text mb-2 group-hover:text-primary-strong transition-colors">
          {channel.name}
        </h3>
        {channel.description && (
          <p className="text-body-sm text-muted leading-relaxed line-clamp-3 flex-1">
            {channel.description}
          </p>
        )}
        {/* The ONLY live box on this card, so it is the only one masked (`data-visual-mask`,
            ADR-1277, LIVE-301). The name and the description come from `topical_channels`
            ordered by `display_order` — operator-edited, and no clock moves them. This tally is
            counted off the `public_circles` read, so it moves the moment a Circle is created,
            archived, or switches Channel. Masking the whole card instead would blind the gate to
            a real regression in the card's own design. */}
        {typeof circleCount === 'number' && (
          <p data-visual-mask="discover-channel-circle-count" className="text-meta text-subtle mt-4 font-medium">
            {circleCount} {circleCount === 1 ? 'circle' : 'circles'}
          </p>
        )}
      </Card>
    </Link>
  )
}

// ── Circle card ───────────────────────────────────────────────────────────────

export function CircleCard({ circle }: { circle: PublicCircle }) {
  return (
    <Link href={`/circles/${circle.slug}`} className="group block h-full">
      <Card tone="feature" pad="p-5" className="h-full hover:border-border-strong transition-colors flex flex-col">
      <div className="flex items-start justify-between gap-3 mb-2">
        {/* min-w-0 + break-words: a flex child cannot shrink below its min-content width, and
            /discover renders OUTSIDE the app shell, which is the only thing in this codebase
            carrying overflow-x-clip. Without these a single long, hyphen-free name scrolls the
            page sideways. Names here are member-supplied, so the input is unbounded. */}
        <h3 className="min-w-0 break-words text-body font-bold text-text group-hover:text-primary-strong transition-colors">
          {circle.name}
        </h3>
        {circle.status === 'forming' && (
          <span className="shrink-0 text-3xs px-1.5 py-0.5 rounded-md font-medium bg-warning-bg text-warning capitalize">
            forming
          </span>
        )}
      </div>
      {circle.about && (
        <p className="text-body-sm text-muted leading-relaxed line-clamp-2 flex-1">{circle.about}</p>
      )}
      <div className="flex items-center gap-4 text-meta text-subtle mt-4">
        <span className="inline-flex items-center gap-1">
          <Users className="w-3.5 h-3.5" />
          {circle.member_count}
        </span>
        {circle.city && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5" />
            {circle.city}
          </span>
        )}
        {circle.channel_name && <span className="ml-auto">{circle.channel_name}</span>}
      </div>
      </Card>
    </Link>
  )
}

// ── Event row ─────────────────────────────────────────────────────────────────

export function EventRow({ event }: { event: PublicEvent }) {
  const badge = eventDateBadge(event.starts_at)
  return (
    <Link href={`/events/${event.slug}`} className="block">
      <Card
        tone="feature"
        className="flex items-center gap-4 px-5 py-4 hover:border-border-strong hover:shadow-pop transition-all"
      >
        <div className="shrink-0 w-12 h-12 rounded-xl bg-primary-bg flex flex-col items-center justify-center">
          <span className="text-3xs font-bold text-primary-strong leading-none">{badge.month}</span>
          <span className="text-body font-bold text-primary-strong leading-tight">{badge.day}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-body-sm font-semibold text-text truncate">{event.title}</p>
          <p className="text-meta text-subtle mt-0.5">
            {formatEventDate(event.starts_at)}
            {event.city && <> &middot; {event.city}</>}
          </p>
        </div>
        <ArrowRight className="w-4 h-4 text-primary-strong shrink-0" />
      </Card>
    </Link>
  )
}

// ── Journey card ──────────────────────────────────────────────────────────────
// A published library Journey on the public discover browse. Links straight to
// the public detail page (no auth wall) — the whole point is an indexable,
// shareable surface. Adopting happens after sign-in, on the detail page.

export function JourneyCard({ journey }: { journey: JourneyPlan }) {
  return (
    <Link href={`/discover/journeys/${journey.slug}`} className="group block h-full">
      <Card tone="feature" pad="p-5" className="h-full hover:border-border-strong transition-colors flex flex-col">
        <div className="flex items-start gap-3 mb-2">
          {journey.emoji ? (
            <span className="text-page-title leading-none shrink-0" aria-hidden>
              {journey.emoji}
            </span>
          ) : (
            <span className="shrink-0 inline-flex h-8 w-8 items-center justify-center rounded-control bg-primary-bg text-primary-strong">
              <MapIcon className="w-4 h-4" />
            </span>
          )}
          <h3 className="min-w-0 break-words text-body font-bold text-text group-hover:text-primary-strong transition-colors">
            {journey.title}
          </h3>
        </div>
        {journey.summary && (
          <p className="text-body-sm text-muted leading-relaxed line-clamp-3 flex-1">{journey.summary}</p>
        )}
        <div className="flex items-center gap-4 text-meta text-subtle mt-4">
          {journey.adopt_count > 0 && (
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              {journey.adopt_count} on this Journey
            </span>
          )}
          {journey.official && (
            <span className="ml-auto font-medium text-primary-strong">Official</span>
          )}
        </div>
      </Card>
    </Link>
  )
}

// ── Post preview (read-only social proof) ─────────────────────────────────────

export function PostPreview({ post }: { post: PublicPost }) {
  const initials = post.author_display_name ? getInitials(post.author_display_name) : '?'
  const avatar = post.author_avatar_url ? (
    <Image
      src={avatarSrc(post.author_avatar_url)}
      alt={post.author_display_name ?? 'Member'}
      width={40}
      height={40}
      className="w-10 h-10 rounded-pill object-cover shrink-0"
      style={avatarFocusStyle(post.author_avatar_url)}
    />
  ) : (
    <div className="w-10 h-10 rounded-pill bg-surface-elevated text-muted text-meta font-semibold flex items-center justify-center shrink-0 select-none">
      {initials}
    </div>
  )
  const identity = (
    <>
      {avatar}
      <div className="flex-1 min-w-0">
        <span className="text-body-sm font-semibold text-text truncate block">
          {post.author_display_name ?? 'Community member'}
        </span>
        <p className="text-2xs text-muted mt-0.5">
          {post.author_handle && <>@{post.author_handle} · </>}
          {relativeTime(post.created_at)}
        </p>
      </div>
    </>
  )
  return (
    <article className="rounded-card border border-border bg-surface lift-1 p-4">
      {post.author_handle ? (
        <Link
          href={`/people/${post.author_handle}`}
          className="flex items-start gap-3 mb-3 group"
        >
          {identity}
        </Link>
      ) : (
        <div className="flex items-start gap-3 mb-3">{identity}</div>
      )}
      <p className="text-body-sm text-text leading-relaxed line-clamp-3 mb-3">{post.body}</p>
      {post.media_urls && post.media_urls.length > 0 && (
        <div className="relative h-72 w-full rounded-card overflow-hidden border border-border">
          <Image
            src={post.media_urls[0]}
            alt="Post attachment"
            // SEC-083: gated post photos answer per viewer; skip the optimizer (no cookies there).
            unoptimized={isPostPhotoUrl(post.media_urls[0])}
            fill
            sizes="(min-width: 768px) 36rem, 100vw"
            className="object-cover"
          />
        </div>
      )}
    </article>
  )
}

// ── Sign-in CTA ───────────────────────────────────────────────────────────────

// The single conversion moment on Discover. `href` defaults to /sign-in for the
// "you already have an account" pages; the browse pages pass BETA_CTA_HREF so a
// warm visitor lands straight in the induction. It replaced an inline email form
// that captured people onto a waitlist -- the beta is open, so there is no queue
// to join and nothing to capture. One component now, not a form and a card.
export function SignInCta({
  title,
  body,
  action = 'Get started',
  href = '/sign-in',
}: {
  title: string
  body: string
  action?: string
  href?: string
}) {
  return (
    <Card tone="feature" pad="p-8" className="text-center">
      <p className="text-body-lg font-bold text-text mb-2">{title}</p>
      <p className="text-body-sm text-muted leading-relaxed mb-6 max-w-sm mx-auto">{body}</p>
      <Button href={href} size="sm">
        {action}
      </Button>
    </Card>
  )
}

// ── Icon re-export ────────────────────────────────────────────────────────────
// SectionHeading + the photo hero now live solely in the marketing kit; Discover
// imports PhotoHero / SectionHeading directly from there. No divergent copies.
export { CalendarDays }
