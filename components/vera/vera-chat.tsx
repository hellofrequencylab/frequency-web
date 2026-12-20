'use client'

import { useState, useRef, useEffect, useTransition } from 'react'
import { Check, X, Send, Bug } from 'lucide-react'
import { VeraAnswer, VeraFeedback, VeraLengthHint, VERA_MESSAGE_LIMIT } from '@/components/vera/vera-answer'
import type { VeraTopic } from '@/lib/ai/vera/recovery'
import { confirmProposal } from '@/app/onboarding/vera-actions'
import { streamConciergeTurn } from '@/components/vera/vera-stream'
import { openSupport } from '@/components/support/support-launcher'
import { UpsellTease } from '@/components/upsell/upsell-tease'
import { Button } from '@/components/ui/button'
import type { TeaseGate } from '@/lib/pricing/upsell-tease'
import type { ProposedToolCall } from '@/lib/ai/vera/concierge'
import type { VeraMessage } from '@/lib/ai/vera/agent-claude'
import { Input } from '@/components/ui/field'
import { DockOrb, announceDockBusy } from '@/components/vera/dock-orb'

// The headless Vera conversation — the multi-turn chat with propose-and-confirm
// writes, extracted so the onboarding lightbox AND the persistent companion
// launcher share one implementation (AI-VERA §4.0). It renders the transcript +
// composer + suggestion chips only; the host (lightbox / launcher) provides the
// surrounding chrome. Every turn runs the live loop when the kernel is on and the
// deterministic concierge otherwise, both through `streamConciergeTurn` (ADR-1287): the
// reply streams into a draft bubble as it is generated, then lands in the transcript whole.

interface Msg {
  from: 'vera' | 'you'
  text: string
  feedbackTopic?: VeraTopic
  feedbackGuides?: string[]
  retry?: string
}

export interface VeraOpeningSeed {
  /** Vera's first line, shown immediately (no server round-trip). */
  message: string
  /** The stage to pass into the first turn (deterministic path only). */
  stage: string
  /** Quick-reply chips offered with the opening. */
  suggestions: string[]
}

// ── Bubbles ───────────────────────────────────────────────────────────────────
// The card radius on three corners and the control radius on the speaker's corner: the
// flattened corner is what points a bubble at whoever said it, and doing it with the two ROLE
// radii keeps it skinnable rather than pinned to a literal step. `.lift-1` ("rests on the page
// — rows, chips, inline panels") is the one elevation a bubble may take; a transcript full of
// floating cards is DAWN's "everything in an identical bordered box" failure mode in motion.
//
// Hoisted out of the JSX because the raw-button-bg ratchet reads a 500-character window forward
// from every `<button` in the file, and the composer's Send sits close enough to catch one.
const YOU_BUBBLE = 'fqd-bub is-mine lift-1 max-w-[80%] rounded-card rounded-br-control bg-primary px-3.5 py-2 text-body-sm text-on-primary'
const VERA_BUBBLE =
  'fqd-bub is-theirs lift-1 max-w-[85%] rounded-card rounded-bl-control border border-border bg-surface-elevated px-3.5 py-2 text-body-sm text-text'

/** Member-facing label for a proposed write Vera wants to make. */
function proposalLabel(p: ProposedToolCall): string {
  if (p.label) return p.label
  const a = p.args
  switch (p.tool) {
    case 'join_circle':
      return `Join ${String(a.circle ?? 'this circle')}?`
    case 'set_profile_field':
      return `Update your ${String(a.field ?? 'profile')} to “${String(a.value ?? '')}”?`
    default:
      return `Remember: “${String(a.fact ?? a.value ?? '')}”`
  }
}

export function VeraChat({ opening, veraTease }: { opening: VeraOpeningSeed; veraTease?: TeaseGate }) {
  const [messages, setMessages] = useState<Msg[]>([{ from: 'vera', text: opening.message }])
  // Count the member's own turns — a "depth moment" is when they have leaned on Vera a few times. The
  // tease only ever shows once billing is live AND they are below Crew (the gate); this just paces it.
  const [turns, setTurns] = useState(0)
  const [stage, setStage] = useState<string>(opening.stage)
  const [proposals, setProposals] = useState<ProposedToolCall[]>([])
  const [suggestions, setSuggestions] = useState<string[]>(opening.suggestions)
  const [input, setInput] = useState('')
  // Vera's reply while it is still arriving (ADR-1287). Shown as its own bubble under the
  // transcript and cleared the moment the whole reply is appended to `messages`.
  const [draft, setDraft] = useState('')
  const [pending, start] = useTransition()
  const composer = useRef<HTMLInputElement>(null)
  const turnId = useRef(0)
  const tooLong = input.trim().length > VERA_MESSAGE_LIMIT
  const scrollRef = useRef<HTMLDivElement>(null)

  // The dock's orb flickers while a reply is on its way (LIVE-1025).
  useEffect(() => {
    announceDockBusy(pending)
    return () => announceDockBusy(false)
  }, [pending])

  // Keep the transcript pinned to the latest message, and to the draft as it grows.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, proposals, draft])

  function turn(text: string) {
    turnId.current++
    const history: VeraMessage[] = messages.map((m) => ({ role: m.from === 'you' ? 'user' : 'assistant', text: m.text }))
    // Mark the chat as "unclosed" so the launcher pulses if they navigate away mid-
    // conversation (cleared when they reopen Vera).
    if (text) { try { localStorage.setItem('fq_vera_unread', '1') } catch {} }
    if (text) {
      setMessages((m) => [...m, { from: 'you', text }])
      setTurns((t) => t + 1)
    }
    setProposals([])
    setSuggestions([])
    setDraft('')
    start(async () => {
      let round = -1
      const r = await streamConciergeTurn(stage, text, history, {
        incomplete: 'recover',
        onDelta: (delta, at) => {
          // A new round is a fresh reply (a read tool ran); within a round, append.
          if (at !== round) {
            round = at
            setDraft(delta)
          } else {
            setDraft((d) => d + delta)
          }
        },
      })
      setDraft('')
      setMessages((m) => [...m, { from: 'vera', text: r.message, feedbackTopic: r.feedbackTopic, feedbackGuides: r.feedbackGuides, retry: r.recovery ? text : undefined }])
      if (!r.recovery) setStage(r.stage)
      setProposals(r.proposals.filter((p) => p.tool !== 'draft_intro'))
      setSuggestions(r.suggestions)
    })
  }

  function send() {
    const t = input.trim()
    if (!t || pending || tooLong) return
    setInput('')
    turn(t)
  }

  // The card leaves while the server works, and comes BACK if the server refused (no memory
  // consent, a full circle, an unknown handle), with the server's own reason as a Vera bubble so
  // the member knows nothing happened (SCAN-739). The bubble lands in the role="log" live region
  // below, so a screen reader hears the refusal too. A join_circle success redirects from the
  // action and resolves with nothing on the client, which is not a refusal.
  const confirming = useRef(new Set<ProposedToolCall>())
  async function allow(p: ProposedToolCall) {
    if (confirming.current.has(p)) return
    const offeredAt = turnId.current
    confirming.current.add(p)
    setProposals((ps) => ps.filter((x) => x !== p))
    let res: Awaited<ReturnType<typeof confirmProposal>> | undefined
    try {
      res = await confirmProposal(p.tool, JSON.stringify(p.args))
    } catch {
      res = { ok: false, error: 'That did not go through. Try again? Check the current value first.' }
    } finally {
      confirming.current.delete(p)
    }
    if (res && !res.ok) {
      const reason = res.error || 'That did not go through. Try again?'
      // A late refusal belongs to the earlier question. Keep the explanation
      // but never append an obsolete approval card to the current turn.
      if (turnId.current === offeredAt) setProposals((ps) => [...ps, p])
      setMessages((m) => [...m, { from: 'vera', text: reason }])
    } else if (res?.message) {
      const done = res.message
      setMessages((m) => [...m, { from: 'vera', text: done }])
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* The transcript is a LIVE REGION, or Vera answers into silence for anyone using a screen
          reader: the reply lands in a scroll container nobody's focus is in, so nothing is spoken.
          `role="log"` (not `status`/`alert`) is the right primitive because this is an append-only
          record where order matters and only the NEW entry is news.
          Politeness is `polite` because a reply still lands in the log WHOLE: the reply STREAMS
          (ADR-1287) into a separate draft bubble that is `aria-hidden`, and only when the turn
          completes is the entire reply appended in a single `setMessages`. So the live region never
          sees token-by-token mutation; the defence the old comment asked a streaming rewrite to
          confront is the draft bubble sitting outside the announced tree.
          `aria-relevant="additions"` announces only nodes that were ADDED (never a re-read of the
          whole thread, and never in-place text mutation, which is exactly what token streaming
          would produce), and `aria-atomic="false"` keeps the announcement to the new bubble instead
          of the entire transcript. The composer stays OUTSIDE this element on purpose — typing into
          a live region makes a screen reader narrate the member back to themselves. */}
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-atomic="false"
        aria-label="Conversation with Vera"
        className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4"
      >
        {messages.map((m, i) => (
          <div key={i} className={m.from === 'you' ? 'flex justify-end' : 'flex justify-start'}>
            <div className={m.from === 'you' ? YOU_BUBBLE : VERA_BUBBLE}>
              {m.from === 'vera' ? <VeraAnswer text={m.text} /> : m.text}
              {m.feedbackTopic && <VeraFeedback topic={m.feedbackTopic} guides={m.feedbackGuides} />}
              {m.retry && i === messages.length - 1 && (
                <button type="button" className="mt-2 block min-h-8 underline disabled:opacity-50" disabled={pending || input.length > 0} onClick={() => {
                  setInput(m.retry ?? '')
                  composer.current?.focus()
                }}>Edit and retry</button>
              )}
            </div>
          </div>
        ))}

        {/* The streaming draft: same bubble, hidden from assistive tech until it lands whole. */}
        {pending && draft && (
          <div className="flex justify-start" aria-hidden>
            <div className={VERA_BUBBLE}>{draft}</div>
          </div>
        )}
        {pending && !draft && (
          <p className="flex items-center gap-2 text-meta text-subtle">
            <DockOrb mode="vera" busy small />
            Vera is thinking…
          </p>
        )}

        {proposals.map((p, i) => (
          <div key={i} className="fqd-card lift-1 rounded-card border border-border bg-surface-elevated p-3">
            <p className="text-meta text-muted">{proposalLabel(p)}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => allow(p)} className="inline-flex items-center gap-1.5 rounded-control bg-success-bg px-3 py-1.5 text-meta font-semibold text-success transition-colors hover:opacity-80">
                <Check className="h-3.5 w-3.5" aria-hidden /> {p.tool === 'join_circle' ? 'Join' : p.tool === 'set_space_feature' || p.tool === 'set_space_role' || p.tool === 'set_space_setting' || p.tool === 'set_ticket' ? 'Change it' : p.tool === 'set_booking_hours' ? 'Set these hours' : 'Allow'}
              </button>
              <button type="button" onClick={() => setProposals((ps) => ps.filter((x) => x !== p))} className="inline-flex items-center gap-1.5 rounded-control bg-surface px-3 py-1.5 text-meta font-medium text-muted transition-colors hover:text-danger">
                <X className="h-3.5 w-3.5" aria-hidden /> Skip
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Phase E upsell tease (ADR-466): after the member has leaned on Vera a few times (a depth
          moment), tease the Crew unlock past the free daily cap. Shown only when billing is live AND
          below Crew (the gate). DORMANT until billing_live ON. */}
      {veraTease && turns >= 3 && (
        <div className="shrink-0 px-4">
          <UpsellTease
            target="vera-depth"
            live={veraTease.live}
            locked={veraTease.locked}
          notice={veraTease.notice}
            href="/upgrade"
            title="Keep talking to Vera without limits"
            body="The free tier caps how much you can ask Vera each day. Crew lifts the cap, so she is there whenever you need her."
            cta="See what Crew adds"
          />
        </div>
      )}

      {/* Composer + chips. Canvas under the composer, the way every DAWN dock separates its
          action row from the content above it — the hairline alone reads as one more divider
          inside a scrolling transcript. */}
      <div className="fqd-compose shrink-0 space-y-2.5 border-t border-border bg-canvas px-4 py-3">
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => turn(s)} disabled={pending} className="fqd-chip rounded-pill border border-border bg-surface px-3 py-1 text-meta text-text transition-colors hover:bg-surface-elevated disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <Input
            ref={composer}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) send() }}
            placeholder="Say something to Vera…"
            aria-label="Message Vera"
            className="rounded-pill px-4"
          />
          <Button type="button" size="sm" onClick={send} disabled={pending || tooLong || !input.trim()} aria-label="Send" className="shrink-0 rounded-pill px-3 py-2">
            <Send className="h-4 w-4" aria-hidden />
          </Button>
        </div>
        <VeraLengthHint length={input.trim().length} />
        {/* Always-available bug report — opens the capture dialog (page details +
            screenshot). Vera can also point members here in conversation. */}
        <button
          type="button"
          onClick={() => openSupport('bug')}
          className="inline-flex items-center gap-1.5 text-2xs font-medium text-muted transition-colors hover:text-text"
        >
          <Bug className="h-3.5 w-3.5" /> Report a bug or get help
        </button>
      </div>
    </div>
  )
}

/** The persistent companion's cool-register opening (AI-VERA §2). Generic — she
 *  meets a member anywhere, not mid-onboarding. */
export const COMPANION_OPENING: VeraOpeningSeed = {
  message:
    "Hey, I'm Vera. I keep this place running, and I'm on your side. What's on your mind? I can help you find your people, sort out how something works, or just point you somewhere good.",
  stage: 'chat',
  suggestions: ['Find me a Circle', 'How does this work?', "I'm new here"],
}
