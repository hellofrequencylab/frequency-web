'use client'

import { useRef, useState, useTransition, type ReactNode, type RefObject } from 'react'
import { Eye, EyeOff, Loader2, Send } from 'lucide-react'
import { MergeTagPicker } from './merge-tag-picker'
import { EmojiPicker } from '@/components/feed/emoji-picker'
import { sendTestEmail } from '@/app/(main)/admin/email-studio/actions'
import { isError, type ActionResult } from '@/lib/action-result'
import { Input } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { StatusChip } from '@/components/admin/status'
import { checksSummary, designerChecks, type CheckState } from '@/lib/spaces/email-writer-core'

// COMPOSE TOOLBAR. The header controls above the block arranger: the subject + preheader fields, a "Send test
// to me" button (delivers ONE copy to the operator's own address, never a list), the merge-tag picker, and
// the live-preview toggle. Subject / preheader changes bubble up to the editor pane, which persists them
// debounced through saveEmailCampaign. Voice canon: plain, no em dashes.

/** The subject field's ref plus an emoji inserter that splices at the caret. Shared by the toolbar and by any
 *  surface that renders the fields and the actions apart (the Email Studio page's sticky action bar). */
export function useSubjectEmoji(subject: string, onSubject: (value: string) => void) {
  const subjectRef = useRef<HTMLInputElement>(null)

  // Splice a picked emoji into the SUBJECT at the caret (or over the selection), then restore focus + caret
  // just past it. The subject is a controlled input, so we read the live selection off the ref, hand the new
  // string up through onSubject (which sets state + autosaves), and reposition the caret after the value
  // repaints. Offsets are UTF-16 code units, which is exactly what setSelectionRange expects, so a multi-unit
  // emoji lands the caret correctly. Falls back to appending when the ref is not mounted.
  function insertEmoji(emoji: string) {
    const el = subjectRef.current
    if (!el) {
      onSubject(subject + emoji)
      return
    }
    const start = el.selectionStart ?? subject.length
    const end = el.selectionEnd ?? start
    onSubject(subject.slice(0, start) + emoji + subject.slice(end))
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + emoji.length
      el.setSelectionRange(pos, pos)
    })
  }

  return { subjectRef, insertEmoji }
}

type SaveNote = { message: string; onFile: Array<{ label: string; value: string }>; onRetry: () => void } | null

/** The compose FIELDS: subject, preheader, From name, the save-failure note, and the email type / replies
 *  toggles. `stack` (the default) is one column; `grid` lays them out across the width of a wide editor. */
export function ComposeFields({
  subjectRef,
  subject,
  preheader,
  fromName,
  replyMode,
  purpose,
  onSubject,
  onPreheader,
  onFromName,
  onReplyMode,
  onPurpose,
  saveNote = null,
  layout = 'stack',
}: {
  subjectRef: RefObject<HTMLInputElement | null>
  subject: string
  preheader: string
  fromName: string
  replyMode?: 'broadcast' | 'conversation'
  purpose?: 'marketing' | 'lifecycle'
  onSubject: (value: string) => void
  onPreheader: (value: string) => void
  onFromName: (value: string) => void
  onReplyMode?: (value: 'broadcast' | 'conversation') => void
  onPurpose?: (value: 'marketing' | 'lifecycle') => void
  saveNote?: SaveNote
  layout?: 'stack' | 'grid'
}) {
  // EMAIL-173: the new writer's envelope on every designer door (Message popups, Marketing, CRM New email,
  // Email Studio, sequence steps). Subject and the Preview line sit at the top like a mail app; the sender name,
  // the email type and replies are tucked under More options with their current values on the closed line.
  const typeWord = purpose === 'marketing' ? 'Promotion' : 'Newsletter'
  const replyWord = replyMode === 'conversation' ? 'Conversation' : 'Announcement'
  const optionLine = [`From ${fromName.trim() || 'Frequency'}`, onPurpose ? typeWord : null, onReplyMode ? replyWord : null]
    .filter(Boolean)
    .join(' · ')
  return (
    <div data-email-envelope="" className="space-y-3">
      <div className={layout === 'grid' ? 'grid gap-3 sm:grid-cols-2' : 'space-y-2'}>
        <label className="block">
          <span className="mb-1 block text-meta font-semibold text-text">Subject</span>
          <Input
            ref={subjectRef}
            type="text"
            value={subject}
            placeholder="What is this email about?"
            onChange={(e) => onSubject(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-meta font-semibold text-text">Preview line</span>
          <Input
            type="text"
            value={preheader}
            placeholder="The short line people see after the subject"
            onChange={(e) => onPreheader(e.target.value)}
          />
        </label>
      </div>
      {saveNote && (
        <div role="status" className="space-y-0.5 text-2xs sm:col-span-full">
          <p className="font-medium text-danger">Not saved. {saveNote.message}</p>
          <p className="text-muted">
            Still on file: {saveNote.onFile.map((f) => `${f.label} "${f.value}"`).join(', ')}.{' '}
            <button type="button" onClick={saveNote.onRetry} className="font-semibold text-text underline">
              Try again
            </button>
          </p>
        </div>
      )}
      <DesignerChecks subject={subject} preheader={preheader} />
      <details className="group rounded-control border border-border bg-surface">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-body-sm">
          <span className="font-semibold text-text">More options</span>
          <span className="truncate text-meta text-muted">{optionLine}</span>
        </summary>
        <div className="space-y-3 border-t border-border p-3">
          <label className="block">
            <span className="mb-1 block text-meta font-semibold text-text">From name</span>
            <Input
              type="text"
              value={fromName}
              placeholder="Frequency"
              onChange={(e) => onFromName(e.target.value)}
            />
            <span className="mt-1 block text-meta text-muted">
              The name people see this email is from. Leave it blank to send as Frequency. The sending address stays the same.
            </span>
          </label>
      {onPurpose && (
        <div className="block">
          <span className="mb-1 block eyebrow text-muted">Email type</span>
          <div className="inline-flex items-center gap-1 rounded-control bg-surface-elevated p-0.5 text-meta">
            <button
              type="button"
              onClick={() => onPurpose('lifecycle')}
              aria-pressed={purpose !== 'marketing'}
              className={`rounded-control px-2.5 py-1 font-semibold transition-colors ${
                purpose !== 'marketing' ? 'bg-surface text-primary-strong lift-1' : 'text-muted'
              }`}
            >
              Newsletter
            </button>
            <button
              type="button"
              onClick={() => onPurpose('marketing')}
              aria-pressed={purpose === 'marketing'}
              className={`rounded-control px-2.5 py-1 font-semibold transition-colors ${
                purpose === 'marketing' ? 'bg-surface text-primary-strong lift-1' : 'text-muted'
              }`}
            >
              Promotion
            </button>
          </div>
          <span className="mt-1 block text-2xs text-muted">
            {purpose === 'marketing'
              ? 'An invitation or an offer. Only goes to people who have said yes to promotions.'
              : 'News and updates for your members. They can still unsubscribe.'}
          </span>
        </div>
      )}
      {onReplyMode && (
        <div className="block">
          <span className="mb-1 block text-2xs font-semibold uppercase tracking-wide text-muted">Replies</span>
          <div className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated p-0.5 text-meta">
            <button
              type="button"
              onClick={() => onReplyMode('broadcast')}
              aria-pressed={replyMode !== 'conversation'}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                replyMode !== 'conversation' ? 'bg-surface text-primary-strong lift-1' : 'text-muted'
              }`}
            >
              Announcement
            </button>
            <button
              type="button"
              onClick={() => onReplyMode('conversation')}
              aria-pressed={replyMode === 'conversation'}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                replyMode === 'conversation' ? 'bg-surface text-primary-strong lift-1' : 'text-muted'
              }`}
            >
              Conversation
            </button>
          </div>
          <span className="mt-1 block text-2xs text-muted">
            {replyMode === 'conversation'
              ? 'Reply-able: each send opens a tracked thread in your inbox, and replies come back to it.'
              : 'A no-reply mass send. Best for newsletters and announcements.'}
          </span>
        </div>
      )}
        </div>
      </details>
    </div>
  )
}

const CHECK_TONE: Record<CheckState, 'success' | 'warning' | 'danger'> = { pass: 'success', look: 'warning', fix: 'danger' }
const CHECK_WORD: Record<CheckState, string> = { pass: 'Passed', look: 'Worth a look', fix: 'Must fix' }

/** EMAIL-173: the writer's Checks, in the same words, for what a designer door owns. The closed line is the summary. */
function DesignerChecks({ subject, preheader }: { subject: string; preheader: string }) {
  const checks = designerChecks({ subject, preheader })
  const summary = checksSummary(checks)
  return (
    <details className="rounded-control border border-border bg-surface">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-body-sm">
        <span className="font-semibold text-text">Checks</span>
        <span className="truncate text-meta text-muted" aria-live="polite">{summary.line}</span>
      </summary>
      <ul className="space-y-2 border-t border-border p-3">
        {checks.map((c) => (
          <li key={c.key} className="flex items-start justify-between gap-3 text-body-sm">
            <span className="text-text">{c.label}</span>
            <StatusChip tone={CHECK_TONE[c.state]}>{CHECK_WORD[c.state]}</StatusChip>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** The compose ACTIONS: merge tags, the subject emoji, the test address and "Send test to me" (ONE copy to the
 *  operator or the typed address, never a list). `children` render after the test button (the preview toggle). */
export function ComposeActions({
  campaignId,
  onEmoji,
  sendTest = sendTestEmail,
  emphasis = false,
  children,
}: {
  campaignId: string
  onEmoji: (emoji: string) => void
  sendTest?: (campaignId: string, to?: string) => Promise<ActionResult<{ to: string }>>
  /** The Email Studio page's header bar: the test button reads as the bar's primary action. */
  emphasis?: boolean
  children?: ReactNode
}) {
  const [pending, startTransition] = useTransition()
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  // Where the test goes. Blank sends it to the operator, as it always did.
  const [testTo, setTestTo] = useState('')

  function onSendTest() {
    setNote(null)
    startTransition(async () => {
      const res = await sendTest(campaignId, testTo.trim() || undefined)
      if (isError(res)) setNote({ kind: 'error', text: res.error })
      else setNote({ kind: 'ok', text: `Test sent to ${res.data.to}.` })
    })
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <MergeTagPicker />
        {/* Drop an emoji into the subject line at the caret. */}
        <EmojiPicker onSelect={onEmoji} />
        <Input
          type="email"
          value={testTo}
          onChange={(e) => setTestTo(e.target.value)}
          placeholder="Test to (blank is you)"
          aria-label="Send the test to this address"
          className={emphasis ? 'h-9 w-full min-w-0 bg-surface-elevated/50 text-meta sm:w-56' : 'h-8 w-44 bg-surface-elevated/50 text-2xs'}
        />
        {emphasis ? (
          <Button type="button" size="sm" onClick={onSendTest} loading={pending} className="shrink-0">
            <Send className="h-3.5 w-3.5" aria-hidden />
            {testTo.trim() ? 'Send test' : 'Send test to me'}
          </Button>
        ) : (
          <button
            type="button"
            onClick={onSendTest}
            disabled={pending}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-2xs font-semibold text-muted transition-colors hover:border-primary hover:text-text disabled:opacity-50"
          >
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />}
            {testTo.trim() ? 'Send test' : 'Send test to me'}
          </button>
        )}
        {children}
      </div>

      {note && (
        <p
          role="status"
          className={`text-2xs font-medium ${note.kind === 'ok' ? 'text-success' : 'text-danger'}`}
        >
          {note.text}
        </p>
      )}
    </>
  )
}

export function ComposeToolbar({
  campaignId,
  subject,
  preheader,
  fromName,
  replyMode,
  purpose,
  onSubject,
  onPreheader,
  onFromName,
  onReplyMode,
  onPurpose,
  previewOpen,
  onTogglePreview,
  showPreviewToggle = true,
  sendTest = sendTestEmail,
  saveNote = null,
}: {
  campaignId: string
  subject: string
  preheader: string
  /** The friendly From display name recipients see. Blank sends as the default Frequency name. */
  fromName: string
  /** How replies are handled. When paired with onReplyMode, a Broadcast/Conversation toggle shows. */
  replyMode?: 'broadcast' | 'conversation'
  onSubject: (value: string) => void
  onPreheader: (value: string) => void
  onFromName: (value: string) => void
  /** Provide to show the reply-mode toggle (the campaign composer). Omit on surfaces with a fixed mode. */
  onReplyMode?: (value: 'broadcast' | 'conversation') => void
  /** What this email is. Paired with onPurpose, a Newsletter/Promotion toggle shows. A promotion always needs
   *  marketing permission, whoever it is addressed to. */
  purpose?: 'marketing' | 'lifecycle'
  onPurpose?: (value: 'marketing' | 'lifecycle') => void
  previewOpen: boolean
  onTogglePreview: () => void
  /** The trio layout shows the preview permanently on the right, so it hides this toggle. */
  showPreviewToggle?: boolean
  /** A field autosave that did not land (scan2 L5-11): the refusal, the value still ON FILE for each field
   *  that did not save, and a retry. Null (or omitted) when everything typed has landed. */
  saveNote?: SaveNote
  /** The test-send action ("Send test to me"). Defaults to the admin Email Studio's sendTestEmail; a per-Space
   *  editor injects its own space-scoped, brand-compiling test-send (sendSpaceTestEmail). */
  sendTest?: (campaignId: string, to?: string) => Promise<ActionResult<{ to: string }>>
}) {
  const { subjectRef, insertEmoji } = useSubjectEmoji(subject, onSubject)

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-3">
      <ComposeFields
        subjectRef={subjectRef}
        subject={subject}
        preheader={preheader}
        fromName={fromName}
        replyMode={replyMode}
        purpose={purpose}
        onSubject={onSubject}
        onPreheader={onPreheader}
        onFromName={onFromName}
        onReplyMode={onReplyMode}
        onPurpose={onPurpose}
        saveNote={saveNote}
      />
      <ComposeActions campaignId={campaignId} onEmoji={insertEmoji} sendTest={sendTest}>
        {showPreviewToggle && (
          <button
            type="button"
            aria-pressed={previewOpen}
            onClick={onTogglePreview}
            className="ml-auto flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-2xs font-semibold text-muted transition-colors hover:border-primary hover:text-text"
          >
            {previewOpen ? <EyeOff className="h-3.5 w-3.5" aria-hidden /> : <Eye className="h-3.5 w-3.5" aria-hidden />}
            {previewOpen ? 'Hide preview' : 'Show preview'}
          </button>
        )}
      </ComposeActions>
    </div>
  )
}
