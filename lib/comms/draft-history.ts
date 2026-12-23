// Earlier versions of one reply or note, in the same place and for the same hour as the draft itself
// (lib/comms/use-relay-draft.ts): this tab only, never localStorage, a URL or the server.

const KEEP = 5
const HOUR = 3_600_000
const slot = (key: string) => `${key}:earlier`

export interface EarlierDraft { text: string; at: number }

export function earlierDrafts(key: string | undefined, now = Date.now()): EarlierDraft[] {
  if (!key) return []
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(slot(key)) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.filter((row): row is EarlierDraft =>
      typeof row?.text === 'string' && !!row.text.trim() && typeof row.at === 'number' && now - row.at < HOUR).slice(0, KEEP)
  } catch {
    return []
  }
}

/** Keep a version worth returning to. The same words are kept once, at their latest time. */
export function keepDraft(key: string | undefined, text: string, now = Date.now()): void {
  if (!key || !text.trim()) return
  try {
    const rest = earlierDrafts(key, now).filter((row) => row.text !== text)
    sessionStorage.setItem(slot(key), JSON.stringify([{ text, at: now }, ...rest].slice(0, KEEP)))
  } catch { /* Storage is optional. The editor stays usable. */ }
}

export function forgetDrafts(key: string | undefined): void {
  try { if (key) sessionStorage.removeItem(slot(key)) } catch { /* Storage is optional. */ }
}

/** Selecting everything and deleting or pasting over it is the edit people want back. */
export function replacesDraft(previous: string, next: string): boolean {
  return previous.trim().length >= 12 && next.length < previous.length / 2
}
