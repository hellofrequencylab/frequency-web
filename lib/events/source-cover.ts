import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { fetchPinned } from '@/lib/net/pinned-fetch'
import { parsePreview } from '@/lib/link-preview/core'
import { EVENT_MEDIA_BUCKET } from './hero-url'
import { POSTER_BUCKET } from './poster-media'

// A LISTED EVENT CARRIES ITS OWN PICTURE (LIVE-3521, owner 2026-12-11: "be sure the images are there").
//
// The events we listed from Eventbrite and LocallyWell came in with a source link and no picture, so every one of
// them showed a bare page. This pass copies the listing's own picture (the source page's og:image, or a picture we
// already noted in details.source_image_url) into the public event-media bucket and makes it the cover, on every
// date that shares the source link. Staff can also hand any event a picture to use (details.source_image_url, e.g.
// a theme's own photo under /sites/), which the same pass copies. It runs inside the embed-events cron, a few events a run.
//
// Only events with no cover and no poster: unclaimed listings with a source page, or events with a noted picture. Each event is
// tried once: details.source_cover records the attempt, found or not, so a page that blocks us is not refetched
// every half hour. The organizer replaces the picture the moment they claim.

const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const UA = 'FrequencyListing/1.0 (+https://frequencylocal.com)'

type Details = Record<string, unknown>
interface Row {
  id: string
  details: Details | null
}

const typeOf = (h: string | undefined) => (h ?? '').split(';')[0].trim().toLowerCase()

/** PURE. The picture to copy: one we already noted, else the page's og:image (Eventbrite wraps it in /_next/image). */
export function pickSourceImage(details: Details | null, pageImage: string | null): string | null {
  const noted = typeof details?.source_image_url === 'string' ? details.source_image_url.trim() : ''
  const raw = noted || pageImage || ''
  if (!raw.startsWith('https://')) return null
  try {
    const u = new URL(raw)
    const inner = u.pathname.endsWith('/_next/image') ? u.searchParams.get('url') : null
    return inner && inner.startsWith('https://') ? inner : u.toString()
  } catch {
    return null
  }
}

async function pageImage(sourceUrl: string): Promise<string | null> {
  const res = await fetchPinned(sourceUrl, {
    maxBytes: 512 * 1024,
    truncate: true,
    timeoutMs: 6000,
    headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
    accept: (status, headers) => status >= 200 && status < 300 && /text\/html|application\/xhtml/i.test(headers['content-type'] ?? ''),
  })
  return res ? parsePreview(res.body.toString('utf8'), res.finalUrl).imageUrl : null
}

async function copyCover(eventId: string, imageUrl: string): Promise<string | null> {
  const res = await fetchPinned(imageUrl, {
    maxBytes: MAX_IMAGE_BYTES,
    timeoutMs: 10_000,
    headers: { 'user-agent': UA },
    accept: (_s, headers) => typeOf(headers['content-type']) in IMAGE_TYPES,
  })
  if (!res || res.status < 200 || res.status >= 300 || res.body.length < 5 * 1024) return null
  const type = typeOf(res.headers['content-type'])
  const ext = IMAGE_TYPES[type]
  if (!ext) return null
  const path = `listed/${eventId}.${ext}`
  const { error } = await createAdminClient()
    .storage.from(EVENT_MEDIA_BUCKET)
    .upload(path, new Uint8Array(res.body), { contentType: type, upsert: true })
  return error ? null : path
}

// A SCANNED FLYER IS A PICTURE TOO (LIVE-3522). An event whose only artwork is a scanned poster (private bucket, signed
// URLs) showed a bare public page, because the public share page draws the event-media cover only. Copy the poster
// into event-media as the cover, once, so every page and card has it.
async function copyPosterCovers(limit: number): Promise<number> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select('id, poster_path, details')
    .is('removed_at', null)
    .is('cover_image_path', null)
    .not('poster_path', 'is', null)
    .eq('status', 'published')
    .is('details->source_cover', null)
    .gte('starts_at', new Date(Date.now() - 86_400_000).toISOString())
    .order('starts_at', { ascending: true })
    .limit(limit)
  let covered = 0
  for (const row of (data ?? []) as (Row & { poster_path: string })[]) {
    let path: string | null = null
    try {
      const { data: blob } = await admin.storage.from(POSTER_BUCKET).download(row.poster_path)
      const type = typeOf(blob?.type)
      const ext = IMAGE_TYPES[type] ?? (/\.png$/i.test(row.poster_path) ? 'png' : 'jpg')
      if (blob && blob.size >= 5 * 1024 && blob.size <= MAX_IMAGE_BYTES) {
        const target = `listed/${row.id}.${ext}`
        const { error } = await admin.storage
          .from(EVENT_MEDIA_BUCKET)
          .upload(target, new Uint8Array(await blob.arrayBuffer()), { contentType: IMAGE_TYPES[type] ? type : `image/${ext === 'jpg' ? 'jpeg' : ext}`, upsert: true })
        path = error ? null : target
      }
    } catch {
      path = null
    }
    await admin
      .from('events')
      .update({
        ...(path ? { cover_image_path: path, gallery_image_paths: [path] } : {}),
        details: { ...(row.details ?? {}), source_cover: { at: new Date().toISOString(), from: 'poster', ok: !!path } },
      } as never)
      .eq('id', row.id)
      .is('cover_image_path', null)
    if (path) covered++
  }
  return covered
}

/** Give up to `limit` listed events their source picture. Never throws; returns how many got one. */
export async function captureListedEventCovers(limit = 5): Promise<{ tried: number; covered: number }> {
  let tried = 0
  let covered = 0
  try {
    const admin = createAdminClient()
    const base = () =>
      admin
        .from('events')
        .select('id, details')
        .is('removed_at', null)
        .is('cover_image_path', null)
        .is('poster_path', null)
        .eq('status', 'published')
        .is('details->source_cover', null)
        .gte('starts_at', new Date(Date.now() - 86_400_000).toISOString())
        .order('starts_at', { ascending: true })
        .limit(limit)
    // An unclaimed listing with a source page, or any event staff gave a picture to use (details.source_image_url).
    const [listed, noted] = await Promise.all([
      base().not('claim_token', 'is', null).is('claimed_at', null).not('details->>source_url', 'is', null),
      base().not('details->>source_image_url', 'is', null),
    ])
    const seen = new Set<string>()
    const data = [...(listed.data ?? []), ...(noted.data ?? [])].filter((r) => !seen.has(r.id) && !!seen.add(r.id)).slice(0, limit)
    for (const row of (data ?? []) as Row[]) {
      tried++
      const details = row.details ?? {}
      const sourceUrl = typeof details.source_url === 'string' ? details.source_url : ''
      let path: string | null = null
      let from: string | null = null
      try {
        from = pickSourceImage(details, details.source_image_url || !sourceUrl ? null : await pageImage(sourceUrl))
        path = from ? await copyCover(row.id, from) : null
      } catch {
        path = null
      }
      const mark = { at: new Date().toISOString(), from, ok: !!path }
      // Every unclaimed date that shares this source link gets the picture (and the attempt mark) at once.
      const same: Row[] = sourceUrl
        ? (((await admin.from('events').select('id, details').eq('details->>source_url', sourceUrl).is('claimed_at', null).is('cover_image_path', null)).data ?? []) as Row[])
        : [row]
      for (const s of same) {
        await admin
          .from('events')
          .update({
            ...(path ? { cover_image_path: path, gallery_image_paths: [path] } : {}),
            details: { ...(s.details ?? {}), source_cover: mark },
          } as never)
          .eq('id', s.id)
          .is('cover_image_path', null)
      }
      if (path) covered++
    }
    covered += await copyPosterCovers(limit)
  } catch {
    /* best effort: a missing picture never breaks the cron */
  }
  return { tried, covered }
}
