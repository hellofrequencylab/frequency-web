import 'server-only'
import { resolveRecordingForViewer } from '@/lib/airwaves/playback'
import type { SiteRecording } from './site-recordings'

// The server half of lib/sites/site-recordings.ts (LIVE-4933): each recording a site page's Recording blocks picked,
// resolved through the same gate the Airwaves player uses (resolveRecordingForViewer, canViewRecording), as a
// stranger, because the page is cached for every visitor. FAIL-SAFE: a read that throws leaves that recording out.

export async function loadSiteRecordings(ids: string[]): Promise<Record<string, SiteRecording>> {
  const out: Record<string, SiteRecording> = {}
  await Promise.all(
    ids.map(async (id) => {
      try {
        const r = await resolveRecordingForViewer(id, null)
        if (r.status === 'ok') out[id] = { status: 'ok', recording: r.recording }
        else if (r.status === 'locked') out[id] = r.reason === 'access' ? { status: 'locked', title: r.title, mediaKind: r.mediaKind, reason: 'access' } : { status: 'locked', title: r.title, mediaKind: r.mediaKind }
      } catch {
        // Left out: the block draws nothing for it.
      }
    }),
  )
  return out
}
