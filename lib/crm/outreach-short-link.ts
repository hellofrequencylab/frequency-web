import 'server-only'

// OUTREACH LINKS AS FREQUENCY SHORT LINKS (owner 2026-12-02: "Fix these links. I want the shortlink Frequency
// system"). A personal email never shows a long tracked address. Every link in a Deal email (and in a founder
// sequence) is a /q/<slug> short link from the one dynamic-code table, qr_codes, the same rows the Link Generator
// and FlowWeb write (destination_type 'url'). The tracking lives behind the short link: the row's target keeps the
// tags, so a booking or a new Space still says which email it came from, and /q logs the open.
//
// One link per (title): the same deal and link kind reuses its row, so a redraft does not mint a new code each time.
// Fail-safe: when the table cannot be read or written, the link falls back to the plain page with no tags, never to
// the long tracked address.

import { createAdminClient } from '@/lib/supabase/admin'
import { generateSlug } from '@/lib/qr/codes'
import { shortLinkUrl } from '@/lib/qr/links'

const UNIQUE_VIOLATION = '23505'
const TRIES = 5

/** The page without its query string: what an email shows when no short link can be made. */
function plain(url: string): string {
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname}`
  } catch {
    return url.split('?')[0] ?? url
  }
}

/** The /q short link for `target` (the full tracked address), filed under `title`. Reuses a live row with the same
 *  title and target; else makes one. Never throws. */
export async function outreachShortLink(target: string, opts: { title: string; sourceTag?: string | null; createdBy?: string | null }): Promise<string> {
  const title = opts.title.replace(/\s+/g, ' ').trim().slice(0, 120)
  try {
    const db = createAdminClient()
    const { data: found } = await db
      .from('qr_codes')
      .select('slug')
      .eq('title', title)
      .eq('destination_type', 'url')
      .eq('target_url', target)
      .eq('active', true)
      .limit(1)
      .maybeSingle()
    if (found?.slug) return shortLinkUrl(found.slug)
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const { data, error } = await db
        .from('qr_codes')
        .insert({
          slug: generateSlug(),
          title,
          destination_type: 'url',
          target_url: target,
          source_tag: opts.sourceTag ?? null,
          active: true,
          created_by: opts.createdBy ?? null,
        })
        .select('slug')
        .single()
      if (!error && data?.slug) return shortLinkUrl(data.slug)
      if (error?.code !== UNIQUE_VIOLATION) break
    }
  } catch {
    // fall through to the plain page
  }
  return plain(target)
}
