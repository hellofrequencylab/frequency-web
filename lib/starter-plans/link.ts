// The link that reopens a starter plan (owner 2026-12-30). The answers ride in the #fragment, which no server, log or
// analytics tag receives, so a plan needs no table and the link works in any browser. PURE and client-safe.

import type { Answers } from './plans'

/** The page address that reopens a plan: the app page, with the answers in the fragment. */
export function planHref(path: string, answers: Answers, base: string): string {
  return `${base.replace(/\/$/, '')}${path}#plan=${encodeURIComponent(JSON.stringify(answers))}`
}

/** The answers a reopened page carries, or null. Never trusted: the caller passes them through cleanAnswers. */
export function answersFromHash(hash: string): unknown {
  const m = /(?:^#|&)plan=([^&]*)/.exec(hash)
  if (!m) return null
  try {
    return JSON.parse(decodeURIComponent(m[1]))
  } catch {
    return null
  }
}
