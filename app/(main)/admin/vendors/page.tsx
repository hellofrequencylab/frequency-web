import Link from 'next/link'
import { Briefcase, CalendarClock, KeyRound, SearchCheck, Wallet } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Button, buttonClasses } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Textarea, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { formatDateShort } from '@/lib/format-date'
import { cn } from '@/lib/utils'
import { CATEGORIES } from '@/lib/ops/budget-core'
import { dollars } from '@/lib/ops/money-core'
import type { OpsPerson } from '@/lib/ops/people'
import { loadVendors } from '@/lib/ops/vendors'
import {
  ACCESS_LEVELS,
  ALSO_COMMON,
  MAX_ACCESS,
  MAX_LOGIN,
  MAX_PURPOSE,
  MAX_VENDOR_NAME,
  MAX_VENDOR_NOTES,
  RENEWAL_DAYS,
  REVIEW_DAYS,
  USUAL_VENDORS,
  VENDORS_HREF,
  VENDOR_STATUSES,
  peopleWithAccess,
  usualNotAdded,
  type Vendor,
  type VendorRow,
} from '@/lib/ops/vendors-core'
import { addUsualVendorsAction, archiveVendorAction, reviewVendorAction, saveVendorAction } from './actions'

// /admin/vendors (LIVE-3746): every outside service Frequency depends on and who can get into it. What
// needs attention comes first (a renewal coming up, a service only one person can get into, a service
// nobody has looked over in 90 days, a person who left and still has access), then the register. It holds
// how people sign in, NEVER a password, a token or a key. Site Admin and up. The rules live in
// lib/ops/vendors-core.ts.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Vendors and access' }

const COO_PAGE = '/build/governance/coo'
const linkCls = 'text-text underline underline-offset-2 hover:text-primary-strong'
const DESCRIPTION = 'Every outside service Frequency depends on, what it costs, and who can get into it.'
const NEVER = 'Never put a password, a token or a key on this page. Say where it is kept instead, like "shared login in the password manager".'

// A stored day (YYYY-MM-DD) is a calendar date, not a moment: read it at noon UTC so no time zone can
// move it to the day before.
const day = (iso: string) => formatDateShort(`${iso}T12:00:00Z`, 'UTC')
const fromCents = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2))
const categoryLabel = (key: string) => CATEGORIES.find((c) => c.key === key)?.label ?? key
const statusLabel = (key: string) => VENDOR_STATUSES.find((s) => s.key === key)?.label ?? key
const levelLabel = (key: string) => ACCESS_LEVELS.find((l) => l.key === key)?.label ?? key

const STATUS_TONE: Record<Vendor['status'], BadgeTone> = { active: 'success', trial: 'primary', cancelling: 'warning', cancelled: 'neutral' }

const SAVED: Record<string, { tone: 'success' | 'warning' | 'danger'; text: string }> = {
  yes: { tone: 'success', text: 'Saved.' },
  added: { tone: 'success', text: 'Added. Open each one to set its owner, who has access and what it costs.' },
  archived: { tone: 'success', text: 'Archived. It is kept at the bottom of the page and can be brought back.' },
  restored: { tone: 'success', text: 'Brought back into the register.' },
  reviewed: { tone: 'success', text: 'Marked as reviewed today.' },
  check: { tone: 'danger', text: 'That did not save. A vendor needs a name. A cost is dollars, like 20 or 19.99, a billing day is 1 to 31, and a link starts with https://. Nothing was changed.' },
  secret: { tone: 'danger', text: 'That did not save, because something typed looks like a password, a token or a key. Never store one here. Say where it is kept instead. Nothing was changed.' },
  taken: { tone: 'warning', text: 'A vendor with that name is already in the register. Nothing was changed.' },
  off: { tone: 'warning', text: 'The vendor register is not switched on yet, so nothing was saved.' },
  gone: { tone: 'warning', text: 'That vendor could not be found. Nothing was changed.' },
  no: { tone: 'danger', text: 'That did not save. Nothing was changed. Try again in a minute.' },
}

function TH({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th scope="col" className={cn('px-3 py-2 font-medium', right && 'text-right')}>{children}</th>
}

function accessWords(v: Pick<Vendor, 'access' | 'ownerId'>, names: Record<string, string>): string {
  const people = peopleWithAccess(v)
  if (people.length === 0) return 'Nobody listed'
  return people.map((p) => `${p.profileId ? (names[p.profileId] ?? 'A teammate') : p.name} (${levelLabel(p.level).toLowerCase()})`).join(', ')
}

function VendorForm({ entry, people, names }: { entry: Vendor | null; people: OpsPerson[]; names: Record<string, string> }) {
  // A person who left the Team stays pickable on a vendor that still names them, so saving does not drop them silently.
  const options = (keep: string | null) => {
    const list = people.map((p) => ({ value: p.id, label: p.name }))
    if (keep && !people.some((p) => p.id === keep)) list.push({ value: keep, label: `${names[keep] ?? 'A teammate'} (no longer on the Team)` })
    return list
  }
  return (
    <form action={saveVendorAction} className="space-y-4">
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <p className="rounded-card border border-border bg-surface-elevated/40 p-3 text-body-sm font-medium text-text">{NEVER}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Name">
          <Input name="name" required maxLength={MAX_VENDOR_NAME} defaultValue={entry?.name ?? ''} />
        </Field>
        <Field label="Category" hint="The same categories as Budget.">
          <Select name="category" defaultValue={entry?.category ?? 'tools'} options={CATEGORIES.map((c) => ({ value: c.key, label: c.label }))} />
        </Field>
        <Field label="Status">
          <Select name="status" defaultValue={entry?.status ?? 'active'} options={VENDOR_STATUSES.map((s) => ({ value: s.key, label: s.label }))} />
        </Field>
        <Field label="Owner" hint="The person who answers for it. Counted as having access.">
          <Select name="owner" defaultValue={entry?.ownerId ?? ''} emptyLabel="No owner yet" options={options(entry?.ownerId ?? null)} />
        </Field>
      </div>
      <Field label="What it is for">
        <Input name="purpose" maxLength={MAX_PURPOSE} defaultValue={entry?.purpose ?? ''} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Plan">
          <Input name="plan" maxLength={80} defaultValue={entry?.plan ?? ''} />
        </Field>
        <Field label="Cost a month, in dollars" hint="Leave empty when it is not known. Type 0 when it is free.">
          <Input name="monthly_cost" inputMode="decimal" className="tabular-nums" defaultValue={entry?.monthlyCostCents != null ? fromCents(entry.monthlyCostCents) : ''} />
        </Field>
        <Field label="Billing day of the month" hint="1 to 31.">
          <Input name="billing_day" inputMode="numeric" className="tabular-nums" defaultValue={entry?.billingDay ?? ''} />
        </Field>
        <Field label="Renews on" hint="For a yearly plan, a trial end or a contract.">
          <Input type="date" name="renews_on" defaultValue={entry?.renewsOn ?? ''} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="How people sign in" hint='Like "SSO with Google" or "shared login in the password manager". Never the password itself.'>
          <Input name="login_method" maxLength={MAX_LOGIN} defaultValue={entry?.loginMethod ?? ''} />
        </Field>
        <Field label="Account email or id" hint="Which account it is. Not a secret.">
          <Input name="account_ref" maxLength={160} defaultValue={entry?.accountRef ?? ''} />
        </Field>
        <Field label="Link to its dashboard">
          <Input name="dashboard_url" maxLength={500} placeholder="https://" defaultValue={entry?.dashboardUrl ?? ''} />
        </Field>
        <Field label="Last reviewed" hint="The last day someone checked who has access and what it costs.">
          <Input type="date" name="last_reviewed_on" defaultValue={entry?.lastReviewedOn ?? ''} />
        </Field>
      </div>
      <div role="group" aria-labelledby={`access-${entry?.id ?? 'new'}`} className="space-y-2">
        <p className={labelClasses} id={`access-${entry?.id ?? 'new'}`}>Who has access</p>
        <p className="text-meta text-muted">Pick a person on the Team, or type the name of someone who has no account here. Two people or more is the safe number.</p>
        {Array.from({ length: MAX_ACCESS }, (_, i) => {
          const a = entry?.access[i]
          return (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_160px]">
              <Select name={`access_person_${i}`} defaultValue={a?.profileId ?? ''} emptyLabel="Nobody, or a name typed here" aria-label={`Person ${i + 1}`} options={options(a?.profileId ?? null)} />
              <Input name={`access_name_${i}`} maxLength={80} placeholder="A name, for someone with no account" aria-label={`Person ${i + 1}: name, for someone with no account`} defaultValue={a?.profileId ? '' : (a?.name ?? '')} />
              <Select name={`access_level_${i}`} defaultValue={a?.level ?? 'member'} aria-label={`Person ${i + 1}: level`} options={ACCESS_LEVELS.map((l) => ({ value: l.key, label: l.label }))} />
            </div>
          )
        })}
      </div>
      <Field label="Notes" hint="What to know about it. Never a password, a token or a key.">
        <Textarea name="notes" rows={3} maxLength={MAX_VENDOR_NOTES} defaultValue={entry?.notes ?? ''} />
      </Field>
      <Button type="submit" size="sm">{entry ? 'Save changes' : 'Add this vendor'}</Button>
    </form>
  )
}

function Attention({ title, empty, rows, children }: { title: string; empty: string; rows: VendorRow[]; children: (r: VendorRow) => React.ReactNode }) {
  return (
    <article className="space-y-2 rounded-card border border-border bg-surface p-4 lift-1">
      <h3 className="flex items-center justify-between gap-2 text-body font-semibold text-text">
        {title}
        <Badge tone={rows.length ? 'warning' : 'success'} size="sm">{rows.length}</Badge>
      </h3>
      {rows.length === 0 ? (
        <p className="text-body-sm text-muted">{empty}</p>
      ) : (
        <ul className="space-y-1 text-body-sm text-text">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`${VENDORS_HREF}?edit=${r.id}#vendor-edit`} className={cn(linkCls, 'font-medium')}>{r.name}</Link>
              <span className="text-muted">: {children(r)}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

export default async function AdminVendorsPage({ searchParams }: { searchParams: Promise<{ edit?: string; saved?: string }> }) {
  await requireAdmin('admin')
  const query = await searchParams
  const view = await loadVendors()
  const saved = query.saved ? SAVED[query.saved] : undefined
  const on = view.storage === 'on'
  const editing = on ? (view.rows.find((r) => r.id === query.edit) ?? null) : null
  const usual = usualNotAdded([...view.rows, ...view.archived])
  const count = (n: number) => (on ? String(n) : 'Not available')
  const former = view.rows.filter((r) => r.formerIds.length > 0)

  return (
    <AdminTemplate eyebrow="Business" title="Vendors and access" description={DESCRIPTION} width="wide">
      <div className="space-y-8">
        {saved && (
          <p role="status" className={cn('rounded-card border border-border bg-surface p-3 text-body-sm', saved.tone === 'success' ? 'text-success' : saved.tone === 'warning' ? 'text-warning' : 'text-danger')}>
            {saved.text}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="Services in use" value={count(view.active)} icon={Briefcase} detail="Active, on trial or being cancelled" href="#vendors-list" />
          <StatCard label={`Renewals in ${RENEWAL_DAYS} days`} value={count(view.renewals30d)} icon={CalendarClock} detail="A renewal date coming up" href="#vendors-attention" />
          <StatCard label="Only one person can get in" value={count(view.singleAccess)} icon={KeyRound} detail="Fewer than two people have access" href="#vendors-attention" />
          <StatCard label={`Not reviewed in ${REVIEW_DAYS} days`} value={count(view.staleReview)} icon={SearchCheck} detail="Or never reviewed" href="#vendors-attention" />
          <StatCard
            label="Cost a month"
            value={!on ? 'Not available' : view.monthlyCostCents === null ? 'Not entered' : dollars(view.monthlyCostCents)}
            size={on && view.monthlyCostCents !== null ? undefined : 'sm'}
            icon={Wallet}
            detail={on && view.costMissing > 0 ? `Leaves out ${view.costMissing} with no cost entered. Compare with Budget` : 'Compare with Budget'}
            href="/admin/budget"
          />
        </div>

        {view.storage === 'off' && (
          <p className="rounded-card border border-border bg-surface p-3 text-body-sm text-muted">
            The vendor register is not switched on yet. The place to keep it is built and waiting to be turned on, so nothing can be saved for now. The usual list below shows what will be offered to start from.
          </p>
        )}
        {view.storage === 'error' && (
          <EmptyState variant="error" icon={Briefcase} title="The vendor register is not available right now" description="It could not be read, so no vendors are shown. Nothing has been lost. Try again in a minute." />
        )}

        {on && view.rows.length > 0 && (
          <section aria-labelledby="vendors-attention" className="scroll-mt-24">
            <SectionHeader id="vendors-attention" title="Needs attention" />
            <div className="grid gap-4 md:grid-cols-2">
              <Attention title={`Renewals in the next ${RENEWAL_DAYS} days`} empty="No renewal date falls in the next 30 days." rows={view.rows.filter((r) => r.renewsSoon || r.renewalPassed)}>
                {(r) => (r.renewalPassed ? `the renewal date, ${day(r.renewsOn!)}, has passed. Update it.` : `renews ${day(r.renewsOn!)}, ${r.renewsInDays === 0 ? 'today' : r.renewsInDays === 1 ? 'tomorrow' : `in ${r.renewsInDays} days`}.`)}
              </Attention>
              <Attention title="Only one person can get in" empty="Every service in use has two people or more who can get in." rows={view.rows.filter((r) => r.singleAccess)}>
                {(r) => (r.accessCount === 0 ? 'nobody is listed. If that one person is away, nobody can get in.' : `only ${accessWords(r, view.names)}. If they are away, nobody can get in.`)}
              </Attention>
              <Attention title={`Not reviewed in ${REVIEW_DAYS} days`} empty="Every service in use was looked over in the last 90 days." rows={view.rows.filter((r) => r.staleReview)}>
                {(r) => (r.lastReviewedOn ? `last reviewed ${day(r.lastReviewedOn)}.` : 'never reviewed.')}
              </Attention>
              {view.formerAccess === null ? (
                <article className="space-y-2 rounded-card border border-border bg-surface p-4 lift-1">
                  <h3 className="text-body font-semibold text-text">Left the Team, still has access</h3>
                  <p className="text-body-sm text-muted">Not available: the Team could not be read just now, so nobody can be checked.</p>
                </article>
              ) : (
                <Attention title="Left the Team, still has access" empty="Nobody with an account here has access after leaving the Team." rows={former}>
                  {(r) => `${r.formerIds.map((id) => view.names[id] ?? 'A former teammate').join(', ')} ${r.formerIds.length === 1 ? 'is' : 'are'} no longer on the Team. Remove the access in the service itself, then here.`}
                </Attention>
              )}
            </div>
            {view.uncheckedNames && <p className="mt-2 text-meta text-muted">A name typed without an account cannot be checked against the Team. Look those over by hand.</p>}
          </section>
        )}

        {on && (
          <section aria-labelledby="vendors-list" className="scroll-mt-24">
            <SectionHeader id="vendors-list" title="The register" count={view.rows.length} />
            {view.rows.length === 0 ? (
              <EmptyState
                variant="first-use"
                icon={Briefcase}
                title="No vendors in the register yet"
                description="Start from the usual list below, or add one by hand. Then set who owns each one and who can get in."
                action={<Link href="#vendors-usual" className={buttonClasses('primary', 'sm')}>Start from the usual list</Link>}
              />
            ) : (
              <div className="overflow-x-auto rounded-card border border-border bg-surface">
                <table className="w-full text-body-sm">
                  <caption className="sr-only">Every vendor in the register</caption>
                  <thead className="bg-surface-elevated/60 text-left text-meta text-muted">
                    <tr>
                      <TH>Vendor</TH>
                      <TH>Owner</TH>
                      <TH>Who can get in</TH>
                      <TH>How people sign in</TH>
                      <TH right>Cost a month</TH>
                      <TH>Bills and renews</TH>
                      <TH>Last reviewed</TH>
                      <TH>Change</TH>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {view.rows.map((r) => (
                      <tr key={r.id} className="align-top">
                        <th scope="row" className="min-w-55 px-3 py-3 text-left font-normal">
                          <span className="flex flex-wrap items-center gap-1.5">
                            {r.dashboardUrl ? <Link href={r.dashboardUrl} className={cn(linkCls, 'font-semibold')}>{r.name}</Link> : <span className="font-semibold text-text">{r.name}</span>}
                            <Badge tone={STATUS_TONE[r.status]} size="sm">{statusLabel(r.status)}</Badge>
                          </span>
                          <span className="block text-meta text-muted">{categoryLabel(r.category)}{r.plan ? ` · ${r.plan}` : ''}</span>
                          {r.purpose && <span className="block text-meta text-muted">{r.purpose}</span>}
                          {r.accountRef && <span className="block text-meta text-muted">Account: {r.accountRef}</span>}
                        </th>
                        <td className="px-3 py-3 text-text">{r.ownerId ? (view.names[r.ownerId] ?? 'A teammate') : <span className="text-muted">No owner yet</span>}</td>
                        <td className="min-w-55 px-3 py-3 text-text">
                          {accessWords(r, view.names)}
                          {r.singleAccess && <span className="mt-1 block font-medium text-danger">Only one person can get in</span>}
                          {r.formerIds.length > 0 && <span className="mt-1 block font-medium text-danger">Someone here left the Team</span>}
                        </td>
                        <td className="px-3 py-3 text-text">{r.loginMethod || <span className="text-muted">Not said</span>}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-text">{r.monthlyCostCents === null ? <span className="text-muted">Not entered</span> : dollars(r.monthlyCostCents)}</td>
                        <td className="px-3 py-3 text-text">
                          {r.nextBillOn && <span className="block">Bills {day(r.nextBillOn)}</span>}
                          {r.renewsOn && <span className={cn('block', r.renewalPassed && 'font-medium text-danger')}>{r.renewalPassed ? 'Renewal date passed' : 'Renews'} {day(r.renewsOn)}</span>}
                          {!r.nextBillOn && !r.renewsOn && <span className="text-muted">Not entered</span>}
                        </td>
                        <td className="px-3 py-3 text-text">
                          {r.lastReviewedOn ? day(r.lastReviewedOn) : <span className="text-muted">Never</span>}
                          <form action={reviewVendorAction} className="mt-1">
                            <input type="hidden" name="id" value={r.id} />
                            <Button type="submit" size="sm" variant="secondary">Reviewed today</Button>
                          </form>
                        </td>
                        <td className="px-3 py-3">
                          <Link href={`${VENDORS_HREF}?edit=${r.id}#vendor-edit`} className={linkCls}>Change</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-meta text-muted">&quot;Not entered&quot; means nobody has typed it yet. It is never counted as $0. The owner is counted among the people who can get in.</p>
          </section>
        )}

        {editing && (
          <section aria-labelledby="vendor-edit" className="scroll-mt-24">
            <SectionHeader id="vendor-edit" title={`Change ${editing.name}`} action={<Link href={`${VENDORS_HREF}#vendors-list`} className={linkCls}>Close</Link>} />
            <div className="space-y-4 rounded-card border border-border bg-surface p-4 lift-1">
              <VendorForm entry={editing} people={view.people} names={view.names} />
              <form action={archiveVendorAction} className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <input type="hidden" name="id" value={editing.id} />
                <Button type="submit" size="sm" variant="secondary">Archive this vendor</Button>
                <p className="text-meta text-muted">For a service that is gone for good. It is kept at the bottom of the page and can be brought back.</p>
              </form>
            </div>
          </section>
        )}

        {on && (
          <section aria-labelledby="vendor-add" className="scroll-mt-24">
            <SectionHeader id="vendor-add" title="Add a vendor" />
            <details className="rounded-card border border-dashed border-border p-4" open={query.saved === 'check' || query.saved === 'secret' || query.saved === 'taken'}>
              <summary className="cursor-pointer text-body-sm font-semibold text-text">Add one by hand</summary>
              <div className="mt-4"><VendorForm entry={null} people={view.people} names={view.names} /></div>
            </details>
          </section>
        )}

        {view.storage !== 'error' && (
          <section aria-labelledby="vendors-usual" className="scroll-mt-24">
            <SectionHeader id="vendors-usual" title="Start from the usual list" count={usual.length} />
            <p className="mb-3 text-body-sm text-muted">
              These are the services this site itself is built to use, so the register does not start blank. Nothing is added until you press the button. Each one comes in with its name, what it is for and its category. The owner, who has access and the cost are yours to fill in.
            </p>
            {usual.length === 0 ? (
              <p className="text-body-sm text-muted">Every service on the usual list is already in the register.</p>
            ) : (
              <form action={addUsualVendorsAction} className="space-y-3">
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {usual.map((u) => (
                    <li key={u.name} className="rounded-card border border-border bg-surface p-3">
                      {on ? (
                        <Checkbox name="usual" value={u.name} defaultChecked label={u.name} hint={`${u.purpose} ${categoryLabel(u.category)}.`} />
                      ) : (
                        <>
                          <p className="text-body-sm font-semibold text-text">{u.name}</p>
                          <p className="text-meta text-muted">{u.purpose} {categoryLabel(u.category)}.</p>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                {on && <Button type="submit" size="sm">Add the ticked ones to the register</Button>}
              </form>
            )}
            <p className="mt-3 text-meta text-muted">
              Also commonly used, and not something this site can check for: {ALSO_COMMON.join(', ')}. Add the ones Frequency has by hand. The usual list has {USUAL_VENDORS.length} services in all.
            </p>
          </section>
        )}

        {on && view.archived.length > 0 && (
          <section aria-labelledby="vendors-archived">
            <SectionHeader id="vendors-archived" title="Archived" count={view.archived.length} />
            <ul className="divide-y divide-border rounded-card border border-border bg-surface">
              {view.archived.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <p className="text-body-sm text-text">
                    <span className="font-semibold">{v.name}</span>
                    <span className="text-muted"> · {categoryLabel(v.category)} · archived {v.archivedAt ? formatDateShort(v.archivedAt) : ''}</span>
                  </p>
                  <form action={archiveVendorAction}>
                    <input type="hidden" name="id" value={v.id} />
                    <input type="hidden" name="restore" value="1" />
                    <Button type="submit" size="sm" variant="secondary">Bring back</Button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="vendors-rules">
          <SectionHeader id="vendors-rules" title="How this page works" />
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
            <li>
              Tools and vendors are the Chief Operating Officer&apos;s to own. See <Link href={COO_PAGE} className={linkCls}>the Chief Operating Officer page</Link>.
            </li>
            <li>{NEVER} Text that looks like one is refused.</li>
            <li>Who can get in is the access list plus the owner. Fewer than two people is flagged, because one person being away should never lock Frequency out.</li>
            <li>Left the Team means a person with an account here who is no longer a Site Admin, a Janitor or a Team member. This page cannot remove their access: do that in the service itself.</li>
            <li>A renewal is the renewal date within {RENEWAL_DAYS} days. The monthly billing day is shown beside it and is not counted as a renewal.</li>
            <li>
              Cost a month adds up the services in use that have a cost entered. It is what was typed here, not what was charged: <Link href="/admin/budget" className={linkCls}>Budget</Link> holds what was spent.
            </li>
            <li>A vendor is archived, never deleted. When the register cannot be read the counts say not available. They are never shown as 0.</li>
            <li>Dates are Pacific time. Every change here is written to the audit log with who made it and what changed.</li>
          </ul>
        </section>
      </div>
    </AdminTemplate>
  )
}
