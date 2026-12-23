import { createHash } from 'node:crypto'
import { getCallerProfile } from '@/lib/auth'
import { deferHuntEvent, reasonClass } from '@/lib/hunts/analytics'
import { claimAsPlayer, loadScanPlacement } from '@/lib/hunts/claim-store'
import { closedAnswer } from '@/lib/hunts/closures'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { isCrawler, resolvePlacement } from '@/lib/hunts/placement'
import { claimAsTeamMember, myTeam } from '@/lib/hunts/team-store'
import { teamClaimKey } from '@/lib/hunts/teams'
import { appOrigin } from '@/lib/sites/host'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ code: string }> }

const privateHeaders = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }
const notFound = () => new Response('Not found.', { status: 404, headers: privateHeaders })
const redirect = (url: URL, status: 302 | 303) =>
  new Response(null, { status, headers: { ...privateHeaders, Location: url.href } })

function configuredOrigin(value: string | undefined): URL | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    return url.pathname === '/' && !url.search && !url.hash ? url : null
  } catch {
    return null
  }
}

/** Trust exact configured origins, never a forwarded host or an arbitrary Vercel domain. */
function scanOrigin(requestOrigin: string): URL | null {
  const app = configuredOrigin(process.env.NEXT_PUBLIC_APP_URL)
  if (app?.origin === requestOrigin) return app
  if (process.env.VERCEL_ENV === 'preview') {
    for (const host of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
      const preview = host && configuredOrigin(`https://${host}`)
      if (preview && preview.origin === requestOrigin) return preview
    }
  }
  return configuredOrigin(appOrigin())
}

export async function GET(request: Request, { params }: Context) {
  if (!huntSwitchOn('claims')) return notFound()

  const requestUrl = new URL(request.url)
  const origin = scanOrigin(requestUrl.origin)
  if (!origin) return notFound()

  const { code } = await params
  const placement = await loadScanPlacement({ code })
  const scanPath = `/hunts/p/${encodeURIComponent(code)}`
  const resolution = resolvePlacement({
    placement,
    canonicalHost: origin.host,
    requestHost: requestUrl.host,
    path: scanPath,
    userAgent: request.headers.get('user-agent'),
  })
  if (resolution.kind === 'refuse' || !placement?.huntSlug) return notFound()
  if (resolution.kind === 'redirect' || requestUrl.origin !== origin.origin) {
    return redirect(new URL(scanPath, origin), 302)
  }

  const landing = new URL(`/play/${encodeURIComponent(placement.huntSlug)}`, origin)
  const caller = resolution.canClaim ? await getCallerProfile() : null
  if (caller) landing.searchParams.set('p', code)
  // FH-025: a person's scan is counted (never a crawler's), with no code and no placement on the event.
  // A signed-out scan stays first-party unless guest forwarding is switched on.
  if (resolution.canClaim) {
    deferHuntEvent({ event: 'hunt.placement_scan', actorProfileId: caller?.id ?? null, props: { hunt_id: placement.huntId, reason_class: 'opened' } })
  }
  return redirect(landing, 302)
}

async function readToken(request: Request): Promise<string | null> {
  try {
    const fields = [...(await request.formData()).entries()]
    if (fields.length !== 1) return null
    const [name, value] = fields[0]
    return name === 'token' && typeof value === 'string' && value.length > 0 && value.length <= 2000 ? value : null
  } catch {
    return null
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!huntSwitchOn('claims')) return notFound()

  const requestOrigin = new URL(request.url).origin
  const origin = scanOrigin(requestOrigin)
  if (origin?.origin !== requestOrigin || request.headers.get('origin') !== requestOrigin || isCrawler(request.headers.get('user-agent'))) {
    return new Response('Open the Trail to confirm this stop.', { status: 403, headers: privateHeaders })
  }

  const caller = await getCallerProfile()
  if (!caller) return new Response('Sign in to confirm this stop.', { status: 401, headers: privateHeaders })
  const token = await readToken(request)
  if (!token) return new Response('Open the stop and try again.', { status: 400, headers: privateHeaders })

  const { code } = await params
  const placement = await loadScanPlacement({ code })
  if (!placement?.huntSlug || placement.revokedAt) return notFound()

  const nowEpoch = Math.floor(Date.now() / 1000)
  // FH-043S: a member of an Expedition team credits the team's one run, never their own. The token the
  // landing issued names that run; the key matches the typed form, so a scan after a typed code replays.
  const team = await myTeam(caller.id, placement.huntSlug)
  const outcome = team
    ? await claimAsTeamMember(caller.id, { slug: placement.huntSlug, code, token, idempotencyKey: teamClaimKey(caller.id, placement.huntSlug, code), nowEpoch })
    : await claimAsPlayer(caller.id, {
      placementId: placement.id,
      token,
      idempotencyKey: createHash('sha256').update(token).digest('hex'),
      nowEpoch,
    })
  deferHuntEvent({
    event: 'hunt.stop_claim',
    actorProfileId: caller.id,
    props: { hunt_id: placement.huntId, assurance: 'signed_node', reason_class: reasonClass(outcome.ok ? outcome.result : outcome.reason), replayed: outcome.ok && outcome.replayed },
  })
  const landing = new URL(`/play/${encodeURIComponent(placement.huntSlug)}`, origin)
  const result = outcome.ok ? outcome.result : null
  // FH-020V: a visit kept for staff review is its own answer on the landing, never a credit and never a refusal.
  landing.searchParams.set('claim', result === 'credited' || result === 'already_credited' || result === 'held'
    ? (team && result !== 'held' ? `team_${result}` : result)
    : !outcome.ok && outcome.reason === 'roster_not_locked' ? 'team_not_locked'
      // FH-042S: a Mystery stop asks its question on the Trail page, where the answer form is.
      : !outcome.ok && (outcome.reason === 'answer_required' || outcome.reason === 'answer_wrong') ? 'answer'
        : !outcome.ok && outcome.reason === 'answer_locked' ? 'answer_locked'
          // A venue that left the route, or a Trail or stop outside its dates, is its own answer too.
          : closedAnswer(result) ?? 'unavailable')
  return redirect(landing, 303)
}
