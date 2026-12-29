'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { checkSpaceEmailDraft, saveSpaceEmailDraft, sendSpaceTestEmail } from '@/lib/spaces/email-drafts'
import { setSpaceCampaignLook } from '@/lib/spaces/campaigns-actions'
import { checkSequenceStepDesign, saveSequenceStepDesign, sendSequenceStepDesignTest } from '@/lib/spaces/sequence-step-design-actions'
import { checkNurtureStepDesign, saveNurtureStepDesign, sendNurtureStepTest } from '@/lib/nurture/design-actions'
import type { CampaignLook } from '@/lib/spaces/campaign-look'
import { sanitizeBlockStyle, type BlockStyle } from '@/lib/entity-blocks/block-content'
import {
  SAVE_AFTER_MS,
  UNDO_DEPTH,
  blockName,
  editorChecks,
  editorDoc,
  newBlockId,
  type EditorBlock,
  type SaveState,
} from '@/lib/spaces/email-editor-core'

// THE EMAIL EDITOR'S STATE (EMAIL-192). Everything the desktop editor (D3/D4) and the phone editor (P3-P5) share:
// the blocks, the envelope, the look, save as you type (kept on this device while offline), undo and redo, the
// toasts with their Undo, the live checks and the test. The two screens only lay it out.

interface Snapshot {
  blocks: EditorBlock[]
  subject: string
  preheader: string
}

export interface Toast {
  text: string
  /** The toast's one button: Undo puts the last change back, again sends another test, ok just closes. */
  act: 'undo' | 'again' | 'ok'
}

export interface EditorInput {
  spaceId: string
  slug: string
  id: string
  subject: string
  preheader: string
  look: CampaignLook
  blocks: EditorBlock[]
  bench: EditorBlock[]
  readOnly: boolean
  /** EMAIL-202: the writer edits one sequence step (`id` is the step's). It saves, checks and tests through the step's
   *  own actions; a step has no list and no look of its own, so Review and send and Plain or Theme do not apply. */
  step?: boolean | 'nurture'
}

const keepKey = (id: string, step: boolean | 'nurture' = false) => `fq-email-editor:${step ? 'step:' : ''}${id}`

/** The three server calls the writer makes, for a campaign or for a sequence step. */
function actionsFor(step: boolean | 'nurture') {
  // EMAIL-203: a Frequency subscriber series email (nurture_steps), edited with the marketing gate.
  if (step === 'nurture') return { save: saveNurtureStepDesign, check: checkNurtureStepDesign, test: (spaceId: string, id: string) => sendNurtureStepTest(spaceId, id) }
  return step
    ? { save: saveSequenceStepDesign, check: checkSequenceStepDesign, test: (spaceId: string, id: string) => sendSequenceStepDesignTest(spaceId, id) }
    : { save: saveSpaceEmailDraft, check: checkSpaceEmailDraft, test: (spaceId: string, id: string) => sendSpaceTestEmail(spaceId, id) }
}

export function useEmailEditor(input: EditorInput) {
  const { spaceId, slug, id, readOnly } = input
  const step = input.step ?? false
  const act = useMemo(() => actionsFor(step), [step])
  const [now, setNow] = useState<Snapshot>({ blocks: input.blocks, subject: input.subject, preheader: input.preheader })
  const [past, setPast] = useState<Snapshot[]>([])
  const [future, setFuture] = useState<Snapshot[]>([])
  const [look, setLookState] = useState<CampaignLook>(input.look)
  const [selected, setSelected] = useState<string | null>(null)
  const [save, setSave] = useState<SaveState>('saved')
  const [toast, setToast] = useState<Toast | null>(null)
  const [server, setServer] = useState<{ fix: string[]; look: string[]; kb: number } | null>(null)
  const [testSent, setTestSent] = useState(false)
  const [testing, setTesting] = useState(false)

  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(now)
  const typingKey = useRef<{ key: string; at: number } | null>(null)
  const retry = useRef<() => void>(() => {})

  useEffect(() => {
    latest.current = now
  }, [now])

  const runChecks = useCallback(async () => {
    const res = await act.check(spaceId, id)
    if (res) setServer(res)
  }, [act, spaceId, id])

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (!dirty.current || readOnly) return true
    const snap = latest.current
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      try {
        localStorage.setItem(keepKey(id, step), JSON.stringify(snap))
      } catch {
        // A full store keeps the change in memory; it saves when the connection is back.
      }
      setSave('offline')
      return false
    }
    setSave('saving')
    dirty.current = false
    const res = await act.save(spaceId, id, { layout: editorDoc(snap.blocks, input.bench), subject: snap.subject, preheader: snap.preheader })
    if (res.error) {
      dirty.current = true
      setSave('failed')
      timer.current = setTimeout(() => retry.current(), 4000)
      return false
    }
    try {
      localStorage.removeItem(keepKey(id, step))
    } catch {
      // nothing kept
    }
    setSave(dirty.current ? 'saving' : 'saved')
    void runChecks()
    return true
  }, [act, step, spaceId, id, input.bench, readOnly, runChecks])

  useEffect(() => {
    retry.current = () => void flush()
  }, [flush])

  const schedule = useCallback(() => {
    dirty.current = true
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS)
  }, [flush])

  // A change kept on this device while offline comes back on the next visit, then saves.
  useEffect(() => {
    if (readOnly) return
    let kept: Snapshot | null = null
    try {
      const raw = localStorage.getItem(keepKey(id, step))
      kept = raw ? (JSON.parse(raw) as Snapshot) : null
    } catch {
      kept = null
    }
    const t = setTimeout(() => {
      if (kept && Array.isArray(kept.blocks)) {
        setNow(kept)
        latest.current = kept
        schedule()
      } else {
        void runChecks()
      }
    }, 0)
    const online = () => void flush()
    const offline = () => setSave('offline')
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    return () => {
      clearTimeout(t)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [id, step, readOnly, schedule, flush, runChecks])

  // Leaving the page saves what is pending.
  useEffect(() => () => void flush(), [flush])

  /** Change the email. `typing` folds a run of keystrokes in one block into one undo step. */
  const change = useCallback(
    (next: Partial<Snapshot>, opts: { typing?: string; toast?: Toast } = {}) => {
      if (readOnly) return
      const cur = latest.current
      const t = typingKey.current
      const fold = !!opts.typing && t?.key === opts.typing && Date.now() - t.at < 1500
      if (!fold) {
        setPast((p) => [...p.slice(-(UNDO_DEPTH - 1)), cur])
        setFuture([])
      }
      typingKey.current = opts.typing ? { key: opts.typing, at: Date.now() } : null
      const snap = { ...cur, ...next }
      latest.current = snap
      setNow(snap)
      if (opts.toast) setToast(opts.toast)
      schedule()
    },
    [readOnly, schedule],
  )

  const undo = useCallback(() => {
    if (!past.length) return
    const prev = past[past.length - 1]
    setPast(past.slice(0, -1))
    setFuture([latest.current, ...future])
    latest.current = prev
    setNow(prev)
    typingKey.current = null
    setToast(null)
    schedule()
  }, [past, future, schedule])

  const redo = useCallback(() => {
    if (!future.length) return
    const next = future[0]
    setFuture(future.slice(1))
    setPast([...past, latest.current])
    latest.current = next
    setNow(next)
    typingKey.current = null
    schedule()
  }, [past, future, schedule])

  const blocks = now.blocks
  const setBlock = useCallback(
    (nid: string, content: Record<string, unknown>, typing = false) =>
      change({ blocks: latest.current.blocks.map((b) => (b.nid === nid ? { ...b, content } : b)) }, typing ? { typing: nid } : {}),
    [change],
  )

  /** EMAIL-239: a block's look (font, size, colour, spacing, button and photo steps). An empty look is dropped. */
  const setStyle = useCallback(
    (nid: string, style: BlockStyle) =>
      change({
        blocks: latest.current.blocks.map((b) => {
          if (b.nid !== nid) return b
          const next = { ...b, style: sanitizeBlockStyle(style) }
          if (!next.style) delete next.style
          return next
        }),
      }),
    [change],
  )

  const add = useCallback(
    (type: string, after: string | null, content?: Record<string, unknown>, replace = false): string => {
      const list = latest.current.blocks
      const nid = newBlockId(list.map((b) => b.nid))
      const block: EditorBlock = content ? { nid, type, content } : { nid, type }
      const at = after ? list.findIndex((b) => b.nid === after) : list.length - 1
      const nextList = [...list]
      if (replace && at >= 0) nextList.splice(at, 1, block)
      else nextList.splice(at + 1, 0, block)
      change({ blocks: nextList })
      setSelected(nid)
      return nid
    },
    [change],
  )

  const move = useCallback(
    (nid: string, by: -1 | 1) => {
      const list = [...latest.current.blocks]
      const i = list.findIndex((b) => b.nid === nid)
      const j = i + by
      if (i < 0 || j < 0 || j >= list.length) return
      ;[list[i], list[j]] = [list[j], list[i]]
      change({ blocks: list })
    },
    [change],
  )

  const duplicate = useCallback(
    (nid: string) => {
      const list = latest.current.blocks
      const i = list.findIndex((b) => b.nid === nid)
      if (i < 0) return
      const copy: EditorBlock = { ...list[i], nid: newBlockId(list.map((b) => b.nid)), content: list[i].content ? structuredClone(list[i].content) : undefined }
      const nextList = [...list]
      nextList.splice(i + 1, 0, copy)
      change({ blocks: nextList }, { toast: { text: `${blockName(list[i].type)} duplicated`, act: 'undo' } })
      setSelected(copy.nid)
    },
    [change],
  )

  const remove = useCallback(
    (nid: string) => {
      const list = latest.current.blocks
      const gone = list.find((b) => b.nid === nid)
      if (!gone) return
      change({ blocks: list.filter((b) => b.nid !== nid) }, { toast: { text: `${blockName(gone.type)} deleted`, act: 'undo' } })
      setSelected(null)
    },
    [change],
  )

  const setLook = useCallback(
    async (next: CampaignLook) => {
      if (readOnly || step || next === look) return
      setLookState(next)
      const res = await setSpaceCampaignLook(spaceId, slug, id, next)
      if ('error' in res) setLookState(look)
      else void runChecks()
    },
    [readOnly, step, look, spaceId, slug, id, runChecks],
  )

  const sendTest = useCallback(async () => {
    setTesting(true)
    await flush()
    const res = await act.test(spaceId, id)
    setTesting(false)
    if ('error' in res) {
      setToast({ text: res.error, act: 'ok' })
      return
    }
    setTestSent(true)
    setToast({ text: `Test sent to ${res.data.to}. It can take a minute.`, act: 'again' })
  }, [act, flush, spaceId, id])

  const checks = useMemo(() => editorChecks({ subject: now.subject, preheader: now.preheader, blocks, server }), [now.subject, now.preheader, blocks, server])

  // Keyboard: Cmd or Ctrl+Z undoes, with Shift redoes (outside a text field, where the browser's own undo runs).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  return {
    ...now,
    blocks,
    look,
    selected,
    setSelected,
    save,
    toast,
    setToast,
    checks,
    testSent,
    testing,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    readOnly,
    step,
    noPreheader: step === 'nurture',
    change,
    undo,
    redo,
    setBlock,
    setStyle,
    add,
    move,
    duplicate,
    remove,
    setLook,
    sendTest,
    flush,
  }
}

export type EmailEditor = ReturnType<typeof useEmailEditor>
