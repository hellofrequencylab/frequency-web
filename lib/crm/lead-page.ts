import 'server-only'

import { defaultWebProvider } from '@/lib/ai/web'
import { leadPageUrl } from './first-touch-check'

// THEIR OWN PAGE, READ ONCE FOR VERA'S ONE TRUE LINE (LIVE-2980). A FlowWeb lead's notes say only who and where
// ("Found at: https://babacoffee.com/"), so the first note had nothing true to say and Vera made it up. Reading the
// page they put up themselves gives her something real, and the checks make her quote it. SSRF-guarded and
// pinned (lib/ai/web), small and short: a slow or dead page just means the draft is held for a person to write.

export async function readLeadPage(notes: string | null | undefined): Promise<{ url: string; title: string | null; text: string } | null> {
  const url = leadPageUrl(notes)
  if (!url) return null
  const res = await defaultWebProvider.fetchUrl(url, { timeoutMs: 6000, maxBytes: 400_000 })
  const text = (res.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 2500)
  if (!res.ok || text.length < 40) return null
  return { url, title: res.title?.trim() || null, text }
}
