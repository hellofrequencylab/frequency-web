// SEC-083: feed post photos live in the PRIVATE `posts` bucket. A post stores the app path
// `/api/post-photo/<owner-uid>/<file>` instead of a public Storage URL, and that route only
// hands out a short-lived signed URL to someone who can read a post carrying the photo
// (or to its uploader, before the post exists). Client-safe: no server imports.

export const POST_PHOTO_PREFIX = '/api/post-photo/'

const LEGACY_PUBLIC = /^https:\/\/(?:api\.frequencylocal\.com|azsqfeonabsbmemvddqd\.supabase\.co)\/storage\/v1\/object\/public\/posts\//

/** The app path a post stores for an object at `path` in the posts bucket. */
export function postPhotoUrl(path: string): string {
  return POST_PHOTO_PREFIX + path.split('/').map(encodeURIComponent).join('/')
}

/** True when a media URL is a feed post photo served through the gated route. */
export function isPostPhotoUrl(src: string): boolean {
  return src.startsWith(POST_PHOTO_PREFIX)
}

/**
 * The storage object path from route segments, or null when they could escape the bucket
 * folder layout (`<uid>/<file>`): empty parts, dot segments or backslashes.
 */
export function objectPathFromSegments(segments: readonly string[]): string | null {
  if (segments.length < 2) return null
  for (const s of segments) {
    if (!s || s === '.' || s === '..' || s.includes('\\')) return null
  }
  return segments.join('/')
}

/** Both spellings a post may carry for one object: the gated path and the pre-SEC-083 public URL. */
export function storedFormsFor(path: string): string[] {
  return [postPhotoUrl(path), `https://api.frequencylocal.com/storage/v1/object/public/posts/${path}`,
    `https://azsqfeonabsbmemvddqd.supabase.co/storage/v1/object/public/posts/${path}`]
}

export function isLegacyPublicPostPhoto(src: string): boolean {
  return LEGACY_PUBLIC.test(src)
}
