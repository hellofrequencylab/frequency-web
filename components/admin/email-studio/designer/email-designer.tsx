'use client'

import { useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  Eye,
  GripVertical,
  Loader2,
  Monitor,
  Pencil,
  Plus,
  Smartphone,
  Undo2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { IconButton } from '@/components/ui/icon-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { DEFAULT_EMAIL_COLORS, type EmailColors } from '@/lib/email-studio/render'
import { emailFooterHtml, emailHeaderHtml, emailHeroHtml } from '@/lib/email-studio/shell'
import { deleteSection, loadSavedSections, saveSection, type SavedLibrary, type SavedSection } from '@/lib/email-studio/saved-sections'
import { addMenuItems, designerStatusLine, stepIndex, type AddMenuItem } from '@/lib/email-studio/designer-core'
import { VeraPanel, type VeraSuggest } from './vera-panel'
import { checksSummary, designerChecks, type CheckState } from '@/lib/spaces/email-writer-core'
import { isError, type ActionResult } from '@/lib/action-result'
import { usePointerSort } from '@/lib/ui/use-pointer-sort'
import { CanvasBlock } from '../canvas/canvas-block'
import { MergeTagPicker } from '../merge-tag-picker'
import { BlockSettings, browserStorage, EDITOR_UNSUBSCRIBE_PLACEHOLDER, label } from '../email-canvas-editor'
import type { EmailCanvasModel } from '../email-canvas-model'

// THE EMAIL DESIGNER, REDESIGNED (EMAIL-174, screens D3 Write, D4 Edit a block, D5 Review and send). Same store,
// same autosave, same blocks, same renderer and send path as the canvas editor it replaces; only the frame
// changes, behind EMAIL_DESIGNER_V3_ENABLED:
//   • one slim header: back, the email's name, "Draft. Saved just now", Undo, Preview, Review and send
//   • the email shown as a mail: From, To (the audience chip), Subject and Preview line written INSIDE it
//   • a block is picked by clicking it in the email; its move / remove controls sit beside it, never hover-only
//   • one Add menu at the end of the email (search, arrows, Enter, Esc), saved sections in the same list
//   • a side panel with Checks (live, plus Send me a test) and Design (the picked block's settings, the email's
//     type and replies)
// App chrome reads DAWN tokens; the mail itself mirrors the email palette (the canvas-block waiver). No em dashes.

type SaveNote = { message: string; onFile: Array<{ label: string; value: string }>; onRetry: () => void } | null

export interface DesignerEnvelope {
  subject: string
  preheader: string
  fromName: string
  /** The sender a Space sends as, when the name cannot be changed here. */
  fromFixed?: string
  audience: string
  status: string
  onSubject: (value: string) => void
  onPreheader: (value: string) => void
  onFromName: (value: string) => void
  replyMode?: 'broadcast' | 'conversation'
  onReplyMode?: (value: 'broadcast' | 'conversation') => void
  purpose?: 'marketing' | 'lifecycle'
  onPurpose?: (value: 'marketing' | 'lifecycle') => void
  saveNote?: SaveNote
}

/** The two reply modes, worded as the old toolbar words them (the stored values are the reply_mode column's). */
const REPLY_SEGMENTS = (['broadcast', 'conversation'] as const).map((value) => ({
  value,
  label: value === 'conversation' ? 'Conversation' : 'Announcement',
}))

const CHECK_ICON: Record<CheckState, string> = { pass: 'text-success', look: 'text-warning', fix: 'text-danger' }

export function EmailDesignerView({
  model,
  colors,
  library,
  campaignId,
  envelope,
  sendTest,
  lead,
  review,
  vera,
}: {
  model: EmailCanvasModel | null
  colors?: EmailColors
  library?: SavedLibrary
  campaignId: string
  envelope: DesignerEnvelope
  sendTest: (id: string, to?: string) => Promise<ActionResult<{ to: string }>>
  /** The page's lead in the header (the Email Studio's list toggle). Popups pass nothing. */
  lead?: ReactNode
  /** The door's own review and send controls, opened by the header's Review and send. */
  review?: ReactNode
  /** EMAIL-187 (D3): Vera's paragraph suggester. Given, the side panel grows a Vera tab. */
  vera?: VeraSuggest
}) {
  const C = colors ?? DEFAULT_EMAIL_COLORS
  const store = model
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tab, setTab] = useState<'checks' | 'design' | 'vera'>('checks')
  const [previewing, setPreviewing] = useState(false)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [reviewOpen, setReviewOpen] = useState(false)
  const reviewRef = useRef<HTMLElement>(null)
  const { dragId, overId, handleProps } = usePointerSort((source, target) => model?.reorderTo(source, target))

  const [saved, setSaved] = useState<SavedSection[]>(() => (library ? [] : loadSavedSections(browserStorage())))
  useEffect(() => {
    if (!library) return
    let live = true
    library.list().then((list) => {
      if (live && list) setSaved(list)
    }).catch(() => {})
    return () => {
      live = false
    }
  }, [library])

  const footerHtml = useMemo(() => emailFooterHtml({ brand: { colors: C }, unsubscribeUrl: EDITOR_UNSUBSCRIBE_PLACEHOLDER }), [C])
  const headerHtml = useMemo(() => emailHeaderHtml({ brand: { colors: C } }), [C])
  const heroHtml = useMemo(() => emailHeroHtml({ brand: { colors: C }, hero: 0 }), [C])

  const undo = store?.undo
  useEffect(() => {
    if (!undo) return
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return
      const el = e.target as HTMLElement | null
      if (el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.isContentEditable) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo])

  if (!store || !store.seeded) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-border">
        <Loader2 className="h-5 w-5 animate-spin text-subtle" aria-hidden />
      </div>
    )
  }

  const blocks = store.blocks
  const selected = blocks.find((b) => b.key === selectedId) ?? null
  const pick = (key: string) => {
    setSelectedId(key)
    setTab('design')
  }

  const addItem = (item: AddMenuItem) => {
    if (item.kind === 'block') {
      const key = store.add(item.id)
      if (key) pick(key)
      return
    }
    const section = saved.find((s) => s.id === item.id)
    if (!section) return
    const key = store.add(section.type)
    if (!key) return
    for (const [field, value] of Object.entries(section.content)) store.setField(key, field, value)
    pick(key)
  }

  const keepSection = (block: { type: string; content: Record<string, unknown> }, name: string) => {
    const input = { name, type: block.type, content: block.content }
    if (library) {
      library.save(input, label(block.type)).then((next) => {
        if (next) setSaved(next)
      }).catch(() => {})
      return
    }
    const next = saveSection(browserStorage(), input, label(block.type))
    if (next) setSaved(next)
  }
  const removeSaved = (id: string) => {
    if (library) {
      library.remove(id).then((next) => {
        if (next) setSaved(next)
      }).catch(() => {})
      return
    }
    setSaved(deleteSection(browserStorage(), id))
  }
  const remove = (key: string) => {
    store.remove(key)
    if (selectedId === key) setSelectedId(null)
  }

  // EMAIL-187: the words already in the email (so Vera's paragraph fits), and Use this. A picked text block
  // gets the paragraph after its words; otherwise a new text block carries it.
  const currentWords = blocks
    .map((b) => (typeof b.content.text === 'string' ? b.content.text : ''))
    .filter(Boolean)
    .join('\n')
  const putParagraph = (text: string): boolean => {
    if (selected?.type === 'text') {
      const before = typeof selected.content.text === 'string' ? selected.content.text.trim() : ''
      store.setField(selected.key, 'text', before ? `${before}\n\n${text}` : text)
      return true
    }
    const key = store.add('text')
    if (!key) return false
    store.setField(key, 'text', text)
    setSelectedId(key)
    return true
  }

  const openReview = () => {
    setReviewOpen(true)
    requestAnimationFrame(() => reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const checks = designerChecks({ subject: envelope.subject, preheader: envelope.preheader })
  const summary = checksSummary(checks)
  const width = device === 'mobile' ? 'max-w-[23.4375rem]' : 'max-w-[37.5rem]'
  const addable = store.addable
  const savedRows = saved.map((s) => ({ id: s.id, name: s.name, type: s.type, placeable: addable.some((b) => b.id === s.type) }))

  return (
    <div data-email-designer="" className="@container space-y-4">
      {/* HEADER (D3): back, name, save state, undo, preview, review and send. */}
      <header
        data-email-designer-bar=""
        className="z-20 flex flex-wrap items-center gap-2 rounded-card border border-border px-3 py-2 lift-1 md:sticky md:top-[var(--app-header-h)]"
        style={{ background: 'var(--color-surface)' }}
      >
        {lead ? <div className="flex shrink-0 items-center gap-2">{lead}</div> : null}
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="truncate text-body font-bold text-text">{envelope.subject.trim() || 'Untitled email'}</h2>
          <p className="flex items-center gap-1.5 text-meta text-muted" role="status" aria-live="polite">
            {store.saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5 text-success" aria-hidden />}
            {designerStatusLine(envelope.status, store.saving)}
          </p>
        </div>
        <IconButton label="Undo" onClick={store.undo} disabled={!store.canUndo}>
          <Undo2 className="h-4 w-4" aria-hidden />
        </IconButton>
        <Button type="button" variant="secondary" size="sm" aria-pressed={previewing} onClick={() => setPreviewing((v) => !v)}>
          {previewing ? <Pencil className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
          {previewing ? 'Back to editing' : 'Preview'}
        </Button>
        {review ? (
          <Button type="button" size="sm" onClick={openReview}>
            Review and send
          </Button>
        ) : null}
      </header>

      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_20rem]">
        {/* THE STAGE: the email as a mail, written in place. */}
        <div className="min-w-0 space-y-2">
          {previewing && (
            <div className="flex justify-end">
              <SegmentedControl
                label="Preview size"
                value={device}
                onChange={setDevice}
                segments={[
                  { value: 'desktop', label: <span className="inline-flex items-center gap-1"><Monitor className="h-3.5 w-3.5" aria-hidden />Desktop</span> },
                  { value: 'mobile', label: <span className="inline-flex items-center gap-1"><Smartphone className="h-3.5 w-3.5" aria-hidden />Phone</span> },
                ]}
              />
            </div>
          )}
          <div className="overflow-x-auto rounded-2xl p-4 sm:p-6" style={{ background: C.canvas }} aria-label="Email">
            <article
              className={`mx-auto w-full overflow-hidden rounded-3xl ${width}`}
              style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: '0 1px 2px rgba(60,40,20,.04),0 22px 50px -36px rgba(80,50,20,.34)' }} // token-ok: mirrors the email card shadow
            >
              <Envelope envelope={envelope} colors={C} readOnly={previewing} />
              {heroHtml ? <div dangerouslySetInnerHTML={{ __html: heroHtml }} /> : null}
              <div className={`p-6 sm:p-9 ${previewing ? 'pointer-events-none select-none' : ''}`}>
                {heroHtml ? null : <div className="mb-6" dangerouslySetInnerHTML={{ __html: headerHtml }} />}
                {blocks.length === 0 ? (
                  <p className="py-6 text-center text-body-sm" style={{ color: C.subtle }}>
                    This email is empty. Add the first block below.
                  </p>
                ) : (
                  <ol className="space-y-4" aria-label="Blocks in this email">
                    {blocks.map((block, i) => {
                      const active = !previewing && block.key === selectedId
                      return (
                        <li
                          key={block.key}
                          data-sort-id={block.key}
                          onMouseDown={() => !previewing && pick(block.key)}
                          className={`relative rounded-lg ${overId === block.key && dragId && dragId !== block.key ? 'bg-primary-bg/30' : ''} ${dragId === block.key ? 'opacity-60' : ''}`}
                        >
                          {active && (
                            <BlockTools
                              name={label(block.type)}
                              first={i === 0}
                              last={i === blocks.length - 1}
                              handle={handleProps(block.key)}
                              onUp={() => store.reorder(block.key, -1)}
                              onDown={() => store.reorder(block.key, 1)}
                              onRemove={() => remove(block.key)}
                            />
                          )}
                          <div className="p-1">
                            <CanvasBlock id={block.type} props={block.content} onField={(k, v) => store.setField(block.key, k, v)} />
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                )}
                {!previewing && <AddMenu build={(q) => addMenuItems(addable, savedRows, q)} onPick={addItem} />}
              </div>
            </article>
            <div className={`mx-auto mt-1 w-full px-6 sm:px-9 ${width}`}>
              <div
                className="pointer-events-none select-none"
                aria-label="Email footer and unsubscribe, added to every email"
                dangerouslySetInnerHTML={{ __html: footerHtml }}
              />
            </div>
          </div>
        </div>

        {/* THE SIDE PANEL: Checks, Design and (EMAIL-187) Vera. */}
        <aside aria-label="Email details" className="min-w-0 rounded-card border border-border bg-surface @5xl:sticky @5xl:top-[calc(var(--app-header-h)+5rem)]">
          <div className="border-b border-border p-2">
            <SegmentedControl
              label="Email details"
              value={tab}
              onChange={setTab}
              className="w-full"
              segments={[
                { value: 'checks', label: 'Checks', className: 'flex-1' },
                { value: 'design', label: 'Design', className: 'flex-1' },
                ...(vera ? [{ value: 'vera' as const, label: 'Vera', className: 'flex-1' }] : []),
              ]}
            />
          </div>
          <div className="space-y-4 p-4">
            {tab === 'vera' && vera ? (
              <VeraPanel suggest={vera} subject={envelope.subject} current={currentWords} onUse={putParagraph} />
            ) : tab === 'checks' ? (
              <>
                <p className="flex items-start gap-2 rounded-control bg-surface-elevated p-3 text-body-sm text-text" aria-live="polite">
                  {summary.state === 'pass' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                  ) : (
                    <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${CHECK_ICON[summary.state]}`} aria-hidden />
                  )}
                  {summary.line}
                </p>
                <ul className="space-y-2.5">
                  {checks.map((c) => (
                    <li key={c.key} className="flex items-start gap-2 text-body-sm text-text">
                      {c.state === 'pass' ? (
                        <Check className={`mt-0.5 h-4 w-4 shrink-0 ${CHECK_ICON[c.state]}`} aria-hidden />
                      ) : (
                        <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${CHECK_ICON[c.state]}`} aria-hidden />
                      )}
                      <span>{c.label}</span>
                    </li>
                  ))}
                </ul>
                <TestSend campaignId={campaignId} sendTest={sendTest} />
              </>
            ) : selected ? (
              <div className="space-y-3">
                <p className="text-body-sm font-bold text-text">{label(selected.type)}</p>
                <BlockSettings
                  block={selected}
                  onField={(k, v) => store.setField(selected.key, k, v)}
                  onSave={(name) => keepSection(selected, name)}
                  onRemove={() => remove(selected.key)}
                />
              </div>
            ) : (
              <EmailOptions envelope={envelope} saved={saved} onRemoveSaved={removeSaved} />
            )}
          </div>
        </aside>
      </div>

      {/* REVIEW AND SEND (D5): the door's own send controls, opened from the header. */}
      {review && reviewOpen ? (
        <section ref={reviewRef} aria-label="Review and send" className="space-y-3 rounded-card border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-card-title font-bold text-text">Review and send</h3>
            <IconButton label="Close review" onClick={() => setReviewOpen(false)}>
              <X className="h-4 w-4" aria-hidden />
            </IconButton>
          </div>
          <p className="text-body-sm text-muted">{summary.line}</p>
          {review}
        </section>
      ) : null}
    </div>
  )
}

/** From, To, Subject and Preview line, written inside the mail like a mail app (D3). */
function Envelope({ envelope, colors: C, readOnly }: { envelope: DesignerEnvelope; colors: EmailColors; readOnly: boolean }) {
  const row = 'grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3 px-6 py-2 sm:px-9'
  const cell = 'h-auto w-full min-w-0 rounded-md border-0 bg-transparent px-1 py-1 text-body-sm shadow-none'
  return (
    <div data-email-envelope="" className="py-2" style={{ borderBottom: `1px solid ${C.border}` }}>
      <div className={row}>
        <span className="text-meta font-semibold" style={{ color: C.subtle }}>From</span>
        {envelope.fromFixed || readOnly ? (
          <span className="truncate px-1 text-body-sm" style={{ color: C.text }}>{envelope.fromFixed ?? (envelope.fromName.trim() || 'Frequency')}</span>
        ) : (
          <Input
            className={cell}
            style={{ color: C.text }}
            value={envelope.fromName}
            placeholder="Frequency"
            aria-label="From name"
            onChange={(e) => envelope.onFromName(e.target.value)}
          />
        )}
      </div>
      <div className={row}>
        <span className="text-meta font-semibold" style={{ color: C.subtle }}>To</span>
        <span className="truncate">
          <span className="inline-flex items-center rounded-full px-2.5 py-1 text-meta font-semibold" style={{ background: C.canvas, color: C.text }}>
            {envelope.audience}
          </span>
        </span>
      </div>
      <div className={row}>
        <span className="text-meta font-semibold" style={{ color: C.subtle }}>Subject</span>
        {readOnly ? (
          <span className="truncate px-1 text-body-sm font-semibold" style={{ color: C.text }}>{envelope.subject}</span>
        ) : (
          <Input
            className={`${cell} font-semibold`}
            style={{ color: C.text }}
            value={envelope.subject}
            placeholder="What is this email about?"
            aria-label="Subject"
            onChange={(e) => envelope.onSubject(e.target.value)}
          />
        )}
      </div>
      <div className={row}>
        <span className="text-meta font-semibold" style={{ color: C.subtle }}>Preview line</span>
        {readOnly ? (
          <span className="truncate px-1 text-body-sm" style={{ color: C.subtle }}>{envelope.preheader}</span>
        ) : (
          <Input
            className={cell}
            style={{ color: C.subtle }}
            value={envelope.preheader}
            placeholder="The short line people see after the subject"
            aria-label="Preview line"
            onChange={(e) => envelope.onPreheader(e.target.value)}
          />
        )}
      </div>
      {envelope.saveNote && (
        <div role="status" className="px-6 pb-1 text-2xs sm:px-9">
          <p className="font-medium text-danger">Not saved. {envelope.saveNote.message}</p>
          <p className="text-muted">
            Still on file: {envelope.saveNote.onFile.map((f) => `${f.label} "${f.value}"`).join(', ')}.{' '}
            <button type="button" onClick={envelope.saveNote.onRetry} className="font-semibold text-text underline">
              Try again
            </button>
          </p>
        </div>
      )}
    </div>
  )
}

/** Move and remove controls beside the picked block (D4): a drag handle, up, down and remove. */
function BlockTools({
  name,
  first,
  last,
  handle,
  onUp,
  onDown,
  onRemove,
}: {
  name: string
  first: boolean
  last: boolean
  handle: ReturnType<ReturnType<typeof usePointerSort>['handleProps']>
  onUp: () => void
  onDown: () => void
  onRemove: () => void
}) {
  return (
    <div
      role="toolbar"
      aria-label={`${name} block`}
      className="absolute -top-11 right-0 z-10 flex items-center gap-0.5 rounded-control border border-border bg-surface p-0.5 lift-1"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <span className="px-2 text-2xs font-semibold text-muted">{name}</span>
      <IconButton label={`Drag ${name} to move it`} {...handle} className="cursor-grab active:cursor-grabbing">
        <GripVertical className="h-4 w-4" aria-hidden />
      </IconButton>
      <IconButton label={`Move ${name} up`} onClick={onUp} disabled={first}>
        <ArrowUp className="h-4 w-4" aria-hidden />
      </IconButton>
      <IconButton label={`Move ${name} down`} onClick={onDown} disabled={last}>
        <ArrowDown className="h-4 w-4" aria-hidden />
      </IconButton>
      <IconButton label={`Remove ${name}`} tone="danger" onClick={onRemove}>
        <X className="h-4 w-4" aria-hidden />
      </IconButton>
    </div>
  )
}

/** The add menu at the end of the email (D3's / menu): search, arrows to move, Enter to add, Esc to close. */
function AddMenu({ build, onPick }: { build: (q: string) => AddMenuItem[]; onPick: (item: AddMenuItem) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = build(query)
  const close = () => {
    setOpen(false)
    setQuery('')
    setActive(0)
  }
  const choose = (item: AddMenuItem | undefined) => {
    if (!item) return
    onPick(item)
    close()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => stepIndex(i, e.key === 'ArrowDown' ? 1 : -1, list.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(list[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-5 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-dashed border-border text-body-sm font-semibold text-muted transition-colors hover:border-primary hover:text-text"
      >
        <Plus className="h-4 w-4" aria-hidden /> Add a block
      </button>
    )
  }
  return (
    <div className="mt-5 overflow-hidden rounded-card border border-border bg-surface text-left lift-1">
      <Input
        autoFocus
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        placeholder="Search blocks"
        aria-label="Search blocks to add"
        aria-controls="email-add-menu"
        aria-activedescendant={list[active] ? `email-add-${list[active].kind}-${list[active].id}` : undefined}
        className="rounded-none border-0 border-b border-border"
      />
      <ul id="email-add-menu" role="listbox" aria-label="Add to this email" className="max-h-80 overflow-y-auto p-1">
        {list.length === 0 ? (
          <li className="px-3 py-4 text-body-sm text-muted">Nothing matches. Try another word.</li>
        ) : (
          list.map((item, i) => (
            <li
              key={`${item.kind}-${item.id}`}
              id={`email-add-${item.kind}-${item.id}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                choose(item)
              }}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-3 py-2 ${i === active ? 'bg-surface-elevated' : ''}`}
            >
              {item.kind === 'saved' ? <Bookmark className="h-4 w-4 shrink-0 text-subtle" aria-hidden /> : <Plus className="h-4 w-4 shrink-0 text-subtle" aria-hidden />}
              <span className="min-w-0">
                <span className="block text-body-sm font-semibold text-text">{item.label}</span>
                {item.note ? <span className="block truncate text-meta text-muted">{item.note}</span> : null}
              </span>
            </li>
          ))
        )}
      </ul>
      <p className="border-t border-border px-3 py-2 text-meta text-muted">Arrows to move, Enter to add, Esc to close</p>
    </div>
  )
}

/** The Design tab with no block picked: merge tags, the email's type, replies, and saved sections. */
function EmailOptions({
  envelope,
  saved,
  onRemoveSaved,
}: {
  envelope: DesignerEnvelope
  saved: SavedSection[]
  onRemoveSaved: (id: string) => void
}) {
  return (
    <div className="space-y-4">
      <p className="text-body-sm text-muted">Click a block in the email to change it. These settings are for the whole email.</p>
      <div className="space-y-1">
        <span className="block text-meta font-semibold text-text">Personal touches</span>
        <MergeTagPicker />
      </div>
      {envelope.onPurpose && (
        <div className="space-y-1">
          <span className="block text-meta font-semibold text-text">Email type</span>
          <SegmentedControl
            label="Email type"
            value={envelope.purpose === 'marketing' ? 'marketing' : 'lifecycle'}
            onChange={envelope.onPurpose}
            segments={[
              { value: 'lifecycle', label: 'Newsletter' },
              { value: 'marketing', label: 'Promotion' },
            ]}
          />
          <span className="block text-meta text-muted">
            {envelope.purpose === 'marketing'
              ? 'An invitation or an offer. Only goes to people who have said yes to promotions.'
              : 'News and updates for your members. They can still unsubscribe.'}
          </span>
        </div>
      )}
      {envelope.onReplyMode && (
        <div className="space-y-1">
          <span className="block text-meta font-semibold text-text">Replies</span>
          <SegmentedControl
            label="Replies"
            value={envelope.replyMode === 'conversation' ? 'conversation' : 'broadcast'}
            onChange={envelope.onReplyMode}
            segments={REPLY_SEGMENTS}
          />
          <span className="block text-meta text-muted">
            {envelope.replyMode === 'conversation'
              ? 'Each send opens a thread in your inbox, and replies come back to it.'
              : 'A no-reply send. Best for newsletters and announcements.'}
          </span>
        </div>
      )}
      {saved.length > 0 && (
        <div className="space-y-1.5">
          <span className="block text-meta font-semibold text-text">Saved for other emails</span>
          <ul className="space-y-1">
            {saved.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 text-body-sm text-text">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Bookmark className="h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden />
                  <span className="truncate">{s.name}</span>
                </span>
                <IconButton label={`Delete saved section ${s.name}`} tone="danger" onClick={() => onRemoveSaved(s.id)}>
                  <X className="h-3.5 w-3.5" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** "Send me a test" at the foot of Checks (D3): ONE copy to the operator, or to the address typed. */
function TestSend({ campaignId, sendTest }: { campaignId: string; sendTest: (id: string, to?: string) => Promise<ActionResult<{ to: string }>> }) {
  const [pending, startTransition] = useTransition()
  const [to, setTo] = useState('')
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const send = () => {
    setNote(null)
    startTransition(async () => {
      const res = await sendTest(campaignId, to.trim() || undefined)
      setNote(isError(res) ? { ok: false, text: res.error } : { ok: true, text: `Test sent to ${res.data.to}.` })
    })
  }
  return (
    <div className="space-y-2 rounded-control bg-surface-elevated p-3">
      <p className="text-body-sm text-text">See it in a real inbox before anyone else does.</p>
      <Input
        type="email"
        value={to}
        onChange={(e) => setTo(e.target.value)}
        placeholder="Your address (leave blank)"
        aria-label="Send the test to this address"
      />
      <Button type="button" variant="secondary" size="sm" onClick={send} loading={pending}>
        {to.trim() ? 'Send a test' : 'Send me a test'}
      </Button>
      {note && (
        <p role="status" className={`text-meta font-medium ${note.ok ? 'text-success' : 'text-danger'}`}>
          {note.text}
        </p>
      )}
    </div>
  )
}
