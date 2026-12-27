'use client'

import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/field'
import { CAMPAIGN_LOOKS } from '@/lib/spaces/campaign-look'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { audiencePreviewReady } from '@/lib/spaces/audience-eligibility'
import { UNDO_SECONDS, finalButtonLabel, leftOutLine } from '@/lib/spaces/email-writer-core'
import type { EmailWriter } from './use-email-writer'

// REVIEW AND SEND, THE SHARED HALF (EMAIL-163 phone sheet, EMAIL-164 desktop drawer; screens P6 / D5).
// Who gets it (counted, and who is left out and why), when (now, 8 AM tomorrow, or a picked time), how it
// looks in the inbox, what the checks found, and one button that says what it will do and to how many.
// Sending holds for 10 seconds with Undo. The caller draws the heading and the way back.

export function WriterReview({
  w,
  brandName,
  idPrefix,
  onClose,
  onChangeAudience,
}: {
  w: EmailWriter
  brandName: string
  idPrefix: string
  /** Runs once the send is held or the schedule is set, so the sheet or drawer can close. */
  onClose: () => void
  /** Shows a Change link beside Goes to. */
  onChangeAudience?: () => void
}) {
  const left = audiencePreviewReady(w.audience) ? leftOutLine(w.audience?.excluded) : null
  const when = w.whenAt && Number.isFinite(w.whenAt.getTime()) ? w.whenAt : null
  return (
    <>
      <section className="mt-4 space-y-1">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-body-sm font-semibold text-muted">Goes to</h3>
          {onChangeAudience && (
            <Button variant="ghost" size="sm" onClick={onChangeAudience} className="min-h-11">Change</Button>
          )}
        </div>
        <p className="text-body text-text">{w.audienceName}</p>
        <p className="text-body-sm text-muted">
          {w.count === null ? 'Counting' : `${w.count.toLocaleString()} ${w.count === 1 ? 'person gets' : 'people get'} it.`} People who unsubscribed, bounced or marked you as spam are always left out.
        </p>
        {left && <p className="text-body-sm text-muted">{left}</p>}
      </section>

      {w.lookOn && (
        <section className="mt-5 space-y-2">
          <h3 className="text-body-sm font-semibold text-muted">Look</h3>
          <SegmentedControl label="How it looks" value={w.look} onChange={w.setLook} size="md" segments={[...CAMPAIGN_LOOKS]} />
          <p className="text-body-sm text-muted">
            {w.look === 'plain'
              ? 'Plain reads like a personal note, with no brand frame. The footer and unsubscribe link stay.'
              : 'Theme wears your Space brand. Plain reads like a personal note.'}
          </p>
        </section>
      )}

      <section className="mt-5 space-y-2">
        <h3 className="text-body-sm font-semibold text-muted">When</h3>
        <SegmentedControl
          label="When it goes"
          value={w.whenChoice}
          onChange={w.setWhenChoice}
          size="md"
          segments={[
            { value: 'now', label: 'Now' },
            { value: 'tomorrow', label: 'Tomorrow, 8 AM' },
            { value: 'pick', label: 'Pick a time' },
          ]}
        />
        {w.whenChoice === 'pick' && (
          <div>
            <Label htmlFor={`${idPrefix}-when`}>Day and time</Label>
            <Input id={`${idPrefix}-when`} type="datetime-local" value={w.picked} onChange={(e) => w.setPicked(e.target.value)} className="mt-1 text-body" />
          </div>
        )}
      </section>

      <section className="mt-5 space-y-1">
        <h3 className="text-body-sm font-semibold text-muted">How it looks in the inbox</h3>
        <div className="rounded-card border border-border bg-canvas p-3">
          <p className="text-body-sm font-semibold text-text">{brandName}</p>
          <p className="truncate text-body-sm text-text">{w.subject.trim() || 'No subject yet'}</p>
          <p className="truncate text-body-sm text-muted">{w.preheader.trim() || w.body.trim().split('\n')[0] || 'No words yet'}</p>
        </div>
      </section>

      <p className={`mt-5 text-body-sm ${w.blocked ? 'text-danger' : 'text-muted'}`}>{w.summary.line}</p>
      {w.blocked && (
        <ul className="mt-1 list-disc pl-5 text-body-sm text-danger">
          {w.checks.filter((c) => c.state === 'fix').map((c) => <li key={c.key}>{c.label}</li>)}
        </ul>
      )}

      <div className="mt-auto space-y-2 pt-6">
        <Button size="lg" onClick={() => w.confirm(onClose)} disabled={w.blocked || w.disabled || w.pickMissing} className="min-h-14 w-full">
          {finalButtonLabel({ when, count: w.count })}
        </Button>
        <Button variant="secondary" onClick={w.test} disabled={!w.canTest} className="min-h-11 w-full">
          Send me a test
        </Button>
        <p className="text-center text-meta text-muted">
          {w.blocked ? 'Fix the checks above to turn this on.' : w.pickMissing ? 'Pick a day and time.' : `You get ${UNDO_SECONDS} seconds to undo.`}
        </p>
        {w.error && <p role="alert" className="text-body-sm text-danger">{w.error}</p>}
      </div>
    </>
  )
}
