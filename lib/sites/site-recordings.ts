// A SPACE WEBSITE'S RECORDINGS (LIVE-4933). The Recording role block plays one Airwaves recording on a website, in
// whatever theme the site wears. A website is served on its own host (a subdomain or the owner's domain), where the
// app's /api routes do not answer and the page is cached for every visitor, so the site render resolves each picked
// recording on the server, as a stranger (no viewer), and hands the block the result on `metadata.space.recordings`:
//   ok      the player payload; its `src` is the media door, which asks the same rule again when the file is played.
//   locked  only the title and kind: a Members or paid recording never puts its file on the page.
// A recording that is gone, withdrawn or in a Show that is not live is left out, and the block draws nothing for it.
//
// PURE: no React, no database. The server half is lib/sites/site-recordings-load.ts.

import type { PlayerRecording } from '@/components/airwaves/player/types'

export type SiteRecording =
  | { status: 'ok'; recording: PlayerRecording }
  | { status: 'locked'; title: string; mediaKind: 'audio' | 'video'; reason?: 'access' }

/** The block type whose picked recordings a site page resolves. */
export const RECORDING_ROLE_TYPE = 'RoleRecording'

const ID = /^[0-9a-f-]{36}$/i

/** The recording ids the page's Recording blocks picked, in page order, each once (at most twelve). */
export function docRecordingIds(doc: unknown): string[] {
  const content = (doc as { content?: unknown } | null)?.content
  if (!Array.isArray(content)) return []
  const ids = new Set<string>()
  for (const b of content) {
    if (!b || typeof b !== 'object' || (b as { type?: unknown }).type !== RECORDING_ROLE_TYPE) continue
    const id = (b as { props?: { recordingId?: unknown } }).props?.recordingId
    if (typeof id === 'string' && ID.test(id.trim())) ids.add(id.trim().toLowerCase())
    if (ids.size >= 12) break
  }
  return [...ids]
}

/** What the site render attached for one recording: undefined when the render attached nothing (the editor canvas,
 *  a preview: the block then asks the gated route itself), null when the recording cannot be played here. */
export function readSiteRecording(space: unknown, id: string): SiteRecording | null | undefined {
  const map = (space as { recordings?: unknown } | undefined)?.recordings
  if (!map || typeof map !== 'object') return undefined
  const r = (map as Record<string, unknown>)[id.trim().toLowerCase()] as SiteRecording | undefined
  if (!r || typeof r !== 'object') return null
  if (r.status === 'ok' && r.recording && typeof r.recording.src === 'string' && typeof r.recording.title === 'string') return r
  if (r.status === 'locked' && typeof r.title === 'string') return r
  return null
}
