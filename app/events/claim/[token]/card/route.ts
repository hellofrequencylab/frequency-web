import { createAdminClient } from '@/lib/supabase/admin'
import { isLivePrivateDraft, readPrivateDraft } from '@/lib/events/private-draft'
import { CATEGORY_OPTIONS } from '@/lib/events/options'
import { previewCardResponse, previewWhen, type PreviewCardInput } from '@/lib/og/preview-card'

export const runtime = 'nodejs'

// THE PRIVATE PREVIEW CARD (EMAIL-125, owner 2026-12-16): /events/claim/<token>/card, the picture of an
// organizer's own PRIVATE claim draft that the "card" half of the founder preview email shows inline
// (lib/spaces/preview-email.ts). The look lives in lib/og/preview-card.tsx.
//
// Only a LIVE private draft behind the token resolves (published status, private, unclaimed, not removed,
// not past its 30 days): the same gate the claim page uses to show it. Anything else (a guessed token, a
// published or deleted draft) gets the neutral "This preview is gone" card, so a token reveals nothing once
// the draft is gone. Short cache, and never indexed: the organizer's Delete should take the picture down
// with the draft, not a day later.

type Row = {
  id: string
  title: string | null
  starts_at: string | null
  ends_at: string | null
  location: string | null
  organizer_name: string | null
  category: string | null
  time_zone: string | null
  visibility: string | null
  host_id: string | null
  claimed_at: string | null
  removed_at: string | null
  details: unknown
}

const HEADERS = {
  'Cache-Control': 'public, max-age=300, s-maxage=300',
  'X-Robots-Tag': 'noindex, nofollow, noimageindex',
}

/** The host's own site as a bare host name, from where the hunt found the event. */
function sourceHost(details: unknown): string | null {
  const fw = (details as { flowweb?: { event_url?: unknown; source_url?: unknown } } | null)?.flowweb
  for (const raw of [fw?.event_url, fw?.source_url]) {
    if (typeof raw !== 'string' || !URL.canParse(raw)) continue
    const host = new URL(raw).hostname.replace(/^www\./, '')
    if (host) return host
  }
  return null
}

function withHeaders(res: Response): Response {
  const headers = new Headers(res.headers)
  for (const [k, v] of Object.entries(HEADERS)) headers.set(k, v)
  return new Response(res.body, { status: res.status, headers })
}

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  let row: Row | null = null
  if (token && token.length >= 8 && /^[A-Za-z0-9_-]+$/.test(token)) {
    try {
      const { data } = await createAdminClient()
        .from('events')
        .select('id, title, starts_at, ends_at, location, organizer_name, category, time_zone, visibility, host_id, claimed_at, removed_at, details')
        .eq('claim_token', token)
        .eq('status', 'published')
        .maybeSingle()
      row = (data ?? null) as unknown as Row | null
    } catch {
      row = null
    }
  }

  const live = !!row && !row.host_id && !row.claimed_at && !row.removed_at && isLivePrivateDraft(row.details, row.visibility)
  const input: PreviewCardInput =
    live && row
      ? {
          live: true,
          title: (row.title ?? '').trim(),
          kicker: CATEGORY_OPTIONS.find((o) => o.value === row.category)?.label ?? null,
          ...previewWhen(row.starts_at, row.ends_at, row.time_zone),
          place: row.location,
          host: row.organizer_name,
          sourceHost: sourceHost(row.details),
          coverUrl: readPrivateDraft(row.details)?.images[0] ?? null,
        }
      : { live: false, title: '' }
  return withHeaders(await previewCardResponse(input))
}
