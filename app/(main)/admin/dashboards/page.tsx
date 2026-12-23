import Link from 'next/link'
import { ArrowDown, ArrowUp, LayoutDashboard } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { SectionHeader } from '@/components/ui/section-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { Field, Input } from '@/components/ui/field'
import { createAdminClient } from '@/lib/supabase/admin'
import { STAFF_ROLES, STAFF_ROLE_LABEL, staffCan } from '@/lib/core/staff-roles'
import { CARD_SHELVES, DASHBOARD_CARDS, cardDef, type DashboardCardDef } from '@/lib/dashboards/cards'
import { readDashboardSet } from '@/lib/dashboards/store'
import {
  createDashboardAction, deleteDashboardAction, moveCardAction, pinPersonAction, setAssignmentsAction,
  setCardsAction, unpinPersonAction, updateDashboardAction,
} from './actions'

export const metadata = { title: 'Dashboards · Admin' }

// Dashboards (LIVE-3730, owner 2026-12-14): the role dashboards on console Today, managed here. A person
// lands on a dashboard by their pin, else their staff role, else the default. Each dashboard is a named,
// ordered list of cards from the catalog (lib/dashboards/cards.ts).
export const dynamic = 'force-dynamic'

/** Who can see a gated card's numbers, in plain words. Empty for a card anyone on Today can see. */
function seenBy(def: DashboardCardDef): string {
  const need = def.need
  if (!need) return ''
  if (need === 'janitor') return 'Only the Owner sees this card.'
  const roles = STAFF_ROLES.filter((r) => staffCan(r, need.domain, need.level)).map((r) => STAFF_ROLE_LABEL[r])
  return `Only ${roles.join(', ')} see this card.`
}

async function pinnedPeople(ids: string[]): Promise<Map<string, { name: string; handle: string | null }>> {
  const people = new Map<string, { name: string; handle: string | null }>()
  if (!ids.length) return people
  const { data } = await createAdminClient().from('profiles').select('id, display_name, handle').in('id', ids)
  for (const p of (data ?? []) as Array<{ id: string; display_name: string | null; handle: string | null }>) {
    people.set(p.id, { name: p.display_name || p.handle || 'Member', handle: p.handle })
  }
  return people
}

export default async function DashboardsPage({ searchParams }: { searchParams: Promise<{ missing?: string }> }) {
  await requireAdmin('admin')
  const sp = await searchParams
  const set = await readDashboardSet()
  const people = await pinnedPeople(Object.keys(set.byPerson))
  const options = set.dashboards.map((d) => ({ value: d.key, label: d.name }))
  const nameOf = (key: string) => set.dashboards.find((d) => d.key === key)?.name ?? key
  const pins = Object.entries(set.byPerson).map(([id, key]) => ({ id, key, ...(people.get(id) ?? { name: 'Member', handle: null }) }))

  return (
    <AdminTemplate
      eyebrow="Platform"
      icon={LayoutDashboard}
      title="Dashboards"
      description="The dashboards on Today. Each one is a set of cards. A person sees the one they are pinned to, then the one for their staff role, then the default."
      width="wide"
      actions={<Link href="/admin/today" className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">Open Today</Link>}
    >
      <section className="mb-10">
        <SectionHeader title="Dashboards" count={set.dashboards.length} />
        <ul className="space-y-4">
          {set.dashboards.map((d) => {
            const isDefault = d.key === set.defaultKey
            const roles = STAFF_ROLES.filter((r) => set.byRole[r] === d.key).map((r) => STAFF_ROLE_LABEL[r])
            const pinned = pins.filter((p) => p.key === d.key).map((p) => p.name)
            return (
              <li key={d.key} id={d.key} className="rounded-card border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-text">
                    {d.name} {isDefault && <Badge tone="primary">Default</Badge>}
                  </p>
                  <Link href={`/admin/today?board=${d.key}`} className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">
                    Preview on Today
                  </Link>
                </div>
                {d.description && <p className="mt-1 text-body-sm text-muted">{d.description}</p>}
                <p className="mt-2 text-meta text-muted">
                  {isDefault ? 'Everyone without a role or a pin. ' : ''}
                  Roles: {roles.length ? roles.join(', ') : 'none'}. Pinned: {pinned.length ? pinned.join(', ') : 'nobody'}.
                </p>

                <details className="mt-4">
                  <summary className="cursor-pointer text-body-sm font-semibold text-text">Name and description</summary>
                  <form action={updateDashboardAction} className="mt-3 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="key" value={d.key} />
                    <Field label="Name">
                      <Input name="name" required maxLength={60} defaultValue={d.name} />
                    </Field>
                    <Field label="Description" className="min-w-0 flex-1">
                      <Input name="description" maxLength={240} defaultValue={d.description} />
                    </Field>
                    <Button type="submit" variant="secondary" size="sm">Save</Button>
                  </form>
                  {isDefault ? (
                    <p className="mt-3 text-meta text-muted">The default dashboard cannot be deleted. Pick another default first.</p>
                  ) : (
                    <form action={deleteDashboardAction} className="mt-3">
                      <input type="hidden" name="key" value={d.key} />
                      <Button type="submit" variant="ghost" size="sm" aria-label={`Delete the ${d.name} dashboard`}>Delete dashboard</Button>
                      <span className="ml-2 text-meta text-muted">Its roles and pinned people go back to the default.</span>
                    </form>
                  )}
                </details>

                <details className="mt-3">
                  <summary className="cursor-pointer text-body-sm font-semibold text-text">Cards ({d.cards.length})</summary>
                  <div className="mt-3 grid gap-6 lg:grid-cols-2">
                    <form action={setCardsAction} className="space-y-4">
                      <input type="hidden" name="key" value={d.key} />
                      {CARD_SHELVES.map((shelf) => (
                        <fieldset key={shelf.key} className="space-y-2">
                          <legend className="text-meta font-semibold text-muted">{shelf.label}</legend>
                          {DASHBOARD_CARDS.filter((c) => c.shelf === shelf.key).map((c) => {
                            const note = seenBy(c)
                            return (
                              <Checkbox
                                key={c.key}
                                name="card"
                                value={c.key}
                                defaultChecked={d.cards.includes(c.key)}
                                label={c.label}
                                hint={note ? <>{c.desc} <span className="text-warning">{note}</span></> : c.desc}
                              />
                            )
                          })}
                        </fieldset>
                      ))}
                      <Button type="submit" variant="secondary" size="sm">Save cards</Button>
                    </form>

                    <div>
                      <p className="text-meta font-semibold text-muted">Order on the dashboard</p>
                      {d.cards.length === 0 ? (
                        <p className="mt-2 text-body-sm text-muted">No cards yet. Tick some and save.</p>
                      ) : (
                        <ol className="mt-2 divide-y divide-border rounded-card border border-border">
                          {d.cards.map((key, i) => {
                            const label = cardDef(key)?.label ?? key
                            return (
                              <li key={key} className="flex items-center justify-between gap-2 px-3 py-2">
                                <span className="min-w-0 text-body-sm text-text">{i + 1}. {label}</span>
                                <form action={moveCardAction} className="flex shrink-0 gap-1">
                                  <input type="hidden" name="key" value={d.key} />
                                  <input type="hidden" name="card" value={key} />
                                  <Button type="submit" name="dir" value="up" variant="ghost" size="sm" disabled={i === 0} aria-label={`Move ${label} up`}>
                                    <ArrowUp className="h-4 w-4" aria-hidden />
                                  </Button>
                                  <Button type="submit" name="dir" value="down" variant="ghost" size="sm" disabled={i === d.cards.length - 1} aria-label={`Move ${label} down`}>
                                    <ArrowDown className="h-4 w-4" aria-hidden />
                                  </Button>
                                </form>
                              </li>
                            )
                          })}
                        </ol>
                      )}
                    </div>
                  </div>
                </details>
              </li>
            )
          })}
        </ul>

        <form action={createDashboardAction} className="mt-4 flex flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-4">
          <Field label="New dashboard">
            <Input name="name" required maxLength={60} placeholder="Marketing" />
          </Field>
          <Field label="Description" className="min-w-0 flex-1">
            <Input name="description" maxLength={240} placeholder="What this dashboard is for" />
          </Field>
          <Button type="submit" size="sm">Add dashboard</Button>
        </form>
      </section>

      <section className="mb-10">
        <SectionHeader title="Who sees which" />
        <form action={setAssignmentsAction} className="rounded-card border border-border bg-surface p-4">
          <Field label="Default dashboard" hint="For everyone without a role or a pin." className="max-w-sm">
            <Select name="defaultKey" defaultValue={set.defaultKey} options={options} />
          </Field>
          <table className="mt-4 w-full max-w-xl text-body-sm">
            <thead>
              <tr className="text-left text-meta text-muted">
                <th scope="col" className="py-2 pr-4 font-semibold">Staff role</th>
                <th scope="col" className="py-2 font-semibold">Dashboard</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {STAFF_ROLES.map((r) => (
                <tr key={r}>
                  <th scope="row" className="py-2 pr-4 text-left font-semibold text-text">{STAFF_ROLE_LABEL[r]}</th>
                  <td className="py-2">
                    <Select name={`role_${r}`} defaultValue={set.byRole[r] ?? ''} options={options} emptyLabel="Default" aria-label={`Dashboard for ${STAFF_ROLE_LABEL[r]}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button type="submit" variant="secondary" size="sm" className="mt-4">Save who sees which</Button>
        </form>
      </section>

      <section>
        <SectionHeader title="Pinned people" count={pins.length} />
        <p className="mb-3 text-body-sm text-muted">A pin beats the staff role. Use it to give one person a different dashboard.</p>
        {sp.missing && <p className="mb-3 text-body-sm text-danger">Nobody has the handle @{sp.missing}. Check the spelling and try again.</p>}
        <form action={pinPersonAction} className="mb-4 flex flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-4">
          <Field label="Handle">
            <Input name="handle" required maxLength={60} placeholder="@handle" />
          </Field>
          <Field label="Dashboard">
            <Select name="key" options={options} />
          </Field>
          <Button type="submit" size="sm">Pin</Button>
        </form>
        {pins.length === 0 ? (
          <p className="text-body-sm text-muted">Nobody is pinned. Everyone lands on the dashboard for their staff role.</p>
        ) : (
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {pins.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <p className="min-w-0 text-text">
                  {p.handle ? <Link href={`/people/${p.handle}`} className="font-semibold hover:underline">{p.name}</Link> : <span className="font-semibold">{p.name}</span>}{' '}
                  {p.handle && <span className="text-body-sm text-muted">@{p.handle}</span>}{' '}
                  <span className="text-body-sm text-muted">sees</span> <Badge>{nameOf(p.key)}</Badge>
                </p>
                <form action={unpinPersonAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <Button type="submit" variant="ghost" size="sm" aria-label={`Remove the pin for ${p.name}`}>Remove</Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminTemplate>
  )
}
