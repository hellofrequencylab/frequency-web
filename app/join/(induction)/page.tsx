// The Funnels induction page (ADR-068 → ADR-1090) — the sign-up front door at
// /join. Formerly app/onboarding/beta/page.tsx ("beta induction"); old URLs 308
// here. Mirrors the legacy onboarding page's auth + completed guards.

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { resolveFunnel } from '@/lib/funnels/resolve'
import { isPersonaId, type PersonaId } from '@/lib/onboarding/personas'
import { getReferrer } from '@/lib/qr/referral'
import { hasEffectivelyOnboarded } from '@/lib/onboarding/onboarded'
import { isSafeInAppPath, funnelLanding } from '@/lib/funnels/destination'
import type { FunnelDestination } from '@/lib/funnels/definitions'
import { getCallerProfile } from '@/lib/auth'
import { isStaff } from '@/lib/core/roles'
import { readPendingInduction } from './pending-induction'
import FunnelInduction from './induction'
import { FrequencyJoin } from '@/components/frequency/site/pages/join/frequency-join'
import FeatureFunnel from './feature-funnel'
import { SITE_DESIGN } from '@/lib/theme/design'
import { SiteShell } from '@/components/frequency/site/shell/site-shell'
import { OG_SITE } from '@/lib/site'
import { shareCardImages, twitterCardImages } from '@/lib/og/share-card-url'
import { claimTitleFor } from '@/lib/events/event-drafts'
import { getActiveCircleCount, getWhatsOn } from '@/components/frequency/site/pages/shared/data'
import { joinAreaFrom } from '@/components/frequency/site/pages/join/join-area'

// Under Frequency /join is the website's Get started page (Join.html's title and description), so it
// names itself; DAWN's /join keeps the root defaults it always had. /join stays out of the index by
// its own noindex (follow stays on so its links count); it is crawlable (app/robots.ts walls only
// /join/...), so no canonical is declared.
const JOIN_ROBOTS = { index: false, follow: true } as const
const JOIN_TITLE = 'Get started'
const JOIN_DESCRIPTION = 'Free for people, free to host. Tell us where you are and we’ll show you what’s happening.'
// What a shared link says under its card (WhatsApp, Facebook, iMessage): frequ.co/signup lands here.
const JOIN_SHARE_TITLE = 'You’re invited to Frequency'
const JOIN_SHARE_DESCRIPTION = 'Circles and events across North County, and the people who host them. Free to join.'

export async function generateMetadata(): Promise<Metadata> {
  if (SITE_DESIGN !== 'frequency') return { robots: JOIN_ROBOTS }
  // The share card is this page's own: /join is the link every CTA and every invite sends, and the
  // root card it inherited said url "/" with the home title. Since 2026-12-11 it draws its own card
  // (page/join in lib/og/page-cards.ts) instead of the general one, for frequ.co/signup.
  return {
    robots: JOIN_ROBOTS,
    title: JOIN_TITLE,
    description: JOIN_DESCRIPTION,
    openGraph: { ...OG_SITE, images: shareCardImages('page/join', JOIN_SHARE_TITLE), title: JOIN_SHARE_TITLE, description: JOIN_SHARE_DESCRIPTION, url: '/join', type: 'website' },
    twitter: { card: 'summary_large_image', title: JOIN_SHARE_TITLE, description: JOIN_SHARE_DESCRIPTION, images: twitterCardImages('page/join') },
  }
}

export default async function FunnelInductionPage({
  searchParams,
}: {
  searchParams: Promise<{ seq?: string; persona?: string; next?: string; preview?: string; geo?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // The sequence drives the copy. No ?seq (or ?seq=beta-default) = the base VERA
  // flow, fully merged with the owner's edits: resolveFunnel layers the coded
  // copy, the legacy /admin/vera induction tweaks, and the `beta-default` override
  // saved by the Default Funnel editor (/pages/sequences?tab=default). DB-built versions resolve the same way.
  const { seq: seqSlug, persona: personaSlug, next: nextParam, preview: previewParam, geo: geoParam } = await searchParams
  const seq = await resolveFunnel(seqSlug)
  // A `?next=` in-app path (e.g. an event-claim landing) overrides the sequence destination so
  // completion admits the new member (onboarding_completed) and lands them right back where they
  // came from. Validated as a safe same-origin path; anything else falls through to the sequence.
  const nextDestination: Extract<FunnelDestination, { mode: 'direct' }> | undefined =
    isSafeInAppPath(nextParam) ? { mode: 'direct', url: nextParam } : undefined
  // Who they said they are in the lead flow (ADR-125) — pre-selects the Welcome-beat
  // picker, branches the tour reel, and is stamped on the member at completion.
  const persona: PersonaId | undefined = isPersonaId(personaSlug) ? personaSlug : undefined
  const copy = { vera: seq.vera, heardAbout: seq.heardAbout }

  // If they scanned a member's QR code, the /q resolver dropped an fq_ref cookie.
  // Surface "Invited by {name}" through the induction so the welcome feels personal.
  const inviter = await getReferrer()

  // Signed-out visitors run the WHOLE cinematic induction with no login wall
  // (ADR-082): the join CTA opens the Funnel immediately. Sign-in is
  // collected at the final "step in" beat; the answers are stashed and written at
  // /join/complete after auth.
  // Niche-funnel config (ADR-funnels): the Slide-2 feature cards, the Slide-3 core
  // features, and the completion destination. Absent on the General funnel, so the
  // induction keeps its persona fork / reel / default landing exactly as today.
  const funnel = {
    slide2Features: seq.slide2Features,
    slide3Core: seq.slide3Core,
    // `?next=` (a claim landing, etc.) wins over the sequence's own destination.
    destination: nextDestination ?? seq.destination,
  }

  // FEATURE funnels (ADR-619) render the playable demo instead of the cinematic induction. The demo
  // + signup are one client component; a signed-out visitor runs it deferred and creates the account
  // at the end through the same stash + /complete pipeline.
  if (seq.style === 'feature' && seq.feature && !user) {
    const demo = <FeatureFunnel deferred sequence={seq.slug} feature={seq.feature} destination={funnel.destination} />
    return SITE_DESIGN === 'frequency' ? <SiteShell>{demo}</SiteShell> : demo
  }

  // RESUME (2026-09-11). Whatever this browser had already answered, and the beat it stopped on.
  // Without this the induction always restarted at beat 0 — see the note on PENDING_INDUCTION_COOKIE
  // in ./actions.ts for why that turned the app-shell's onboarding gate into a closed loop.
  const parked = await readPendingInduction()
  const resume = parked
    ? {
        initialBeat: parked.beat ?? 0,
        initialDisplayName: parked.displayName,
        initialLocation: parked.location,
        initialLat: parked.lat,
        initialLng: parked.lng,
        initialHeardAbout: parked.heardAbout ?? '',
        // A parked handle is one they already accepted, so it must not be re-derived from the name.
        parkedHandle: parked.handle,
      }
    : undefined

  // THE FREQUENCY BETA ENTRY (ADR-1737, SCAN-879). Under the Frequency design a signed-out visitor on the bare
  // /join gets the short Beta launch sequence: name and email (saved, and the sign-in link sent), then a photo
  // and a town, then "check your email". It parks its answers through the induction's own stash, and the
  // emailed link finishes at /join/complete exactly as the deferred induction does. A run this browser already
  // parked from the entry reopens on its second step. It wears the public site's chrome (header, footer, FX):
  // /join sits outside the (marketing) layout, so the shell is rendered here. DAWN never reaches this branch
  // (SITE_DESIGN is build-time).
  if (SITE_DESIGN === 'frequency' && !user && !seqSlug && !personaSlug && !nextParam) {
    const resumed = !!parked?.displayName && !!parked.handle
    // LIVE-3531: three upcoming events, so a cold tap sees what it is joining. LIVE-3591: they sit under the
    // form as one line with this week's count, so Google and "Join free" stay above the fold on a phone.
    // LIVE-3592: the live Circle count sits beside this week's count as the offer's proof.
    const circlesRead = getActiveCircleCount()
    const whatsOn = await getWhatsOn(3)
    const activeCircles = await circlesRead
    // LIVE-3593: the offer speaks to where the visitor is (Vercel IP geo). North County keeps its headline.
    // A preview deploy (never production) takes ?geo=City,REGION so each version can be checked from one place.
    const reqHeaders = await headers()
    const geoOverride = process.env.VERCEL_ENV !== 'production' && geoParam ? geoParam.split(',') : null
    const area = joinAreaFrom((name) =>
      geoOverride
        ? name === 'x-vercel-ip-city'
          ? (geoOverride[0] ?? null)
          : name === 'x-vercel-ip-country-region'
            ? (geoOverride[1] ?? null)
            : null
        : reqHeaders.get(name),
    )
    return (
      <SiteShell>
        <FrequencyJoin
          whatsOn={whatsOn.ok ? whatsOn.events : undefined}
          whatsOnWeek={whatsOn.ok ? whatsOn.thisWeek : undefined}
          activeCircles={activeCircles ?? undefined}
          area={area}
          initialStep={resumed ? 2 : 1}
          initialName={parked?.displayName ?? ''}
          initialHandle={resumed ? parked!.handle : ''}
          initialPlace={parked?.location ?? ''}
        />
      </SiteShell>
    )
  }

  // SCAN-851: a funnel link (?seq=, ?persona=, ?next=) reaches the same card. FunnelInduction branches on
  // SITE_DESIGN and carries the funnel, persona and landing through the emailed link; DAWN keeps the
  // cinematic induction exactly as before.
  if (!user) {
    const claimFor = nextDestination ? await claimTitleFor(nextDestination.url) : undefined
    const induction = <FunnelInduction deferred copy={copy} sequence={seq.slug} persona={persona} inviter={inviter} {...resume} {...funnel} claimFor={claimFor} />
    return SITE_DESIGN === 'frequency' ? <SiteShell>{induction}</SiteShell> : induction
  }

  // STAFF PREVIEW (the Preview buttons on /pages/sequences). A signed-in staff member opening a funnel from
  // the admin is already onboarded, so the redirect below sent them to the feed instead of the funnel. With
  // `?preview=1` a staff caller sees the funnel itself, through the same preview mode the sample page uses
  // (no server writes). Anyone else falls through to the normal behaviour.
  if (previewParam === '1' && isStaff((await getCallerProfile().catch(() => null))?.webRole)) {
    if (seq.style === 'feature' && seq.feature) {
      const demo = <FeatureFunnel deferred sequence={seq.slug} feature={seq.feature} destination={funnel.destination} />
      return SITE_DESIGN === 'frequency' ? <SiteShell>{demo}</SiteShell> : demo
    }
    const { data: previewRegions } = await supabase.from('nexus_regions').select('id, name').eq('depth', 0).order('name')
    const preview = (
      <FunnelInduction
        preview
        userId="preview"
        userEmail={user.email ?? ''}
        initialHandle=""
        regions={previewRegions ?? []}
        copy={copy}
        sequence={seq.slug}
        persona={persona}
        inviter={inviter}
        {...funnel}
      />
    )
    return SITE_DESIGN === 'frequency' ? <SiteShell>{preview}</SiteShell> : preview
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('handle, meta, current_season_zaps, lifetime_gems')
    .eq('auth_user_id', user.id)
    .single()

  // Already onboarded, or an existing active member who has plainly used the app but
  // never got the completion flag (seeded / pre-gate account) — don't re-induct them.
  // WHERE THEY GO INSTEAD (ADR-1238): the destination this funnel promised, not the feed. A niche door's
  // Start free is `/join?seq=<niche>`, and an existing member who clicks it asked for Create-a-Space
  // pre-seeded in that niche's Mode; a feature funnel's link asked for its feature. Until 2026-09-07 only
  // a `?next=` survived this branch and the sequence's own destination was dropped on the floor, so the
  // operator most likely to create a Space (one who already has an account) landed on /feed. The same
  // gate the completion action uses re-validates the path; a waitlist or absent destination still lands
  // on the feed exactly as before.
  if (hasEffectivelyOnboarded({
    meta: profile?.meta,
    currentSeasonZaps: profile?.current_season_zaps,
    lifetimeGems: profile?.lifetime_gems,
  })) redirect(funnelLanding(funnel.destination, '/feed'))

  // Signed-in (not yet onboarded) visitor on a feature funnel: play the demo, then land in the app.
  if (seq.style === 'feature' && seq.feature) {
    const demo = (
      <FeatureFunnel
        sequence={seq.slug}
        feature={seq.feature}
        destination={funnel.destination}
        userEmail={user.email ?? ''}
      />
    )
    return SITE_DESIGN === 'frequency' ? <SiteShell>{demo}</SiteShell> : demo
  }

  const { data: regions } = await supabase
    .from('nexus_regions')
    .select('id, name')
    .eq('depth', 0)
    .order('name')

  return (
    <FunnelInduction
      userId={user.id}
      userEmail={user.email ?? ''}
      initialHandle={profile?.handle ?? ''}
      regions={regions ?? []}
      copy={copy}
      sequence={seq.slug}
      persona={persona}
      inviter={inviter}
      {...resume}
      {...funnel}
    />
  )
}
