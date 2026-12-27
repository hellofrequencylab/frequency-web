'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import { ChevronDown, ChevronLeft, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Dialog } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { StatusChip } from '@/components/admin/status'
import { AudiencePicker } from '@/components/spaces/email/audience-picker'
import { TemplatePicker } from '@/components/spaces/email/template-picker'
import { EMAIL_TOPIC_OPTIONS } from '@/lib/spaces/email-topics'
import type { NotificationTopic } from '@/lib/notification-preferences'
import { STATE_TONE, STATE_WORD, type PhoneWriterProps } from './phone-writer'
import { SAVE_WORDS, useEmailWriter } from './use-email-writer'
import { WriterReview } from './writer-review'

// THE DESKTOP EMAIL WRITER (EMAIL-164, plan 4.3, screens D3 / D5). From 768px up, behind the same
// EMAIL_EDITOR_V2_ENABLED switch as the phone writer, a Space's email writer is the email itself: From, To
// (with the live count), Subject and the Preview line (EMAIL-165) sit at the top of the email like a mail app, the words below, and the
// checks run beside it while the owner writes. Send me a test and Review and send sit in the top bar.
// Review opens as a drawer: who gets it and who is left out, when, how it looks, the checks, and one button
// that says what it will do and to how many, then 10 seconds to undo. Same hook as the phone writer
// (use-email-writer.ts), so both shapes save, check and send the same way, through the same server gates.

export function DesktopWriter({
  spaceId,
  slug,
  brandName,
  tags,
  segments = [],
  memberSegments = [],
  templates = [],
  canSend,
  readOnly = false,
  initial,
  unavailable = false,
  lookSwitch = false,
}: PhoneWriterProps) {
  const ids = useId()
  const w = useEmailWriter({ spaceId, slug, canSend, readOnly, segments, memberSegments, initial, unavailable, lookOn: lookSwitch })
  const [toOpen, setToOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const { subject, body, disabled, checks, summary, error, note, undo, count, save } = w

  return (
    <div className="flex flex-col gap-6">
      {/* The top bar: back, the email's name and save state, the test and the way to send. */}
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-border bg-canvas py-3">
        <Link href={`/spaces/${slug}/settings/email?view=emails`} aria-label="Back to Emails" className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-muted hover:text-text">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-lg font-semibold text-text">{subject.trim() || 'New email'}</p>
          <p className="text-meta text-muted" role="status">Draft · {SAVE_WORDS[save]}</p>
        </div>
        <Button variant="secondary" onClick={w.test} disabled={!w.canTest}>Send me a test</Button>
        <Button onClick={() => setReviewOpen(true)} disabled={readOnly}>Review and send</Button>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <fieldset disabled={disabled} className="min-w-0">
          <legend className="sr-only">Your email</legend>
          <div className="rounded-card border border-border bg-surface">
            {/* The envelope is the top of the email, not a form above it (D3). */}
            <div className="flex min-h-12 items-center gap-3 border-b border-border px-5">
              <span className="w-20 shrink-0 text-body-sm text-muted">From</span>
              <span className="min-w-0 flex-1 truncate text-body text-text">{brandName}</span>
            </div>
            <button
              type="button"
              aria-expanded={toOpen}
              aria-controls={`${ids}-to`}
              onClick={() => setToOpen((v) => !v)}
              className="flex min-h-12 w-full items-center gap-3 border-b border-border px-5 text-left hover:bg-canvas"
            >
              <span className="w-20 shrink-0 text-body-sm text-muted">To</span>
              <span className="min-w-0 flex-1 truncate text-body text-text">{w.audienceName}</span>
              <StatusChip tone="neutral">{count === null ? 'Counting' : `${count.toLocaleString()} ${count === 1 ? 'person' : 'people'}`}</StatusChip>
              <ChevronDown className={`size-4 text-muted transition-transform motion-reduce:transition-none ${toOpen ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            <div id={`${ids}-to`} hidden={!toOpen} className="grid gap-4 border-b border-border p-5 md:grid-cols-[minmax(0,1fr)_14rem]">
              <AudiencePicker
                spaceId={spaceId}
                slug={slug}
                tags={tags}
                segments={segments}
                memberSegments={memberSegments}
                filter={w.filter}
                onFilterChange={w.setFilter}
                onCountChange={w.setCount}
                onPreviewChange={w.setAudience}
                pickedTopic={w.topic}
                disabled={disabled}
              />
              <div>
                <Label htmlFor={`${ids}-topic`} className="font-semibold">Topic</Label>
                <Select
                  id={`${ids}-topic`}
                  value={w.topic}
                  disabled={w.memberAudience || disabled}
                  onChange={(e) => w.setTopic(e.target.value as NotificationTopic)}
                  wrapperClassName="mt-1"
                >
                  {EMAIL_TOPIC_OPTIONS.map((o) => (
                    <option key={o.key} value={o.key}>{o.label}</option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="flex items-center gap-3 border-b border-border px-5 py-1">
              <Label htmlFor={`${ids}-subject`} className="w-20 shrink-0 text-body-sm font-normal text-muted">Subject</Label>
              <Input
                id={`${ids}-subject`}
                value={subject}
                maxLength={200}
                placeholder="What is this about?"
                onChange={(e) => w.setSubject(e.target.value)}
                variant="seamless"
                className="min-h-11 flex-1 text-body"
              />
            </div>
            <div className="flex items-center gap-3 border-b border-border px-5 py-1">
              <Label htmlFor={`${ids}-preview`} className="w-20 shrink-0 text-body-sm font-normal text-muted">Preview line</Label>
              <Input
                id={`${ids}-preview`}
                value={w.preheader}
                maxLength={150}
                placeholder="The words an inbox shows after the subject"
                onChange={(e) => w.setPreheader(e.target.value)}
                variant="seamless"
                className="min-h-11 flex-1 text-body"
              />
            </div>

            {/* The email. */}
            <div className="p-5">
              <Label htmlFor={`${ids}-body`} className="sr-only">Your email</Label>
              <Textarea
                id={`${ids}-body`}
                value={body}
                rows={16}
                placeholder="Write your email. Leave a blank line between paragraphs."
                onChange={(e) => w.setBody(e.target.value)}
                variant="seamless"
                className="min-h-80 w-full resize-y text-body"
              />
              <p className="mt-4 border-t border-border pt-3 text-meta text-subtle">
                Every email ends with your footer, your mailing address and a one-click unsubscribe. We add them.
              </p>
            </div>
          </div>

          {error && <p role="alert" className="mt-4 rounded-card bg-danger-bg px-3 py-2 text-body-sm text-danger">{error}</p>}
          {note && !error && <p role="status" className="mt-4 rounded-card bg-success-bg px-3 py-2 text-body-sm text-success">{note}</p>}
        </fieldset>

        {/* Live checks beside the email, so nothing surprises the owner at send (D3, panel 4). */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start" aria-labelledby={`${ids}-checks`}>
          <div className="rounded-card border border-border bg-surface p-5">
            <h2 id={`${ids}-checks`} className="text-card-title font-semibold text-text">Checks</h2>
            <p className="mt-1 text-body-sm text-muted" aria-live="polite">{summary.line}</p>
            <ul className="mt-4 space-y-2">
              {checks.map((c) => (
                <li key={c.key} className="flex items-start justify-between gap-3">
                  <span className="text-body-sm text-text">{c.label}</span>
                  <StatusChip tone={STATE_TONE[c.state]}>{STATE_WORD[c.state]}</StatusChip>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-card border border-border bg-surface p-5">
            <button
              type="button"
              aria-expanded={templatesOpen}
              aria-controls={`${ids}-tpl`}
              onClick={() => setTemplatesOpen((v) => !v)}
              className="flex min-h-11 w-full items-center justify-between text-left text-card-title font-semibold text-text"
            >
              Templates
              <ChevronDown className={`size-4 text-muted transition-transform motion-reduce:transition-none ${templatesOpen ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            <div id={`${ids}-tpl`} hidden={!templatesOpen} className="mt-3">
              <TemplatePicker
                spaceId={spaceId}
                slug={slug}
                templates={templates}
                currentSubject={subject}
                currentBody={body}
                onLoadTemplate={w.loadTemplate}
                disabled={disabled}
              />
            </div>
          </div>
        </aside>
      </div>

      {/* Undo holds the send for 10 seconds; nothing leaves before it ends (plan 4.4). */}
      {undo && (
        <div className="fixed bottom-6 right-6 z-30 flex items-center gap-4 rounded-card border border-border bg-surface px-4 py-3 shadow-pop" role="status" aria-live="polite">
          <span className="text-body-sm text-text">{undo.kind === 'send' ? `${undo.label} in ${undo.left} seconds` : undo.label}</span>
          <Button variant="secondary" onClick={w.undoIt}>Undo</Button>
        </div>
      )}

      <Dialog open={reviewOpen} onClose={() => setReviewOpen(false)} align="drawer" ariaLabelledBy={`${ids}-review`} className="flex max-w-md flex-col overflow-y-auto bg-surface shadow-pop">
        <div className="flex min-h-full flex-col p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 id={`${ids}-review`} className="text-card-title font-semibold text-text">Review and send</h2>
            <IconButton label="Close review" onClick={() => setReviewOpen(false)}>
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
          <WriterReview
            w={w}
            brandName={brandName}
            idPrefix={ids}
            onClose={() => setReviewOpen(false)}
            onChangeAudience={() => {
              setReviewOpen(false)
              setToOpen(true)
            }}
          />
        </div>
      </Dialog>
    </div>
  )
}
