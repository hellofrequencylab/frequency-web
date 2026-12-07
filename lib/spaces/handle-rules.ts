// THE RULES FOR CHANGING A SPACE HANDLE (LIVE-3145). PURE and client-safe: the handle form shows these answers as
// the owner types, and the server action (lib/spaces/handle-actions.ts) applies the same rules before it writes.
// A handle is the Space's address: /spaces/<handle>, /spaces/<handle>/spotlight and <handle>.frequencylocal.com.
// Its shape is the one /create-a-space accepts (isHandleShape), and it may not be a word Frequency keeps for its
// own hosts or for its own pages under /spaces.

import { isHandleShape } from '@/lib/create-space/handle'
import { RESERVED_SITE_SUBDOMAINS } from '@/lib/sites/host'

/** Pages that live beside /spaces/<handle> (app/(main)/spaces, app/spaces), so a Space named one would never load. */
const SPACE_ROUTE_WORDS: ReadonlySet<string> = new Set(['new', 'directory', 'invite', 'operating', 'claim'])

/** Is `handle` a word no Space may use? */
export function isReservedSpaceHandle(handle: string): boolean {
  return RESERVED_SITE_SUBDOMAINS.has(handle) || SPACE_ROUTE_WORDS.has(handle)
}

/** What a typed handle becomes before it is checked: trimmed, lowercased, spaces and a leading @ dropped. */
export function cleanNewHandle(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '').replace(/\s+/g, '')
}

type HandleCheck = { ok: true; handle: string } | { ok: false; error: string }

/** Whether `raw` may become this Space's handle, before anyone asks if it is free. `current` is the handle it has now. */
export function checkNewHandle(raw: string, current: string): HandleCheck {
  const handle = cleanNewHandle(raw)
  if (!handle) return { ok: false, error: 'Type a new handle.' }
  if (handle === current) return { ok: false, error: 'That is already your handle.' }
  if (!isHandleShape(handle)) {
    return { ok: false, error: 'Use 2 to 40 lowercase letters and numbers. Hyphens can go between them.' }
  }
  if (isReservedSpaceHandle(handle)) return { ok: false, error: 'That handle is kept for Frequency. Try another.' }
  return { ok: true, handle }
}
