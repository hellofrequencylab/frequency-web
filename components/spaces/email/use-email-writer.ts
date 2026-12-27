'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { isError } from '@/lib/action-result'
import { notReachedNote } from '@/lib/spaces/send-limit-note'
import {
  cancelScheduledSpaceCampaign,
  createSpaceCampaign,
  scheduleSpaceCampaign,
  sendSpaceCampaign,
  sendSpaceCampaignTest,
  setSpaceCampaignLook,
  updateSpaceCampaign,
} from '@/lib/spaces/campaigns-actions'
import type { CampaignLook } from '@/lib/spaces/campaign-look'
import type { AudienceFilter } from '@/lib/spaces/audiences'
import type { AudienceEligibilitySummary } from '@/lib/spaces/audience-eligibility'
import { DEFAULT_EMAIL_TOPIC } from '@/lib/spaces/email-topics'
import type { NotificationTopic } from '@/lib/notification-preferences'
import { UNDO_SECONDS, checksSummary, tomorrowAtEight, whenLabel, writerChecks } from '@/lib/spaces/email-writer-core'

// ONE EMAIL WRITER, TWO SHAPES (EMAIL-163 phone, EMAIL-164 desktop). Everything the Space email writer
// knows and does lives here: the words, the audience and its count, save as you type, the live checks, the
// send time, the 10 second undo, the test. The phone writer and the desktop writer only lay it out. It runs on
// the SAME actions as the old composer (create / update / schedule / send / test / cancel), so every server
// gate (consent, caps, kill switch, email check, footer, unsubscribe) is unchanged.

export type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'failed'
export type WhenChoice = 'now' | 'tomorrow' | 'pick'

export const SAVE_WORDS: Record<SaveState, string> = {
  idle: 'Not saved yet',
  saving: 'Saving',
  saved: 'Saved',
  offline: 'Offline. Changes are kept',
  failed: 'Could not save. Trying again',
}

export interface EmailWriterInput {
  spaceId: string
  slug: string
  canSend: boolean
  readOnly?: boolean
  segments?: { id: string; name: string }[]
  memberSegments?: { key: string; label: string }[]
  initial?: { id?: string; subject: string; body: string; topic: NotificationTopic; filter: AudienceFilter; preheader?: string; look?: CampaignLook }
  unavailable?: boolean
  /** EMAIL-168: the Theme or Plain choice shows on Review (EMAIL_PLAIN_LOOK_ENABLED). */
  lookOn?: boolean
}

export function useEmailWriter({
  spaceId,
  slug,
  canSend,
  readOnly = false,
  segments = [],
  memberSegments = [],
  initial,
  unavailable = false,
  lookOn = false,
}: EmailWriterInput) {
  const router = useRouter()
  const [subject, setSubjectRaw] = useState(initial?.subject ?? '')
  const [body, setBodyRaw] = useState(initial?.body ?? '')
  const [preheader, setPreheaderRaw] = useState(initial?.preheader ?? '')
  const [look, setLookRaw] = useState<CampaignLook>(initial?.look ?? 'theme')
  const lookRef = useRef<CampaignLook>(initial?.look ?? 'theme')
  const [topic, setTopicRaw] = useState<NotificationTopic>(initial?.topic ?? DEFAULT_EMAIL_TOPIC)
  const [filter, setFilterRaw] = useState<AudienceFilter>(initial?.filter ?? { tag: null })
  const [count, setCount] = useState<number | null>(null)
  const [audience, setAudience] = useState<AudienceEligibilitySummary | null>(null)
  const [save, setSave] = useState<SaveState>(initial?.id ? 'saved' : 'idle')
  const [whenChoice, setWhenChoice] = useState<WhenChoice>('now')
  const [picked, setPicked] = useState('')
  const [note, setNote] = useState<string | null>(unavailable ? 'That email can no longer be edited. Start a new one here.' : null)
  const [error, setError] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ kind: 'send' | 'schedule'; left: number; label: string } | null>(null)
  const [pending, start] = useTransition()

  const memberAudience = Boolean(filter.memberSegment)
  const effectiveTopic: NotificationTopic = memberAudience ? 'marketing' : topic
  const checks = useMemo(() => writerChecks({ subject, body, count, canSend }), [subject, body, count, canSend])
  const summary = checksSummary(checks)
  const blocked = summary.state === 'fix'
  const disabled = readOnly || pending

  // Save as you type: one row per composition (SCAN-703), created on the first save that has a subject.
  const latest = useRef({ subject, body, preheader, topic: effectiveTopic, filter })
  useEffect(() => {
    latest.current = { subject, body, preheader, topic: effectiveTopic, filter }
  }, [subject, body, preheader, effectiveTopic, filter])
  const draftRef = useRef<string | null>(initial?.id ?? null)
  const saving = useRef<Promise<string | null> | null>(null)

  const persist = useCallback(async (): Promise<string | null> => {
    if (saving.current) await saving.current
    const run = (async () => {
      const v = latest.current
      if (!v.subject.trim()) return draftRef.current
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSave('offline')
        return null
      }
      setSave('saving')
      if (draftRef.current) {
        const upd = await updateSpaceCampaign(spaceId, slug, draftRef.current, v)
        if (isError(upd)) {
          setSave('failed')
          setError(upd.error)
          return null
        }
      } else {
        const made = await createSpaceCampaign(spaceId, slug, v)
        if (isError(made)) {
          setSave('failed')
          setError(made.error)
          return null
        }
        draftRef.current = made.data.id
        // A Plain look picked before the first save lands on the row as soon as it exists (EMAIL-168).
        if (lookRef.current === 'plain') {
          const set = await setSpaceCampaignLook(spaceId, slug, made.data.id, 'plain')
          if (isError(set)) setError(set.error)
        }
      }
      setSave('saved')
      setError(null)
      return draftRef.current
    })()
    saving.current = run
    try {
      return await run
    } finally {
      saving.current = null
    }
  }, [spaceId, slug])

  const edited = useRef(false)
  useEffect(() => {
    if (readOnly || !edited.current || undo) return
    const t = setTimeout(() => void persist(), 1200)
    return () => clearTimeout(t)
  }, [subject, body, preheader, effectiveTopic, filter, persist, readOnly, undo])
  useEffect(() => {
    const back = () => {
      if (edited.current) void persist()
    }
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [persist])

  // Every edit marks the draft as touched, so save-as-you-type starts.
  const setSubject = (v: string) => {
    edited.current = true
    setSubjectRaw(v)
  }
  const setBody = (v: string) => {
    edited.current = true
    setBodyRaw(v)
  }
  const setPreheader = (v: string) => {
    edited.current = true
    setPreheaderRaw(v)
  }
  const setTopic = (v: NotificationTopic) => {
    edited.current = true
    setTopicRaw(v)
  }
  const setFilter = (f: AudienceFilter) => {
    edited.current = true
    setFilterRaw(f)
  }
  // Theme or Plain (EMAIL-168). Saved on its own action: the draft is saved first if it has a subject.
  const setLook = (next: CampaignLook) => {
    setLookRaw(next)
    lookRef.current = next
    edited.current = true
    start(async () => {
      const id = draftRef.current ?? (await persist())
      if (!id) return
      const res = await setSpaceCampaignLook(spaceId, slug, id, next)
      if (isError(res)) setError(res.error)
    })
  }
  const loadTemplate = (s: string, b: string) => {
    edited.current = true
    setSubjectRaw(s)
    setBodyRaw(b)
  }

  // The send time picked on Review.
  const [tomorrow] = useState(() => tomorrowAtEight(Date.now()))
  const whenAt: Date | null =
    whenChoice === 'now' ? null : whenChoice === 'tomorrow' ? tomorrow : picked ? new Date(picked) : null
  const pickMissing = whenChoice === 'pick' && (!whenAt || !Number.isFinite(whenAt.getTime()))

  function reset() {
    edited.current = false
    draftRef.current = null
    setSubjectRaw('')
    setBodyRaw('')
    setPreheaderRaw('')
    setSave('idle')
    setWhenChoice('now')
    setPicked('')
  }

  // Send now: hold 10 seconds with Undo, then hand off (plan 4.4). Nothing leaves before the count ends.
  useEffect(() => {
    if (!undo) return
    if (undo.left <= 0) {
      if (undo.kind === 'schedule') {
        const t = setTimeout(() => {
          setUndo(null)
          reset()
          router.refresh()
        }, 0)
        return () => clearTimeout(t)
      }
      const t = setTimeout(() => {
        setUndo(null)
        start(async () => {
          const id = await persist()
          if (!id) return
          const res = await sendSpaceCampaign(spaceId, slug, id, latest.current.filter)
          if (isError(res)) {
            setError(res.error)
            return
          }
          const n = res.data.recipientCount
          setNote(`Sent to ${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}.${notReachedNote(res.data.notReached)}`)
          reset()
          router.refresh()
        })
      }, 0)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setUndo((u) => (u ? { ...u, left: u.left - 1 } : u)), 1000)
    return () => clearTimeout(t)
  }, [undo, persist, router, slug, spaceId])

  /** The last button on Review. `onDone` runs once Review can close (the send is held, or the schedule is set). */
  function confirm(onDone?: () => void) {
    if (blocked || disabled || pickMissing) return
    setError(null)
    setNote(null)
    if (!whenAt) {
      onDone?.()
      setUndo({ kind: 'send', left: UNDO_SECONDS, label: `Sending to ${(count ?? 0).toLocaleString()} people` })
      return
    }
    start(async () => {
      const id = await persist()
      if (!id) return
      const res = await scheduleSpaceCampaign(spaceId, slug, id, whenAt.toISOString(), latest.current.filter)
      if (isError(res)) {
        setError(res.error)
        return
      }
      onDone?.()
      setUndo({ kind: 'schedule', left: UNDO_SECONDS, label: `Set for ${whenLabel(whenAt)}` })
    })
  }

  function undoIt() {
    const u = undo
    setUndo(null)
    if (!u) return
    if (u.kind === 'send') {
      setNote('Not sent. It is still here.')
      return
    }
    start(async () => {
      const id = draftRef.current
      if (!id) return
      const res = await cancelScheduledSpaceCampaign(spaceId, slug, id)
      if (isError(res)) setError(res.error)
      else setNote('Not scheduled. It is a draft again.')
    })
  }

  function test() {
    setError(null)
    start(async () => {
      const res = await sendSpaceCampaignTest(spaceId, { subject, body, preheader, look })
      if (isError(res)) setError(res.error)
      else setNote(`Test sent to ${res.data.to}. Look in a minute.`)
    })
  }

  const audienceName = memberAudience
    ? memberSegments.find((m) => m.key === filter.memberSegment)?.label ?? 'Members'
    : filter.segmentId
      ? segments.find((s) => s.id === filter.segmentId)?.name ?? 'A saved group'
      : filter.tag
        ? `Tagged ${filter.tag}`
        : 'Everyone who said yes'

  return {
    subject,
    setSubject,
    body,
    setBody,
    preheader,
    setPreheader,
    look,
    setLook,
    lookOn,
    topic: effectiveTopic,
    setTopic,
    memberAudience,
    filter,
    setFilter,
    count,
    setCount,
    audience,
    setAudience,
    audienceName,
    save,
    checks,
    summary,
    blocked,
    disabled,
    pending,
    whenChoice,
    setWhenChoice,
    picked,
    setPicked,
    whenAt,
    pickMissing,
    note,
    error,
    undo,
    confirm,
    undoIt,
    test,
    loadTemplate,
    canTest: !disabled && Boolean(subject.trim()) && Boolean(body.trim()),
  }
}

export type EmailWriter = ReturnType<typeof useEmailWriter>
