import { requestAppOrigin } from '@/lib/sites/host'
import { NextResponse, after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { isCodeLive } from '@/lib/qr/codes'
import { track } from '@/lib/analytics/track'
import { requestGoogleAllowed } from '@/lib/analytics/server-google-policy'
import {
  CHANNEL_COOKIE,
  FIRST_TOUCH_COOKIE,
  FIRST_TOUCH_MAX_AGE,
  encodeFirstTouch,
  type FirstTouch,
} from '@/lib/attribution/first-touch'
import { joinCircleAsMember } from '@/lib/circles/join'
import { listSpaceStewardIds, listSpaceEventCreatorIds } from '@/lib/events/placement'
import { isStaff, asWebRole } from '@/lib/core/roles'
import { log } from '@/lib/log'
import { listActiveVariants, pickVariant } from '@/lib/entry-points/ab'
import { referralsEnabled } from '@/lib/platform-flags'
import { normalizeSplash, splashRedirectLink } from '@/lib/qr/splash'
import { BOOKING_TOUCH, BOOKING_TOUCH_SECONDS, bookingTouchReceipt } from '@/lib/qr/booking-touch'
import { scanConsent, scanIsInvite } from '@/lib/qr/scan-attribution'
import { ASKED_PARAM, confirmPath, huntsToAskAbout, recordMemberScan } from '@/lib/qr/scan-ask'
import { isOfferCode, readOfferAsk } from '@/lib/qr/offer-ask'
import { OFFER_SEEN_PARAM, offerAskPath } from '@/lib/qr/offer-ask-copy'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { renderSplashPage } from '@/lib/qr/splash-render'
import { captureQrContact } from '@/lib/connections/qr-capture'
import { makeEventInviteToken } from '@/lib/qr/event-invite'
import {
  LEAD_GRAB_COOKIE,
  LEAD_GRAB_MAX_AGE,
  encodeLeadGrab,
  linkMemberToSpaceLead,
  type PendingLeadGrab,
} from '@/lib/crm/lead-capture'
import { SECURE_COOKIE } from '@/lib/http/cookie-secure'
import { isDatacenterTown } from '@/lib/site-watch/rules'
import { readGaIdentity } from '@/lib/analytics/ga-client-id'
import { isAutomatedRequest } from '@/lib/http/bot-ua'
import { isDripLinkSourceTag, isLikelyMailScannerClick } from '@/lib/spaces/drip-click'
import { GET as openMemberCard } from '@/app/c/[token]/route'

export const dynamic = 'force-dynamic'

// The universal dynamic-code resolver. A route handler (not a page) so it can set
// the referral cookie and redirect server-side. Logs the scan, then sends the
// visitor to the code's CURRENT destination:
//   • url      → the target (any link)
//   • node     → /n/<id> (the verified earn pipeline)
//   • action   → referral (cookie + sign-in, or owner profile) / gift_zap (confirm)
// qr_codes RLS denies client reads, so we use the admin client here.
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const admin = createAdminClient()
  // SPEED (PERF-053): who is scanning is read while the code row loads, not after it.
  const profileIdRead = getMyProfileId()
  const origin = requestAppOrigin(request.url)
  const to = (path: string) => NextResponse.redirect(new URL(path, origin))
  // LIVE-3982: a code whose target had no utm marks (every NFC tag, share and outreach links)
  // reached GA4 as Direct. Same-site landings now carry an allowlisted source
  // pair (lib/analytics/sanitize.ts) plus the code's id as utm_campaign (a UUID, which the
  // sanitizer keeps), unless the target already names its own source. Off-site targets are untouched.
  const tagged = (target: string, sourceTag: string | null, codeId: string): URL => {
    const url = new URL(target, origin)
    const bare = (host: string) => host.replace(/^www\./, '')
    if (bare(url.host) !== bare(new URL(origin).host) || url.searchParams.has('utm_source')) return url
    const [source, medium] = scanSourcePair(sourceTag)
    url.searchParams.set('utm_source', source)
    url.searchParams.set('utm_medium', medium)
    url.searchParams.set('utm_campaign', codeId)
    return url
  }
  const unavailable = to('/code-unavailable')

  // `splash` isn't in the generated DB types yet (ADR-246), so the typed `.select` rejects it. Read
  // this row through an UNTYPED client cast (like getSpaceBySlug reads `visibility` in store.ts) and
  // hand-type the projected shape, so the new `splash` column rides along with the existing columns.
  type CodeRow = {
    id: string
    active: boolean
    valid_from: string | null
    valid_until: string | null
    destination_type: string
    target_url: string | null
    alt_target_url: string | null
    switch_at: string | null
    node_id: string | null
    circle_id: string | null
    event_id: string | null
    purpose: string | null
    owner_profile_id: string | null
    created_by: string | null
    source_tag: string | null
    space_id: string | null
    splash: unknown
    created_at: string | null
  }
  type UntypedQuery = {
    select: (cols: string) => UntypedQuery
    eq: (col: string, val: string) => UntypedQuery
    maybeSingle: () => Promise<{ data: CodeRow | null }>
  }
  const untypedQr = (admin as unknown as { from: (t: string) => UntypedQuery }).from('qr_codes')
  const { data: code } = await untypedQr
    .select(
      'id, active, valid_from, valid_until, destination_type, target_url, alt_target_url, switch_at, node_id, circle_id, event_id, purpose, owner_profile_id, created_by, source_tag, space_id, splash, created_at',
    )
    .eq('slug', slug)
    .maybeSingle()

  if (!code || !isCodeLive(code)) {
    void profileIdRead.catch(() => null)
    return unavailable
  }

  // A/B (ADR-135): an entry point (url code) can split traffic across destination
  // variants. Pick one by weight; it overrides the target, is logged on the scan, and
  // (for an anonymous scanner) rides a fq_var cookie so the eventual signup attributes
  // its conversion to this variant. No active variants ⇒ the default destination.
  let abVariantKey: string | null = null
  let abTarget: string | null = null
  const [chosen, profileId] = await Promise.all([
    code.destination_type === 'url' ? listActiveVariants(code.id).then(pickVariant) : Promise.resolve(null),
    profileIdRead,
  ])
  if (chosen) {
    abVariantKey = chosen.key
    abTarget = chosen.targetUrl
  }

  // Best-effort scan log (with coarse IP-geo for the locator map) — never blocks the
  // redirect: it is written in after(), once the redirect has gone back to the phone (PERF-053).
  // The edge sets these; they're absent locally, so geo is just null then.
  const h = request.headers
  const city = h.get('x-vercel-ip-city')
  // Guard before coercion: Number(null) === 0, so an absent geo header would log a
  // phantom scan at (0,0). Read the raw header first and only coerce when present.
  const rawLat = h.get('x-vercel-ip-latitude')
  const rawLng = h.get('x-vercel-ip-longitude')
  const lat = rawLat ? Number(rawLat) : NaN
  const lng = rawLng ? Number(rawLng) : NaN
  // Channel attribution: a programmed NFC tag encodes `?m=nfc`; a printed QR has no
  // marker and falls back to 'qr'. Same code, distinct medium in the scan log.
  const medium = new URL(request.url).searchParams.get('m') === 'nfc' ? 'nfc' : 'qr'
  // SEC-051: a machine is redirected like anyone else but never counted. A HEAD probe, a browser
  // prefetch, an empty user agent, or a bot / preview / scripted client (curl, python-requests, a
  // link checker) used to write a qr_scans row and bump scan_count (1,482 fake scans in one day).
  // OPS-SW-1: mail scanners (Microsoft Defender in Boydton, VA and friends) open every link in an outreach
  // email from a datacenter with a browser user agent. A town that is only a datacenter for this audience
  // is not a person scanning a code.
  // OUTREACH HONEST COUNTS (EMAIL-127). A personal drip step's link is minted at send time, so a click inside two
  // minutes of its creation is a mail scanner that slipped past the town list (it uses a browser user agent). It is
  // redirected like anyone else and logged here, but treated as a machine: never counted, scored or fed to the
  // engagement rules. A real click on one of these links is an email click: the scan row cannot say 'email' yet
  // (qr_scans_medium_check and record_qr_scan only take 'qr' / 'nfc', so that needs a migration), so the row carries
  // variant_key 'email' instead (a drip code has no A/B variants) and the ledger event says 'email'.
  const outreach = isDripLinkSourceTag(code.source_tag)
  const mailScanner = outreach && isLikelyMailScannerClick(code.created_at, Date.now())
  if (mailScanner) log.info('qr.scan.mail_scanner', { codeId: code.id, sourceTag: code.source_tag })
  const clickMedium = outreach ? 'email' : medium
  const automated = isAutomatedRequest(request) || isDatacenterTown(city ? decodeURIComponent(city) : null) || mailScanner
  // WHAT THIS SCAN MAY CLAIM. Attribution needs a valid source and consent: a machine is not a source, and
  // a visitor who said no (or has not answered where the answer must come first) is redirected and counted
  // with nothing stored about where they came from. Every attribution write below asks this first.
  const mayAttribute = !automated && scanConsent(request.headers)
  // ASK FIRST (lib/qr/scan-ask.ts). A code in a running Hunt counts only after the member says so on
  // /scan/confirm, whatever they answered about cookies. The scan is logged on the way back, once. An event
  // code asks in its own branch below, after its scan is logged, so its way back is not logged again.
  // Signed-in people only: a machine is never asked or counted.
  const asked = !!profileId && new URL(request.url).searchParams.get(ASKED_PARAM) === '1'
  // AN OFFER ASKS FIRST TOO (lib/qr/offer-ask.ts): opening one is not a yes to marketing email. Asked once per
  // scan, before the scan is logged, and the offer opens whatever the answer. Not for the code's own maker.
  const query = new URL(request.url).searchParams
  const offerSeen = query.get(OFFER_SEEN_PARAM) === 'seen' || query.get(ASKED_PARAM) === '1'
  if (isOfferCode(code) && !automated && !offerSeen && (await readOfferAsk(slug, profileId).catch(() => null))) return to(offerAskPath(slug, medium))
  const asksAtDoor = code.destination_type === 'event' && !!code.event_id && !normalizeSplash(code.splash)
  if (profileId && !automated && !asked && !asksAtDoor && (await huntsToAskAbout(code.id, profileId)).length) return to(confirmPath(slug, medium))
  const alreadyLogged = asked && asksAtDoor
  if (!automated) {
    if (!alreadyLogged) after(async () => {
      await admin
        .rpc('record_qr_scan', {
          p_code_id: code.id,
          p_profile: mayAttribute ? profileId ?? undefined : undefined,
          p_country: mayAttribute ? h.get('x-vercel-ip-country') ?? undefined : undefined,
          p_city: mayAttribute && city ? decodeURIComponent(city) : undefined,
          p_lat: mayAttribute && Number.isFinite(lat) ? lat : undefined,
          p_lng: mayAttribute && Number.isFinite(lng) ? lng : undefined,
          p_medium: medium,
          // 'email' says what kind of link this is, not who opened it, so it needs no consent. The split-test arm does.
          p_variant: (mayAttribute ? abVariantKey : null) ?? (outreach ? 'email' : undefined),
        })
        .then(() => {}, () => {})
      if (!mayAttribute) {
        // A signed-in member who said no gets no event at all, not even a nameless one. A visitor nobody
        // knows is counted the way the scan row is: the code's own purpose and channel, no person, no
        // browser identity and no copy to Google.
        if (!profileId) {
          await track('qr.scanned', { purpose: code.purpose ?? 'none', destination: code.destination_type, medium: clickMedium }, null, { mirrorGa: false, gaIdentity: null }).catch(() => {})
        }
        return
      }
      // First-party + GA4 funnel event (covers dynamic links, member + marketing codes).
      // Google gets a copy only when this browser (and, signed in, this account) allows analytics
      // (SEC-042). The first-party scan count lands either way.
      // HYG-261: the scanner's own `_ga` identity, when the browser has one, so the scan joins that visitor
      // instead of minting a sourceless GA4 user. A first scan with no cookie stays first-party only.
      await readGaIdentity()
        .catch(() => null)
        .then((gaIdentity) => requestGoogleAllowed()
          .catch(() => false)
          .then((mirrorGa) => track('qr.scanned', { purpose: code.purpose ?? 'none', destination: code.destination_type, medium: clickMedium }, profileId, { mirrorGa, gaIdentity: mirrorGa ? gaIdentity : null })))
        .catch(() => {})
    })
  }

  // Any other code is kept in a member's own history only with the cookie consent, as it was for the scan row.
  if (profileId && mayAttribute && !asked && !asksAtDoor) void recordMemberScan(code.id, profileId).catch(() => {})

  // Owner-owned codes — member connect/referral codes AND crew marketing funnels —
  // credit their owner: drop the referral cookie for an ANONYMOUS scanner so a later
  // signup is attributed at onboarding (app/onboarding/actions.ts). A signed-in
  // member is already here, so there's nothing to attribute.
  // The referral master switch (platform_flags.referrals_enabled, operator control at
  // /admin/onboarding-controls) gates ONLY the attribution cookie: with referrals off
  // we still log the scan and redirect, we just don't drop fq_ref, so no new referral
  // credit accrues (existing rewards untouched). Defaults on; off cleanly stops attribution.
  // A MATCHING SPACE: a Space code credits its maker only while the maker still holds that Space.
  const creditOwner =
    mayAttribute &&
    !profileId &&
    !!code.owner_profile_id &&
    (await ownerMatchesSpace(code.owner_profile_id, code.space_id)) &&
    (await referralsEnabled())
  const hasFirstTouch = (request.headers.get('cookie') ?? '').includes(`${FIRST_TOUCH_COOKIE}=`)
  // SPACE LEAD-GRAB (CRM Phase 3): an anonymous scan of a Space lead-grab code carries a pending grab
  // so the eventual signup redeems the sealed lead into the Space CRM (app/onboarding/actions.ts →
  // claimPendingLeadGrab). Computed in the space-lead branch below; withReferral drops the cookie.
  let pendingLeadGrab: string | null = null
  const withReferral = (res: NextResponse) => {
    if (!mayAttribute) return res
    // Separate the latest guest scan from first-touch signup attribution.
    if (!profileId && code.space_id && !outreach && !alreadyLogged) {
      const receipt = bookingTouchReceipt(code.space_id, code.id, medium)
      if (receipt) res.cookies.set(BOOKING_TOUCH, receipt, {
        httpOnly: true, secure: SECURE_COOKIE, sameSite: 'lax', path: '/', maxAge: BOOKING_TOUCH_SECONDS,
      })
    }
    // Mark the channel for any anonymous scan (ADR-095) — attribution at signup.
    if (!profileId) {
      res.cookies.set(CHANNEL_COOKIE, 'qr_scan', { path: '/', maxAge: FIRST_TOUCH_MAX_AGE, sameSite: 'lax' })
      // First-touch wins: stamp the code/source only if no prior touch exists, so the
      // eventual signup traces to THIS poster (ADR-107). Persisted at onboarding.
      if (!hasFirstTouch) {
        const touch: FirstTouch = {
          ts: new Date().toISOString(),
          landing: `/q/${slug}`.slice(0, 200),
          code: slug,
          utm: { source: 'qr_scan', ...(code.source_tag ? { campaign: code.source_tag } : {}) },
        }
        res.cookies.set(FIRST_TOUCH_COOKIE, encodeFirstTouch(touch), {
          path: '/',
          maxAge: FIRST_TOUCH_MAX_AGE,
          sameSite: 'lax',
        })
      }
    }
    if (creditOwner && code.owner_profile_id) {
      res.cookies.set('fq_ref', code.owner_profile_id, {
        httpOnly: true,
        secure: SECURE_COOKIE,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
      })
    }
    // A/B: remember which variant this anonymous scanner saw, so their signup
    // attributes the conversion (app/onboarding/actions.ts → applyEntryPointConversion).
    if (!profileId && abVariantKey) {
      res.cookies.set('fq_var', `${code.id}:${abVariantKey}`, {
        httpOnly: true,
        secure: SECURE_COOKIE,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
      })
    }
    // Space lead-grab: an anonymous scanner's pending grab, redeemed at signup (down-spill on join).
    if (!profileId && pendingLeadGrab) {
      res.cookies.set(LEAD_GRAB_COOKIE, pendingLeadGrab, {
        httpOnly: true,
        secure: SECURE_COOKIE,
        sameSite: 'lax',
        path: '/',
        maxAge: LEAD_GRAB_MAX_AGE,
      })
    }
    return res
  }

  // IN-PERSON QR CAPTURE (CRM-STRATEGY §4, ADR-361, P2). When a SIGNED-IN member
  // scans another member's PERSONAL connect/referral code (owner-owned, the personal
  // connect QR), keep them as a private contact and drop them into the follow-up
  // moment. One-way only: pre-filled from the owner's PUBLIC profile, stamped with
  // where/when they met — it never touches the marketing `contacts` DB and never
  // notifies the owner.
  // Scope is narrow on purpose: only a signed-in NON-owner, only a personal code.
  // Everything else (anonymous scanners, self-scans, the owner-profile view, the
  // splash/url/event/circle branches, every cookie) is untouched below. If the
  // capture returns null (skip / any error), we fall through to the existing
  // behavior so the scan never breaks.
  const isPersonalCode =
    !!code.owner_profile_id && (code.purpose === 'connect' || code.purpose === 'referral')
  if (profileId && isPersonalCode && code.owner_profile_id && profileId !== code.owner_profile_id) {
    // Met-context from what the scan already knows: the event/Space the code carries
    // (if any), else the coarse IP-geo city. Date defaults to today inside capture.
    let metAt: string | null = code.event_id ? await eventTitle(admin, code.event_id) : null
    if (!metAt && city) metAt = decodeURIComponent(city)
    const contactId = await captureQrContact(profileId, code.owner_profile_id, { at: metAt })
    if (contactId) {
      // Land on the captured contact's detail page — the P1 "Follow up" section is
      // right there, so "set a follow-up now" is one tap away.
      return to(`/connections/${contactId}`)
    }
    // null → fall through to the existing signed-in routing (owner profile view, etc.).
  }

  // EVENT-INVITE CAPTURE LOOP (ADR-154, Phase 3 headline). An ANONYMOUS scan of a member's
  // ATTRIBUTED event QR (owner + event stamped) opens the PUBLIC, non-member RSVP capture
  // form. The inviter + event are handed off in a SIGNED token (never a client-trusted id),
  // minted here from the code's own owner_profile_id + event_id; the form resolves them by
  // verifying the token. Only for an anonymous scanner — a signed-in member falls through to
  // the normal event branch below (one-tap RSVP), and the owner scanning their own code does
  // too. withReferral still drops the referral/first-touch cookies, so a later signup by this
  // guest is attributed to the inviter.
  if (!profileId && code.owner_profile_id && code.event_id) {
    const token = makeEventInviteToken(code.owner_profile_id, code.event_id)
    return withReferral(to(`/rsvp/${token}`))
  }

  // SPACE QR LEAD-GRAB (CRM-MASTER-BUILD-PLAN §Phase 3, front door #1). A Space-owned code with
  // purpose 'lead' turns a scan into a sealed Space lead with the door auto-stamped. This is a pure
  // side-effect: it NEVER changes where the code redirects (splash / url / etc. below stay intact) and
  // is FAIL-SAFE — any error is swallowed so the scan never breaks. Two paths:
  //   • SIGNED-IN member (non-owner) → link immediately into the Space CRM (down-spill).
  //   • ANONYMOUS scanner → stash a pending grab so the eventual signup redeems the lead (claim-on-join).
  // The sealed lead always stays consent 'unknown', offer or not: only the tick on /unlock/offer makes it
  // mailable (saveOfferAnswer in lib/crm/lead-capture.ts).
  // The code's owner has to hold the Space it captures for (SCAN-774): a lead code is minted by a
  // Space steward (createSpaceCode), so a row whose owner is not one is not that Space's code and
  // captures nothing. An owner-less row is an operator code and keeps working.
  const isSpaceLead =
    !!code.space_id &&
    code.purpose === 'lead' &&
    (await ownerHoldsSpace(code.owner_profile_id, code.space_id))
  if (isSpaceLead && code.space_id) {
    // Met-context: the event the code carries, else the coarse IP-geo city (same source as personal capture).
    let where: string | null = code.event_id ? await eventTitle(admin, code.event_id) : null
    if (!where && city) where = decodeURIComponent(city)
    if (!mayAttribute) {
      // No consent or no person: the scan names nobody to the Space and promises nothing for later.
    } else if (profileId && profileId !== code.owner_profile_id) {
      // Down-spill: a signed-in member is linked into the Space CRM straight away, door stamped once.
      await linkMemberToSpaceLead({
        spaceId: code.space_id,
        profileId,
        door: 'space_qr',
        where,
        codeId: code.id,
        capturedByProfileId: code.owner_profile_id,
      }).catch(() => {})
    } else if (!profileId) {
      // Anonymous: remember the grab; withReferral drops the cookie, signup redeems it.
      const grab: PendingLeadGrab = {
        s: code.space_id,
        d: 'space_qr',
        c: code.id,
        ...(where ? { w: where } : {}),
        ...(code.owner_profile_id ? { by: code.owner_profile_id } : {}),
        ...(code.source_tag && code.source_tag !== 'offer' ? { l: code.source_tag } : {}),
      }
      pendingLeadGrab = encodeLeadGrab(grab) || null
    }
    // Fall through to the code's normal destination (splash / url / node / …) unchanged.
  }

  // SPLASH (ENTITY-SPACES-BUILD §C, Phase 2): when a code carries a valid splash, a scan sees the
  // splash landing instead of a bare redirect. Two behaviors, both AFTER the scan is logged + the
  // referral/first-touch cookies are set (so a splash code still counts + attributes):
  //   • A/B variant in play -> the variant wins (skip the splash), so split-traffic codes keep their
  //     existing behavior unchanged.
  //   • Otherwise, if the splash is a bare single link (one link, no blurb, no image), the landing
  //     would add nothing over its one button, so redirect straight to it (splashRedirectLink).
  //   • Otherwise RENDER the splash landing page (heading + blurb + image + links, the first link
  //     styled as the main button). The editor promises exactly this page, so a scan must show what
  //     the owner authored rather than skipping to link one (SCAN-780).
  // A code WITHOUT a splash (or a malformed one) falls through to every existing branch below,
  // unchanged. A relative-path or a same-origin CTA resolves against the request origin.
  const splash = abTarget ? null : normalizeSplash(code.splash)
  if (splash) {
    const shortcut = splashRedirectLink(splash)
    if (shortcut) {
      return withReferral(NextResponse.redirect(tagged(shortcut.url, code.source_tag, code.id)))
    }
    // Render the splash landing itself (cookies are set via withReferral on the HTML response).
    const html = renderSplashPage(splash, origin)
    return withReferral(
      new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }),
    )
  }

  if (code.destination_type === 'url' && (abTarget || code.target_url)) {
    // A/B variant wins; else time-aware: after switch_at, resolve to the alternate.
    const switched =
      code.switch_at && code.alt_target_url && new Date(code.switch_at).getTime() <= Date.now()
    const target = abTarget ?? (switched ? code.alt_target_url! : code.target_url!)
    // A tag or code that points at a member card (/c/<token>, how an NFC sticker reaches a card) opens the card
    // right here instead of sending the phone a second hop to /c (PERF-053: the tap went phone -> /q -> phone
    // -> /c -> phone -> page, and the middle round trip is what the owner saw as a slow frequencylocal.com).
    const card = memberCardPath(new URL(target, origin), origin)
    if (card) return withReferral(await openMemberCard(new Request(card, { headers: request.headers }), { params: Promise.resolve({ token: card.pathname.slice(3) }) }))
    return withReferral(NextResponse.redirect(tagged(target, code.source_tag, code.id)))
  }
  if (code.destination_type === 'node' && code.node_id) {
    // Carry the tap marker through so the check-in counts as an NFC tap, not a QR scan.
    return withReferral(to(`/n/${code.node_id}${medium === 'nfc' ? '?m=nfc' : ''}`))
  }

  // One-tap circle join: join on scan (signed-in), then land on the circle.
  if (code.destination_type === 'circle' && code.circle_id) {
    // `access` is newer than the generated types, so this row is read through the same untyped seam as
    // the code row above (and as lib/circles/join.ts reads it).
    type CircleRow = { slug: string; host_id: string | null; space_id: string | null; access?: unknown }
    const { data: circle } = await (admin as unknown as {
      from: (t: string) => { select: (c: string) => { eq: (col: string, val: string) => { maybeSingle: () => Promise<{ data: CircleRow | null }> } } }
    })
      .from('circles')
      .select('slug, host_id, space_id, access')
      .eq('id', code.circle_id)
      .maybeSingle()
    if (!circle) return unavailable
    // `invited` is true only when the code was minted by someone with authority over THIS circle:
    // its Host, a steward of its Space, or platform staff (SCAN-774). Then scanning it IS the
    // invite, and this is the one caller that may open a private circle's join (ADR-1015). A code
    // whose minter holds none of that is just a link to the circle: the scanner lands on it and
    // the default deny decides, the same as every other path.
    if (profileId) {
      const invited = await minterHoldsCircle(admin, code, circle)
      await joinCircleAsMember(profileId, code.circle_id, { invited }).catch(() => {})
      if (invited) {
        revalidatePath('/circles')
        revalidatePath('/feed')
      }
    }
    return withReferral(to(`/circles/${circle.slug}`))
  }

  // Event code: ask a signed-in member whether to check in, then land on the event. The scan itself saves
  // nothing: the RSVP and the verified-practice check-in run from the yes on /scan/confirm.
  if (code.destination_type === 'event' && code.event_id) {
    const { data: ev } = await admin
      .from('events')
      .select('slug')
      .eq('id', code.event_id)
      .maybeSingle()
    if (!ev) return unavailable
    // THE GUEST DOOR (PROG-GD4). A signed-out scan used to land on the bare event page, where a
    // visitor at event time met a note explaining that checking in needs an account. It now lands
    // on the guest RSVP form with the event chosen: `?door=guest` is the flag the page renders as
    // the door line and uses to lead with the form (the sign-in note steps aside). The seat that
    // form writes is the row the host marks attended from the roster, which is how a guest in the
    // room gets counted. Nothing runs here for a signed-out scanner: no RSVP, no check-in, no
    // ledger row. withReferral still drops the channel and first-touch cookies, so a later signup
    // by this guest is attributed to the poster they scanned.
    if (!profileId) return withReferral(to(`/events/${ev.slug}?door=guest`))
    // A machine is shown the event, never the question.
    return withReferral(to(automated || asked ? `/events/${ev.slug}` : confirmPath(slug, medium)))
  }

  if (code.destination_type === 'action' && code.owner_profile_id) {
    if (code.purpose === 'referral') {
      if (profileId) {
        // Already a member — there's nothing to attribute; show the owner.
        const handle = await ownerHandle(admin, code.owner_profile_id)
        return to(handle ? `/people/${handle}` : '/')
      }
      // New visitor — remember who referred them, then send to sign-in.
      return withReferral(to('/sign-in'))
    }
    if (code.purpose === 'gift_zap') {
      if (!profileId) return withReferral(to(`/sign-in?next=/q/${slug}`))
      return to(`/g/${slug}`) // confirm page → POST awards the zap
    }
  }

  return unavailable
}

/** Does the minter of a circle code hold authority over that circle: its Host, a steward of its
 *  Space, or platform staff? The minter is the row's creator, else its owner. A row with neither on
 *  record vouches for nobody, so it is a plain link, never an invite (fail-closed, SCAN-774). */
async function minterHoldsCircle(
  admin: ReturnType<typeof createAdminClient>,
  code: { created_by: string | null; owner_profile_id: string | null },
  circle: { host_id: string | null; space_id: string | null; access?: unknown },
): Promise<boolean> {
  // A scan is never proof of membership or payment: where a Space seat, a Space membership or a paid
  // tier opens the Circle, no code is an invite. It is a link, and the Circle's own rule decides.
  if (!scanIsInvite(circle.access)) return false
  const minter = code.created_by ?? code.owner_profile_id
  if (!minter) return false
  if (circle.host_id && minter === circle.host_id) return true
  if (circle.space_id && (await listSpaceStewardIds(circle.space_id)).includes(minter)) return true
  const { data: p } = await admin.from('profiles').select('web_role').eq('id', minter).maybeSingle()
  return isStaff(asWebRole(p?.web_role))
}

/** Does a Space code's owner hold that Space: its owner or an ACTIVE editor+ member, the same seats
 *  createSpaceCode admits (canEditProfile)? An owner-less code is an operator code and passes. */
async function ownerHoldsSpace(ownerId: string | null, spaceId: string): Promise<boolean> {
  if (!ownerId) return true
  return (await listSpaceEventCreatorIds(spaceId)).includes(ownerId)
}

/** May a code's owner be credited for it? A code with no Space, or on the platform hub, is personal and
 *  credits its owner. A Space code credits its maker only while the maker still holds that Space. When
 *  the hub cannot be read and the maker does not hold the Space, the answer is unknown, so nobody. */
async function ownerMatchesSpace(ownerId: string, spaceId: string | null): Promise<boolean> {
  if (!spaceId) return true
  const root = await loadRootSpaceId()
  if (root && spaceId === root) return true
  return ownerHoldsSpace(ownerId, spaceId)
}

async function ownerHandle(
  admin: ReturnType<typeof createAdminClient>,
  ownerId: string,
): Promise<string | null> {
  const { data } = await admin.from('profiles').select('handle').eq('id', ownerId).maybeSingle()
  return data?.handle ?? null
}

/** The title of the event a code carries (for the met-context stamp), or null. */
async function eventTitle(
  admin: ReturnType<typeof createAdminClient>,
  eventId: string,
): Promise<string | null> {
  const { data } = await admin.from('events').select('title').eq('id', eventId).maybeSingle()
  return data?.title ?? null
}

/** The member-card tap URL (/c/<token>) a code's target names on this site, or null. */
function memberCardPath(target: URL, origin: string): URL | null {
  const bare = (host: string) => host.replace(/^www\./, '')
  if (bare(target.host) !== bare(new URL(origin).host)) return null
  return /^\/c\/[A-Za-z0-9_-]{8,64}$/.test(target.pathname) ? new URL(target.pathname, origin) : null
}

/** LIVE-3982: the allowlisted utm pair a code's source_tag lands as. Every pair here must be in
 *  the sanitizer's pair list (lib/analytics/sanitize.ts) or GA4 never sees it. */
function scanSourcePair(sourceTag: string | null): [string, string] {
  const tag = (sourceTag ?? '').toLowerCase()
  if (tag.startsWith('local-groups')) return ['local-groups', 'social']
  if (tag.startsWith('share')) return ['share', 'social']
  if (tag.includes('whatsapp')) return ['outreach', 'whatsapp']
  if (tag.startsWith('outreach')) return ['outreach', 'email']
  if (/^(creator-beta|personal-list|members-|jan01-)/.test(tag)) return ['frequency', 'email']
  return ['qr_scan', 'qr']
}
