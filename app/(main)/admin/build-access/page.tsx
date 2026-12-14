import Link from 'next/link'
import { KeyRound, Library } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { Field, Input } from '@/components/ui/field'
import { HOME_TZ } from '@/lib/time/home-zone'
import { SITE_URL } from '@/lib/site'
import { readGrants, readLibrary } from '@/lib/build-access/store'
import { inviteHref } from '@/lib/build-access/access'
import { BUILD_PAGES } from '@/app/(brief)/build/build-pages'
import { CopyLink } from './copy-link'
import { grantByHandleAction, revokeGrantAction, rotateLinkAction, setRoleScopeAction } from './actions'

// Library access (LIVE-3691, owner 2026-12-13): who holds what in the gated /build library, and the invite
// links that grant it. A role link (collab, founder) opens a bundle of shelves; a shelf link opens one
// shelf; a page link opens one page. Whoever opens a link signed in keeps the access; revoke it here.
export const dynamic = 'force-dynamic'

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: HOME_TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const url = (token: string) => `${SITE_URL}${inviteHref(token)}`

function Rotate({ scope, slug }: { scope: 'role' | 'category' | 'item'; slug: string }) {
  return (
    <form action={rotateLinkAction}>
      <input type="hidden" name="scope" value={scope} />
      <input type="hidden" name="slug" value={slug} />
      <Button type="submit" variant="ghost" size="sm">Replace link</Button>
    </form>
  )
}

export default async function BuildAccessPage() {
  await requireAdmin('admin')
  const [lib, grants] = await Promise.all([readLibrary(), readGrants()])
  const label = (scope: string, target: string) =>
    scope === 'role' ? lib.roles.find((r) => r.slug === target)?.title ?? target
      : scope === 'category' ? lib.categories.find((c) => c.slug === target)?.title ?? target
        : lib.items.find((i) => i.slug === target)?.title ?? target

  return (
    <AdminTemplate
      eyebrow="Platform"
      icon={KeyRound}
      title="Library access"
      description="Who can open the /build library, and the invite links that let them in. Send a link; whoever opens it signed in keeps that access until you revoke it."
      width="wide"
      actions={<Link href="/build" className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">Open the library</Link>}
    >
      <section className="mb-10">
        <SectionHeader title="Roles" count={lib.roles.length} />
        <ul className="grid gap-4 lg:grid-cols-2">
          {lib.roles.map((r) => (
            <li key={r.slug} className="rounded-card border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-text">{r.title} <span className="text-meta text-muted">({r.slug})</span></p>
                <Rotate scope="role" slug={r.slug} />
              </div>
              {r.summary && <p className="mt-1 text-body-sm text-muted">{r.summary}</p>}
              <div className="mt-3"><CopyLink url={url(r.invite_token)} label={r.title} /></div>
              <form action={setRoleScopeAction} className="mt-4 space-y-2">
                <input type="hidden" name="slug" value={r.slug} />
                <Checkbox name="all" defaultChecked={r.all_access} label="Everything, including shelves added later" />
                <fieldset className="space-y-1">
                  <legend className="text-meta text-muted">Shelves</legend>
                  {lib.categories.map((c) => (
                    <Checkbox key={c.slug} name="category" value={c.slug} defaultChecked={r.category_slugs.includes(c.slug)} label={c.title} />
                  ))}
                </fieldset>
                <fieldset className="space-y-1">
                  <legend className="text-meta text-muted">Single pages</legend>
                  {lib.items.map((i) => (
                    <Checkbox key={i.slug} name="item" value={i.slug} defaultChecked={r.item_slugs.includes(i.slug)} label={i.title} />
                  ))}
                </fieldset>
                <Button type="submit" variant="secondary" size="sm">Save what {r.title} opens</Button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-10">
        <SectionHeader title="Shelves and pages" count={lib.items.length} />
        {BUILD_PAGES.filter((p) => !lib.items.some((i) => i.href === p.href)).map((p) => (
          <p key={p.href} className="mb-3 rounded-card border border-border bg-surface p-3 text-body-sm text-text">
            <Badge tone="warning">Not on a shelf</Badge> {p.title} ({p.href}) is built but has no library row, so only staff can open it.
          </p>
        ))}
        <div className="space-y-4">
          {lib.categories.map((c) => (
            <div key={c.slug} className="rounded-card border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-text">{c.title}</p>
                <Rotate scope="category" slug={c.slug} />
              </div>
              <div className="mt-2"><CopyLink url={url(c.invite_token)} label={`${c.title} shelf`} /></div>
              <ul className="mt-3 divide-y divide-border">
                {lib.items.filter((i) => i.category_slug === c.slug).map((i) => (
                  <li key={i.slug} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-body-sm text-text">
                        <Link href={i.href} className="font-semibold hover:underline">{i.title}</Link> <Badge>{i.kind}</Badge>
                      </p>
                      <Rotate scope="item" slug={i.slug} />
                    </div>
                    <div className="mt-1"><CopyLink url={url(i.invite_token)} label={i.title} /></div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionHeader title="Who has access" count={grants.length} />
        <form action={grantByHandleAction} className="mb-4 flex flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-4">
          <Field label="Handle">
            <Input name="handle" required placeholder="@handle" />
          </Field>
          <Field label="Gets">
            <Select
              name="target"
              options={[
                ...lib.roles.map((r) => ({ value: `role:${r.slug}`, label: `Role: ${r.title}` })),
                ...lib.categories.map((c) => ({ value: `category:${c.slug}`, label: `Shelf: ${c.title}` })),
                ...lib.items.map((i) => ({ value: `item:${i.slug}`, label: `Page: ${i.title}` })),
              ]}
            />
          </Field>
          <Button type="submit" size="sm">Give access</Button>
        </form>
        {grants.length === 0 ? (
          <EmptyState icon={Library} title="Nobody holds a link yet" description="Copy a role, shelf or page link above and send it. It shows up here the moment someone opens it signed in." />
        ) : (
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {grants.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-semibold text-text">
                    {g.handle ? <Link href={`/people/${g.handle}`} className="hover:underline">{g.name}</Link> : g.name}{' '}
                    <span className="text-body-sm font-normal text-muted">holds</span>{' '}
                    <Badge>{g.scope === 'role' ? 'Role' : g.scope === 'category' ? 'Shelf' : 'Page'}</Badge>{' '}
                    {label(g.scope, g.target)}
                  </p>
                  <p className="text-meta text-muted">{g.granted_via === 'link' ? 'Opened a link' : 'Given by an admin'} · {when(g.granted_at)}</p>
                </div>
                <form action={revokeGrantAction}>
                  <input type="hidden" name="id" value={g.id} />
                  <Button type="submit" variant="ghost" size="sm">Revoke</Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminTemplate>
  )
}
