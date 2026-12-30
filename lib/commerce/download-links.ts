// PAID DOWNLOADS HANDED OVER AS LINKS THAT EXPIRE (SCAN-1495).
//
// A download product stores one address (metadata.delivery.url, lib/commerce/delivery.ts). When the
// file lives in our own Supabase Storage (an Airwaves recording picked from the Loom, an upload), that
// stored address is a permanent object URL: one buyer could pass it on and anyone could download the
// file without paying. So the stored value stays as it is (it is the seller's pointer to the file),
// and at hand-over time a Storage address is swapped for a signed link that expires.
//
//   - Signed every time it is handed over: at settle (the receipt email), on the confirmation, and on
//     each visit to /orders. An expired email link costs the buyer one visit to /orders.
//   - Never stored: a stored signed URL is a stored expiry (lib/library/asset-urls.ts).
//   - An outside address (Dropbox, Gumroad, a course page) is not ours to sign and is handed over as is.
//   - A failed sign hands over the stored address and logs it: a paying buyer always gets their file.
//   - A file in a PUBLIC bucket is copied into a private one first (SCAN-1658), at sold/<bucket>/<path>,
//     and signed there. A signed link names its object's path, so signing in the public bucket let a buyer
//     swap sign for public and keep a link that never expires. The private copy's path is served by no
//     public route. The copy is made once (a second hand-over finds it there) and the seller's stored
//     address is left alone. A file type with no private bucket to take it (a zip in site-media) is signed
//     where it is, and logged.
//
// Takes the caller's client (the settle path's service client) rather than importing one, so this
// module adds no RLS bypass of its own, and carries no server-only import so the receipt can read
// DOWNLOAD_LINK_DAYS.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { OrderDelivery } from './digital-delivery'

/** How long a handed-over download link works. Said on the receipt and on /orders. */
export const DOWNLOAD_LINK_DAYS = 7
export const DOWNLOAD_LINK_TTL_SECONDS = DOWNLOAD_LINK_DAYS * 24 * 60 * 60

/** The receipt and /orders line that says the link expires and where a fresh one lives. */
export const DOWNLOAD_LINK_EXPIRY_NOTE = `Your download link works for ${DOWNLOAD_LINK_DAYS} days. For a fresh one, sign in with this email and open Orders.`

const LOG = '[commerce download]'

// The Storage routes an object can be addressed by. A signed link's token is dropped on read, so an
// address that was pasted already signed is signed afresh.
const OBJECT_ROUTE = /^\/storage\/v1\/(?:object\/(?:public|sign|authenticated)|render\/image\/(?:public|sign|authenticated))\/([^/]+)\/(.+)$/

/**
 * The bucket and path of an address in THIS project's Storage, or null for anything else (another
 * host, another Supabase project, a malformed URL). PURE.
 */
export function storageObjectFromUrl(url: string, base: string): { bucket: string; path: string } | null {
  if (!url || !base) return null
  let u: URL
  let b: URL
  try {
    u = new URL(url)
    b = new URL(base)
  } catch {
    return null
  }
  if (u.origin !== b.origin) return null
  const m = OBJECT_ROUTE.exec(u.pathname)
  if (!m) return null
  let path: string
  try {
    path = decodeURIComponent(m[2])
  } catch {
    return null
  }
  if (!path || path.split('/').some((seg) => seg === '..')) return null
  return { bucket: decodeURIComponent(m[1]), path }
}

/** Our buckets that serve every object at /object/public/. A file sold from one of these is copied
 *  to a private bucket before it is signed (SCAN-1658). Mirrors storage.buckets.public in production;
 *  `posts` left it when SEC-083 made feed photos private (20270406090000), so it is signed in place (SCAN-1705). */
const PUBLIC_BUCKETS: ReadonlySet<string> = new Set(['avatars', 'event-media', 'library-media', 'page-media', 'site-media'])

/** The private bucket that takes a sold copy of each kind of file, by the limits each bucket allows:
 *  library-private takes images (20270345009550), recordings-media audio and video, library-files
 *  documents. All three have no read policy, so only a signed link opens an object. */
const PRIVATE_BUCKET_FOR = { image: 'library-private', av: 'recordings-media', doc: 'library-files' } as const

const EXT_KIND: Record<string, keyof typeof PRIVATE_BUCKET_FOR> = {
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', avif: 'image', heic: 'image', heif: 'image', svg: 'image',
  mp3: 'av', m4a: 'av', aac: 'av', ogg: 'av', oga: 'av', opus: 'av', wav: 'av', webm: 'av', flac: 'av', mp4: 'av', mov: 'av', m4v: 'av', ogv: 'av',
  pdf: 'doc', txt: 'doc', md: 'doc', csv: 'doc', doc: 'doc', docx: 'doc', woff: 'doc', woff2: 'doc', ttf: 'doc', otf: 'doc',
}

/**
 * Where a sold file is signed from: its own bucket when that is private, else the private bucket and
 * path its copy lives at, or null when no private bucket takes its type. PURE.
 */
export function soldObjectHome(obj: { bucket: string; path: string }): { bucket: string; path: string; copy: boolean } | null {
  if (!PUBLIC_BUCKETS.has(obj.bucket)) return { ...obj, copy: false }
  const ext = obj.path.split('.').pop()?.toLowerCase() ?? ''
  const kind = EXT_KIND[ext]
  if (!kind) return null
  return { bucket: PRIVATE_BUCKET_FOR[kind], path: `sold/${obj.bucket}/${obj.path}`, copy: true }
}

/** "Already there" from Storage's copy: the private copy was made on an earlier hand-over. */
function alreadyCopied(error: { message?: string; statusCode?: string | number } | null | undefined): boolean {
  if (!error) return false
  return String(error.statusCode ?? '') === '409' || /already exists|duplicate/i.test(error.message ?? '')
}

function projectBase(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
}

/**
 * The address a buyer is handed for one stored download URL: a signed link that expires when the file
 * is in our Storage, the stored URL itself otherwise or when signing fails.
 */
export async function signDownloadUrl(
  client: SupabaseClient,
  url: string,
  ttlSeconds: number = DOWNLOAD_LINK_TTL_SECONDS,
): Promise<string> {
  const obj = storageObjectFromUrl(url, projectBase())
  if (!obj) return url
  const home = soldObjectHome(obj)
  let target = obj
  if (!home) {
    console.error(`${LOG} no private bucket takes this file type; signing it in its public bucket`, { bucket: obj.bucket })
  } else if (home.copy) {
    try {
      const { error } = await client.storage.from(obj.bucket).copy(obj.path, home.path, { destinationBucket: home.bucket })
      if (!error || alreadyCopied(error)) target = home
      else console.error(`${LOG} could not copy a sold file to its private bucket; signing it where it is`, { bucket: obj.bucket, to: home.bucket, error: error.message })
    } catch (e) {
      console.error(`${LOG} could not copy a sold file to its private bucket; signing it where it is`, { bucket: obj.bucket, to: home.bucket, e })
    }
  }
  try {
    const { data, error } = await client.storage.from(target.bucket).createSignedUrl(target.path, ttlSeconds)
    if (data?.signedUrl) return data.signedUrl
    console.error(`${LOG} could not sign a download link; handing over the stored address`, { bucket: target.bucket, error: error?.message })
  } catch (e) {
    console.error(`${LOG} could not sign a download link; handing over the stored address`, { bucket: target.bucket, e })
  }
  return url
}

/** Every download in a hand-over, with its Storage address swapped for a fresh signed link. */
export async function signDownloadDeliveries(client: SupabaseClient, deliveries: OrderDelivery[]): Promise<OrderDelivery[]> {
  return Promise.all(
    deliveries.map(async (d) => (d.mode === 'download' && d.url ? { ...d, url: await signDownloadUrl(client, d.url) } : d)),
  )
}

/** True when a hand-over carries a download from our Storage (a link that expires), so the receipt
 *  says where a fresh one lives. An outside link never expires and gets no such line. */
export function hasExpiringDownload(deliveries: OrderDelivery[], base: string = projectBase()): boolean {
  return deliveries.some((d) => d.mode === 'download' && !!d.url && !!storageObjectFromUrl(d.url, base))
}
