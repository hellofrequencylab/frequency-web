// Airwaves saved episodes: the PURE half of keeping one list across a member's devices. No IO and no
// server imports, so the browser and the server action share it and it is unit-tested directly.
//
// Three lists meet at every sync:
//   local  — what this browser holds now
//   base   — what this browser and the account agreed on at the last sync
//   server — what the account holds now
// A save made here since the last sync is in `local` and not in `base`. A removal made here is in
// `base` and not in `local`. Anything in both `local` and `base` that the account no longer holds
// was removed on another device, and it must NOT be sent back up.

/** The most saved episodes one account keeps (the database function enforces the same number). */
export const SAVED_LIMIT = 200

const SAVED_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

/** Narrow an untrusted value to a list of recording ids: strings shaped like ids, lower-cased, once
 *  each, at most `max`. Anything else is null (the request is refused, never trimmed to fit). PURE. */
export function cleanSavedIds(raw: unknown, max: number = SAVED_LIMIT * 2): string[] | null {
  if (!Array.isArray(raw) || raw.length > max) return null
  const out = new Set<string>()
  for (const id of raw) {
    if (typeof id !== 'string' || !SAVED_ID.test(id)) return null
    out.add(id.toLowerCase())
  }
  return [...out]
}

interface SavedSyncPlan {
  /** Saved on this device since the last sync: send to the account. */
  upload: string[]
  /** Removed on this device since the last sync: remove from the account. */
  remove: string[]
}

/** What this device must send to the account. PURE. */
export function planSavedSync(local: readonly string[], base: readonly string[], server: readonly string[]): SavedSyncPlan {
  const here = new Set(local)
  const agreed = new Set(base)
  const held = new Set(server)
  return {
    upload: local.filter((id) => !agreed.has(id) && !held.has(id)),
    remove: base.filter((id) => !here.has(id) && held.has(id)),
  }
}

/** This browser's list after a sync: the account's list in its order, then any save made here that
 *  the account has not taken yet (it is tried again next time, never dropped). An id this browser
 *  removed while the request was away stays removed here; the next sync removes it on the account. PURE. */
export function mergeSavedAfterSync(local: readonly string[], base: readonly string[], server: readonly string[]): string[] {
  const here = new Set(local)
  const agreed = new Set(base)
  const held = new Set(server)
  return [
    ...server.filter((id) => here.has(id) || !agreed.has(id)),
    ...local.filter((id) => !agreed.has(id) && !held.has(id)),
  ]
}
