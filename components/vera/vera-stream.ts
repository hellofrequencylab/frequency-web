// The client half of a streamed Vera turn (ADR-1287, PROG-E8). Both Vera surfaces (the shared
// chat body and the onboarding lightbox) call `streamConciergeTurn` instead of the server action
// directly: it opens the NDJSON door at /api/vera/turn, hands every prose delta to `onDelta`, and
// resolves with the same `ConciergeTurnResult` the action returns. When the door cannot be opened
// (a proxy that refuses to stream or an old build) it falls back to the action. A rate limit
// always stops the turn. The interactive clients recover explicitly once a stream has opened.
//
// Client-safe on purpose: TYPE imports only from the server modules, no globals beyond fetch, no
// SDK. Pure parsing lives in `createLineReader` + `parseTurnEvent` so it is unit-tested without a browser.

import { recoverChat } from '@/lib/ai/vera/recovery'
import { conciergeTurn, type ConciergeTurnResult } from '@/app/onboarding/vera-actions'
import type { VeraMessage } from '@/lib/ai/vera/agent-claude'
import type { VeraTurnEvent } from '@/app/api/vera/turn/route'

export interface StreamHandlers {
  /** Prose as it arrives. `round` moves when Vera starts a fresh reply after a tool ran; the
   *  consumer resets its draft on a round change and appends within one. */
  /** Interactive surfaces offer manual retry instead of accepting a partial answer. */
  incomplete?: 'recover'
  onDelta: (text: string, round: number) => void
}

/** Pure: split a chunked byte stream into complete NDJSON lines, buffering a partial tail. */
export function createLineReader(): { push: (chunk: string) => string[]; flush: () => string[] } {
  let buffer = ''
  return {
    push(chunk) {
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      return lines.filter((l) => l.trim().length > 0)
    },
    flush() {
      const rest = buffer.trim()
      buffer = ''
      return rest ? [rest] : []
    },
  }
}

/** Pure: the Space slug when the page is inside a Space (/spaces/<slug>/...), so Vera can explain that Space's
 *  settings to someone who helps run it (LIVE-2147). Undefined anywhere else, and for anything not slug-shaped. */
export function spaceSlugFromPath(pathname: string): string | undefined {
  const slug = /^\/spaces\/([a-z0-9][a-z0-9-]{0,79})(?:\/|$)/.exec(pathname)?.[1]
  return slug
}

/** Pure: one NDJSON line to an event, or null for a line we do not recognise (ignored, never fatal). */
export function parseTurnEvent(raw: string): VeraTurnEvent | null {
  try {
    const v = JSON.parse(raw) as { t?: unknown }
    if (!v || typeof v !== 'object') return null
    if (v.t === 'delta' || v.t === 'final' || v.t === 'error') return v as VeraTurnEvent
    return null
  } catch {
    return null
  }
}

/**
 * Run one turn, streaming. Resolves with the final result; never rejects. Falls back to the
 * blocking action when the stream cannot be opened at all. A stream that opened and then broke
 * resolves with whatever prose arrived (better than a second, double-billed turn), and with no
 * proposals or chips, so nothing half-heard is offered as an action.
 */
export async function streamConciergeTurn(
  stage: string,
  text: string,
  history: VeraMessage[],
  handlers: StreamHandlers,
): Promise<ConciergeTurnResult> {
  const context = { space: spaceSlugFromPath(typeof window === 'undefined' ? '' : window.location.pathname) }
  history = history.slice(-60).map(item => ({ ...item, text: item.text.slice(0, 8000) }))
  async function blocking() {
    try { return await conciergeTurn(stage, text, history, context.space) }
    catch { return recoverChat(text, 'error') }
  }
  let res: Response
  try {
    res = await fetch('/api/vera/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({ stage, text, history, ...context }),
    })
  } catch {
    return blocking()
  }
  // A 429 is the per-IP window saying no; falling back to the action here would turn the throttle
  // into a second door (SCAN-736), so that one gets the deterministic throttled reply instead.
  if (res.status === 429) {
    return { message: 'Give me a moment to catch up, then ask again.', recovery: 'rate', stage: 'chat', proposals: [], suggestions: [], done: false }
  }
  if (!res.ok || !res.body) return blocking()

  if (res.body.locked) return recoverChat(text, 'error')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  const lines = createLineReader()
  let draft = ''
  let round = -1
  let sawDelta = false

  const handle = (raw: string): ConciergeTurnResult | 'error' | null => {
    const ev = parseTurnEvent(raw)
    if (!ev) return null
    if (ev.t === 'delta') {
      if (typeof ev.text !== 'string' || !Number.isInteger(ev.round) || ev.round < 0) return recoverChat(text, 'error')
      if (ev.round !== round) {
        round = ev.round
        draft = ''
      }
      draft += ev.text
      sawDelta = true
      handlers.onDelta(ev.text, ev.round)
      return null
    }
    if (ev.t === 'final') {
      // A final marker alone is not a usable answer. Never offer a damaged
      // proposal, render an object as a chip or repeat an already handled turn.
      if (typeof ev.message !== 'string' || !ev.message.trim() || typeof ev.stage !== 'string' ||
          typeof ev.done !== 'boolean' || !Array.isArray(ev.suggestions) ||
          !ev.suggestions.every(s => typeof s === 'string') || !Array.isArray(ev.proposals) ||
          !ev.proposals.every(p => p && typeof p.tool === 'string' && p.tool.trim() &&
            p.args && typeof p.args === 'object' && !Array.isArray(p.args) &&
            (p.label === undefined || typeof p.label === 'string'))) return recoverChat(text, 'error')
      const { t: _t, ...result } = ev
      return result
    }
    return 'error'
  }

  try {
    let broken = false
    for (;;) {
      const { value, done } = await reader.read()
      const chunkLines = done ? lines.flush() : lines.push(decoder.decode(value, { stream: true }))
      for (const raw of chunkLines) {
        const out = handle(raw)
        if (out === 'error') {
          broken = true
          break
        }
        if (out) return out
      }
      if (done || broken) break
    }
  } catch {
    // Recover below when the connection closes mid-answer.
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }

  // The server can already have started work even when the first token never arrived.
  // Interactive clients retry only on request. Preserve the text-only transport fallback.
  if (handlers.incomplete === 'recover') return recoverChat(text, 'error')
  if (!sawDelta) return blocking()
  return { message: draft.trim(), stage: 'chat', proposals: [], suggestions: [], done: false }
}
