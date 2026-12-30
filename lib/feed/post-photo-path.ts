// SEC-083: feed post photos live in the PRIVATE `posts` bucket. A post stores the app path
// `/api/post-photo/<owner-uid>/<file>` instead of a public Storage URL, and that route only
// hands out a short-lived signed URL to someone who can read a post carrying the photo
// (or to its uploader, before the post exists). Client-safe: no server imports.

const POST_PHOTO_PREFIX = '/api/post-photo/'


/** The app path a post stores for an object at `path` in the posts bucket. */
export function postPhotoUrl(path: string): string {
  return POST_PHOTO_PREFIX + path.split('/').map(encodeURIComponent).join('/')
}

/** True when a media URL is a feed post photo served through the gated route. */
export function isPostPhotoUrl(src: string): boolean {
  return src.startsWith(POST_PHOTO_PREFIX)
}

// One path part as the composer writes it: the uploader's auth id, then `<ms>-<name>` with every
// character outside [A-Za-z0-9._-] already replaced. An allow-list rather than a deny-list (dot
// segments, slashes, backslashes, percent or control characters can never pass), so a crafted path
// cannot leave the uploader's folder. Every object in the bucket matched it on 2026-12-30 (7 of 7).
const SAFE_PART = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/

/**
 * The posts-bucket object path the composer uploads to: `<uid>/<ms>-<name>`, with the name cleaned
 * to [A-Za-z0-9._-] and cut so the file part always passes SAFE_PART (200 characters). The
 * extension is kept when it is short, so a long camera or download name still serves.
 */
export function postPhotoObjectPath(userId: string, fileName: string, now: number = Date.now()): string {
  const clean = fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'photo'
  const prefix = `${now}-`
  const room = 200 - prefix.length
  let name = clean
  if (name.length > room) {
    const dot = name.lastIndexOf('.')
    const ext = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : ''
    name = name.slice(0, room - ext.length) + ext
  }
  return `${userId}/${prefix}${name}`
}

/**
 * The storage object path from route segments, or null when they could escape the bucket
 * folder layout (`<uid>/<file>`): anything but plain names (no dot segments, slashes,
 * backslashes or encoded characters).
 */
export function objectPathFromSegments(segments: readonly string[]): string | null {
  if (segments.length < 2 || segments.length > 8) return null
  for (const s of segments) {
    if (!SAFE_PART.test(s) || s === '.' || s === '..') return null
  }
  return segments.join('/')
}

/**
 * The signed URL when it points at our own Storage host, otherwise null. The route redirects to
 * it, so it must never be anything but the project's Storage endpoint, whatever Storage returns.
 */
export function storageRedirectTarget(signedUrl: string, storageBase: string): URL | null {
  try {
    const target = new URL(signedUrl, storageBase)
    const base = new URL(storageBase)
    if (target.protocol !== 'https:' && target.hostname !== 'localhost' && target.hostname !== '127.0.0.1') return null
    if (target.origin !== base.origin) return null
    if (!target.pathname.startsWith('/storage/v1/object/sign/posts/')) return null
    return target
  } catch {
    return null
  }
}

/** Both spellings a post may carry for one object: the gated path and the pre-SEC-083 public URL. */
export function storedFormsFor(path: string): string[] {
  return [postPhotoUrl(path), `https://api.frequencylocal.com/storage/v1/object/public/posts/${path}`,
    `https://azsqfeonabsbmemvddqd.supabase.co/storage/v1/object/public/posts/${path}`]
}
