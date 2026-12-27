'use client'

import type { CampaignLook } from '@/lib/spaces/campaign-look'
import Link from 'next/link'
import { useId, useState } from 'react'
import { ChevronDown, ChevronLeft, LayoutTemplate, ListChecks, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Dialog } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { StatusChip } from '@/components/admin/status'
import type { AudienceFilter } from '@/lib/spaces/audiences'
import { AudiencePicker } from '@/components/spaces/email/audience-picker'
import { TemplatePicker } from '@/components/spaces/email/template-picker'
import { EMAIL_TOPIC_OPTIONS } from '@/lib/spaces/email-topics'
import type { NotificationTopic } from '@/lib/notification-preferences'
import type { CheckState } from '@/lib/spaces/email-writer-core'
import { SAVE_WORDS, useEmailWriter } from './use-email-writer'
import { WriterReview } from './writer-review'

// THE PHONE EMAIL WRITER (EMAIL-163, plan 4.1 + 4.4, screens P3 / P3e-h / P4 / P6 / P6a-g, components C04 / C07).
// Below 768px, behind EMAIL_EDITOR_V2_ENABLED, a Space's email writer is the email itself: the envelope (To,
// Subject) at the top, the words below, a fixed bar at the bottom (Templates, Checks, Review). It saves as you
// type. Review says who gets it, when, what the checks found, and one button that says what it will do and to
// how many. Sending holds for 10 seconds with Undo before anything is handed off; a schedule can be undone the
// same way. What it knows and does lives in use-email-writer.ts (shared with the desktop writer, EMAIL-164),
// on the SAME actions as the old composer, so every server gate (consent, caps, kill switch, email check,
// footer, unsubscribe) is unchanged.

export const STATE_TONE: Record<CheckState, 'success' | 'warning' | 'danger'> = { pass: 'success', look: 'warning', fix: 'danger' }
export const STATE_WORD: Record<CheckState, string> = { pass: 'Passed', look: 'Worth a look', fix: 'Must fix' }

export interface PhoneWriterProps {
  spaceId: string
  slug: string
  brandName: string
  tags: string[]
  segments?: { id: string; name: string }[]
  memberSegments?: { key: string; label: string }[]
  templates?: { id: string; name: string; subject: string; body: string }[]
  canSend: boolean
  readOnly?: boolean
  initial?: { id?: string; subject: string; body: string; topic: NotificationTopic; filter: AudienceFilter; preheader?: string; look?: CampaignLook }
  /** The owner asked to reopen an email that can no longer be edited. */
  unavailable?: boolean
  /** EMAIL-168: offer Theme or Plain on Review (EMAIL_PLAIN_LOOK_ENABLED). */
  lookSwitch?: boolean
}

export function PhoneWriter({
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
  const [sheet, setSheet] = useState<'templates' | 'checks' | 'review' | null>(null)
  const { subject, body, disabled, checks, summary, error, note, undo, count, save } = w

  return (
    <div className="relative flex min-h-[calc(100dvh-8rem)] flex-col bg-canvas">
      {/* Header: back, the email's name and the save state. Stays at the top. */}
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-surface px-2 py-2">
        <Link href={`/spaces/${slug}/settings/email?view=emails`} aria-label="Back to Emails" className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-muted hover:text-text">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-semibold text-text">{subject.trim() || 'New email'}</p>
          <p className="text-meta text-muted" role="status">{SAVE_WORDS[save]}</p>
        </div>
      </header>

      <fieldset disabled={disabled} className="contents">
        <div className="flex-1 space-y-4 px-4 pb-32 pt-4">
          {/* The envelope is the top of the email, not a form above it (C04). */}
          <div className="rounded-card border border-border bg-surface">
            <button
              type="button"
              aria-expanded={toOpen}
              aria-controls={`${ids}-to`}
              onClick={() => setToOpen((v) => !v)}
              className="flex min-h-12 w-full items-center gap-3 border-b border-border px-4 text-left"
            >
              <span className="w-16 shrink-0 text-body-sm text-muted">To</span>
              <span className="min-w-0 flex-1 truncate text-body text-text">{w.audienceName}</span>
              <span className="text-body-sm text-muted">{count === null ? 'Counting' : count.toLocaleString()}</span>
              <ChevronDown className={`size-4 text-muted transition-transform motion-reduce:transition-none ${toOpen ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            <div id={`${ids}-to`} hidden={!toOpen} className="space-y-4 border-b border-border p-4">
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
            <div className="flex items-center gap-3 px-4 py-1">
              <Label htmlFor={`${ids}-subject`} className="w-16 shrink-0 text-body-sm font-normal text-muted">Subject</Label>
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
            <div className="flex items-center gap-3 border-t border-border px-4 py-1">
              <Label htmlFor={`${ids}-preview`} className="w-16 shrink-0 text-body-sm font-normal text-muted">Preview</Label>
              <Input
                id={`${ids}-preview`}
                value={w.preheader}
                maxLength={150}
                placeholder="Shown after the subject"
                onChange={(e) => w.setPreheader(e.target.value)}
                variant="seamless"
                className="min-h-11 flex-1 text-body"
              />
            </div>
          </div>

          {/* The email. */}
          <div className="rounded-card border border-border bg-surface p-4">
            <Label htmlFor={`${ids}-body`} className="sr-only">Your email</Label>
            <Textarea
              id={`${ids}-body`}
              value={body}
              rows={12}
              placeholder="Write your email. Leave a blank line between paragraphs."
              onChange={(e) => w.setBody(e.target.value)}
              variant="seamless"
              className="min-h-64 w-full resize-none text-body"
            />
            <p className="mt-4 border-t border-border pt-3 text-meta text-subtle">
              Every email ends with your footer, your mailing address and a one-click unsubscribe. We add them.
            </p>
          </div>

          {error && <p role="alert" className="rounded-card bg-danger-bg px-3 py-2 text-body-sm text-danger">{error}</p>}
          {note && !error && <p role="status" className="rounded-card bg-success-bg px-3 py-2 text-body-sm text-success">{note}</p>}
        </div>
      </fieldset>

      {/* The bar stays at the bottom while the email scrolls. Undo takes its place for 10 seconds. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
        {undo ? (
          <div className="flex min-h-12 items-center justify-between gap-3" role="status" aria-live="polite">
            <span className="text-body-sm text-text">
              {undo.kind === 'send' ? `${undo.label} in ${undo.left} seconds` : undo.label}
            </span>
            <Button variant="secondary" onClick={w.undoIt} className="min-h-11">Undo</Button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <Button variant="ghost" onClick={() => setSheet('templates')} disabled={readOnly} className="min-h-12 flex-col gap-0.5 text-meta">
              <LayoutTemplate className="size-5" aria-hidden /> Templates
            </Button>
            <Button variant="ghost" onClick={() => setSheet('checks')} className="min-h-12 flex-col gap-0.5 text-meta">
              <ListChecks className="size-5" aria-hidden /> Checks
            </Button>
            <Button onClick={() => setSheet('review')} disabled={readOnly} className="min-h-12 flex-col gap-0.5 text-meta">
              <Send className="size-5" aria-hidden /> Review
            </Button>
          </div>
        )}
      </div>

      <Dialog open={sheet === 'templates'} onClose={() => setSheet(null)} ariaLabelledBy={`${ids}-tpl`} className="max-w-lg" align="bottom">
        <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-card border border-border bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] lift-3">
          <h2 id={`${ids}-tpl`} className="text-card-title font-semibold text-text">Templates</h2>
          <div className="mt-4">
            <TemplatePicker
              spaceId={spaceId}
              slug={slug}
              templates={templates}
              currentSubject={subject}
              currentBody={body}
              onLoadTemplate={(s, b) => {
                w.loadTemplate(s, b)
                setSheet(null)
              }}
              disabled={disabled}
            />
          </div>
        </div>
      </Dialog>

      <Dialog open={sheet === 'checks'} onClose={() => setSheet(null)} ariaLabelledBy={`${ids}-checks`} className="max-w-lg" align="bottom">
        <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-card border border-border bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] lift-3">
          <h2 id={`${ids}-checks`} className="text-card-title font-semibold text-text">Checks</h2>
          <p className="mt-1 text-body-sm text-muted">{summary.line}</p>
          <ul className="mt-4 space-y-2">
            {checks.map((c) => (
              <li key={c.key} className="flex items-start justify-between gap-3">
                <span className="text-body-sm text-text">{c.label}</span>
                <StatusChip tone={STATE_TONE[c.state]}>{STATE_WORD[c.state]}</StatusChip>
              </li>
            ))}
          </ul>
          <Button variant="secondary" onClick={w.test} disabled={!w.canTest} className="mt-5 min-h-11 w-full">
            Send me a test
          </Button>
        </div>
      </Dialog>

      <Dialog open={sheet === 'review'} onClose={() => setSheet(null)} ariaLabelledBy={`${ids}-review`} className="max-w-lg" align="sheet">
        <div className="flex h-full w-full flex-col overflow-y-auto bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:h-auto sm:rounded-card sm:border sm:border-border">
          <div className="flex items-center gap-2">
            <IconButton label="Back to the email" onClick={() => setSheet(null)}>
              <ChevronLeft className="size-5" aria-hidden />
            </IconButton>
            <h2 id={`${ids}-review`} className="text-card-title font-semibold text-text">Review and send</h2>
          </div>

          <WriterReview w={w} brandName={brandName} idPrefix={ids} onClose={() => setSheet(null)} />
        </div>
      </Dialog>
    </div>
  )
}
