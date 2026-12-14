'use client'

import { useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { buttonClasses } from '@/components/ui/button'
import { DEFAULT_TARGETS, MAX_NOTE, type GoalsPatch, type GoalsSettings, type ManualStatus } from '@/lib/ops/goals-core'
import { saveGoals } from './actions'

// The edit half of /admin/goals (LIVE-3741): the year-one start date, the two goals set by hand, the
// fiscal sponsor line of the grant goal (its amount comes from /admin/grants, LIVE-3745), and the targets. Each card saves on its own button and says what happened. Nothing here
// imports the loader (it is server-only); the stored settings arrive as a prop and the save is a server
// action that checks the gate and the input again.

const STATUS_OPTIONS: { value: ManualStatus; label: string }[] = [
  { value: 'not_started', label: 'Not started' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
]

/** Dollars as typed ("25,000" or "$25000.50") to cents, or null when it is not an amount. */
function toCents(raw: string): number | null {
  const clean = raw.replace(/[$,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  return Math.round(Number(clean) * 100)
}
const fromCents = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2))

function toCount(raw: string): number | null {
  const clean = raw.replace(/[,\s]/g, '')
  return /^\d+$/.test(clean) ? Number(clean) : null
}

function Card({ title, hint, children, onSave }: { title: string; hint: string; children: ReactNode; onSave: () => GoalsPatch | string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  function save() {
    setMessage(null)
    const patch = onSave()
    if (typeof patch === 'string') {
      setMessage({ ok: false, text: patch })
      return
    }
    start(async () => {
      const result = await saveGoals(patch)
      setMessage(result.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: result.error })
      if (result.ok) router.refresh()
    })
  }

  return (
    <div className="rounded-card border border-border bg-surface p-4 sm:p-5">
      <h3 className="text-body font-semibold text-text">{title}</h3>
      <p className="mt-0.5 text-meta text-muted">{hint}</p>
      <div className="mt-4 space-y-4">{children}</div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={pending} className={buttonClasses('primary', 'sm')}>
          {pending ? 'Saving' : 'Save'}
        </button>
        <p role="status" className={message && !message.ok ? 'text-body-sm text-danger' : 'text-body-sm text-muted'}>
          {message?.text ?? ''}
        </p>
      </div>
    </div>
  )
}

/** `grantFromPipeline`: the grant goal reads /admin/grants (LIVE-3745), so the amount is not typed here.
 *  The stored by-hand amount is sent back unchanged, and only the fiscal sponsor line and the note are edited. */
export function GoalsEditor({ settings, grantFromPipeline }: { settings: GoalsSettings; grantFromPipeline: boolean }) {
  const [start, setStart] = useState(settings.yearOneStarts ?? '')

  const [won, setWon] = useState(fromCents(settings.grant.wonCents))
  const [sponsor, setSponsor] = useState(settings.grant.fiscalSponsorLive)
  const [grantNote, setGrantNote] = useState(settings.grant.note)

  const [council, setCouncil] = useState(settings.council)
  const [rhythm, setRhythm] = useState(settings.rhythm)

  const [targets, setTargets] = useState({
    founding_members: String(settings.targets.founding_members ?? DEFAULT_TARGETS.founding_members),
    weekly_hosts: String(settings.targets.weekly_hosts ?? DEFAULT_TARGETS.weekly_hosts),
    mrr: fromCents(settings.targets.mrr ?? DEFAULT_TARGETS.mrr),
    grant: fromCents(settings.targets.grant ?? DEFAULT_TARGETS.grant),
  })

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card
        title="When year one starts"
        hint="The day the COO seat is filled. Leave it empty while the seat is open, and no pace is shown."
        onSave={() => ({ yearOneStarts: start || null })}
      >
        <Field label="Year one starts">
          <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-48" />
        </Field>
      </Card>

      <Card
        title="First grant or sponsorship"
        hint={
          grantFromPipeline
            ? 'The amount is counted on Grants and sponsors, so it is not typed here. Set whether the Foundation is live under a fiscal sponsor.'
            : 'Count only money that is won, not applied for.'
        }
        onSave={() => {
          const wonCents = grantFromPipeline ? settings.grant.wonCents : toCents(won)
          if (wonCents === null) return 'Type the amount won in dollars, like 25000.'
          return { grant: { wonCents, fiscalSponsorLive: sponsor, note: grantNote } }
        }}
      >
        {grantFromPipeline ? (
          <p className="text-body-sm text-muted">
            <Link href="/admin/grants" className="text-text underline underline-offset-2 hover:text-primary-strong">Open Grants and sponsors</Link> to add a grant or change what was won.
          </p>
        ) : (
          <Field label="Amount won so far, in dollars">
            <Input inputMode="decimal" value={won} onChange={(e) => setWon(e.target.value)} className="w-48 tabular-nums" />
          </Field>
        )}
        <Checkbox label="The Foundation is live under a fiscal sponsor" checked={sponsor} onChange={(e) => setSponsor(e.target.checked)} />
        <Field label="Note" hint="Who the fiscal sponsor is, or what is still open.">
          <Textarea rows={2} maxLength={MAX_NOTE} value={grantNote} onChange={(e) => setGrantNote(e.target.value)} />
        </Field>
      </Card>

      <Card
        title="First Women's Council convened"
        hint="Set by hand. The date is the day it was convened, or the day it is planned for."
        onSave={() => ({ council: { status: council.status, date: council.date || null, note: council.note } })}
      >
        <Field label="Where it stands">
          <Select options={STATUS_OPTIONS} value={council.status} onChange={(e) => setCouncil({ ...council, status: e.target.value as ManualStatus })} wrapperClassName="inline-block w-max max-w-full" />
        </Field>
        <Field label="Date">
          <Input type="date" value={council.date ?? ''} onChange={(e) => setCouncil({ ...council, date: e.target.value || null })} className="w-48" />
        </Field>
        <Field label="Note">
          <Textarea rows={2} maxLength={MAX_NOTE} value={council.note} onChange={(e) => setCouncil({ ...council, note: e.target.value })} />
        </Field>
      </Card>

      <Card
        title="Documented operating rhythm"
        hint="Set by hand. Link the playbook, so someone else could pick it up."
        onSave={() => ({ rhythm: { status: rhythm.status, date: rhythm.date || null, note: rhythm.note, link: rhythm.link?.trim() || null } })}
      >
        <Field label="Where it stands">
          <Select options={STATUS_OPTIONS} value={rhythm.status} onChange={(e) => setRhythm({ ...rhythm, status: e.target.value as ManualStatus })} wrapperClassName="inline-block w-max max-w-full" />
        </Field>
        <Field label="Date">
          <Input type="date" value={rhythm.date ?? ''} onChange={(e) => setRhythm({ ...rhythm, date: e.target.value || null })} className="w-48" />
        </Field>
        <Field label="Link to the playbook" hint="Starts with https:// or, for a page on this site, with /">
          <Input type="text" inputMode="url" value={rhythm.link ?? ''} onChange={(e) => setRhythm({ ...rhythm, link: e.target.value })} />
        </Field>
        <Field label="Note">
          <Textarea rows={2} maxLength={MAX_NOTE} value={rhythm.note} onChange={(e) => setRhythm({ ...rhythm, note: e.target.value })} />
        </Field>
      </Card>

      <Card
        title="Targets"
        hint="These start as the numbers on the Chief Operating Officer page. Change one only when the owner has agreed a new number."
        onSave={() => {
          const founding = toCount(targets.founding_members)
          const hosts = toCount(targets.weekly_hosts)
          const mrr = toCents(targets.mrr)
          const grant = toCents(targets.grant)
          if (founding === null || hosts === null) return 'Type the two counts as whole numbers, like 40.'
          if (mrr === null || grant === null) return 'Type the two amounts in dollars, like 20000.'
          return { targets: { founding_members: founding, weekly_hosts: hosts, mrr, grant } }
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Paid Founding Members">
            <Input inputMode="numeric" value={targets.founding_members} onChange={(e) => setTargets({ ...targets, founding_members: e.target.value })} className="tabular-nums" />
          </Field>
          <Field label="Outside hosts with weekly RSVPs">
            <Input inputMode="numeric" value={targets.weekly_hosts} onChange={(e) => setTargets({ ...targets, weekly_hosts: e.target.value })} className="tabular-nums" />
          </Field>
          <Field label="Monthly recurring revenue, in dollars">
            <Input inputMode="decimal" value={targets.mrr} onChange={(e) => setTargets({ ...targets, mrr: e.target.value })} className="tabular-nums" />
          </Field>
          <Field label="Grant or sponsorship, in dollars">
            <Input inputMode="decimal" value={targets.grant} onChange={(e) => setTargets({ ...targets, grant: e.target.value })} className="tabular-nums" />
          </Field>
        </div>
      </Card>
    </div>
  )
}
