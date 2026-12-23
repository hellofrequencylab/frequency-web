import Link from 'next/link'
import { KeyRound, Library } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmSubmitButton } from '@/components/ui/confirm-submit-button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { Field, Input } from '@/components/ui/field'
import { HOME_TZ } from '@/lib/time/home-zone'
import { SITE_URL } from '@/lib/site'
import { createClient } from '@/lib/supabase/server'
import { readGrants, readLibrary } from '@/lib/build-access/store'
import { inviteHref, isStandardItem, REVIEW_ROLES } from '@/lib/build-access/access'
import { BUILD_PAGES } from '@/app/(brief)/build/build-pages'
import { CopyLink } from './copy-link'
import { grantByHandleAction, revokeGrantAction, rotateLinkAction, setRoleScopeAction } from './actions'

export const metadata = { title: 'Library access · Admin' }

// Only the account lookup is a GET. The named grant is a separate, admin-gated POST.
export const dynamic = 'force-dynamic'

const PATH = '/admin/build-access'
const notices = new Map([
  ['granted', 'Access granted. The person can open the library with their account.'],
  ['revoked', 'Grant removed. Other grants may still open the same page.'],
  ['rotated', 'Invite link replaced. Existing grants are unchanged.'],
  ['saved', 'Standard role updated.'],
  ['invalid', 'That option is unavailable. Check the page or role and try again.'],
  ['missing', 'We could not verify the account. Check the handle and try again.'],
])

type Query = { handle?: string; me?: string; result?: string }

async function findMember(handle: string, myId?: string) {
  if (!myId && (!handle || handle.length > 60)) return null
  const client = await createClient()
  const query = client.from('profiles').select('id, display_name, handle')
  const { data } = await (myId ? query.eq('id', myId) : query.eq('handle', handle)).maybeSingle()
  return data
}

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

export default async function BuildAccessPage({ searchParams }: { searchParams: Promise<Query> }) {
  const admin = await requireAdmin('admin')
  const query = await searchParams
  const handle = typeof query.handle === 'string' ? query.handle.trim().replace(/^@/, '').toLowerCase() : ''
  const self = query.me === '1'
  const [lib, person] = await Promise.all([readLibrary(), findMember(handle, self ? admin.profileId : undefined)])
  const grants = person?.id ? await readGrants(person.id) : await readGrants()
  const message = notices.get(query.result ?? '')
  const roles = lib.roles.filter((role) => !REVIEW_ROLES.some((r) => r.slug === role.slug))
  const standard = lib.items.filter(isStandardItem)
  const restricted = lib.items.filter((i) => !isStandardItem(i))
  const shelves = lib.categories.filter((c) => standard.some((i) => i.category_slug === c.slug))
  const label = (scope: string, target: string) =>
    scope === 'role' ? REVIEW_ROLES.find((r) => r.slug === target)?.title ?? roles.find((r) => r.slug === target)?.title ?? target
      : scope === 'category' ? lib.categories.find((c) => c.slug === target)?.title ?? target
        : lib.items.find((i) => i.slug === target)?.title ?? target

  return (
    <AdminTemplate
      eyebrow="Platform"
      icon={KeyRound}
      title="Library access"
      description="Give people access to a specific page or a group of pages. Financial and ownership pages require approval for each person."
      width="wide"
      actions={<Link href="/build" className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">Open the library</Link>}
    >
      {message && <p role="status" className="mb-4 rounded-card border border-border bg-surface p-4 text-body-sm text-text">{message}</p>}
      <section className="mb-10">
        <SectionHeader title="Give someone access" />
        <div className="space-y-4 rounded-card border border-border bg-surface p-4">
          <form action={PATH} method="get" className="flex flex-wrap items-end gap-3">
            <Field label="Frequency handle">
              <Input name="handle" required maxLength={61} defaultValue={handle} placeholder="@handle" />
            </Field>
            <Button type="submit" variant="secondary" size="sm">Find account</Button>
            <Link href={`${PATH}?me=1`} className="text-body-sm font-semibold text-primary hover:underline">Choose my account</Link>
          </form>
          {person?.handle ? (
            <form action={grantByHandleAction} className="space-y-3 border-t border-border pt-4">
              <input type="hidden" name="handle" value={person.handle} />
              <input type="hidden" name="profileId" value={person.id} />
              <p className="font-semibold text-text">
                {person.display_name || 'Member'} (@{person.handle}) {person.id === admin.profileId && <Badge>Your account</Badge>}
              </p>
              <Field label="Access to give">
                <Select
                  name="target"
                  required
                  emptyLabel="Choose one role, page or shelf"
                  defaultValue=""
                  options={[
                    ...REVIEW_ROLES.map((r) => ({ value: `role:${r.slug}`, label: `Private role · ${r.title}` })),
                    ...restricted.map((i) => ({ value: `item:${i.slug}`, label: `Private page · ${i.title}` })),
                    ...roles.map((r) => ({ value: `role:${r.slug}`, label: `Standard role · ${r.title}` })),
                    ...shelves.map((c) => ({ value: `category:${c.slug}`, label: `Standard pages · ${c.title}` })),
                    ...standard.map((i) => ({ value: `item:${i.slug}`, label: `Standard page · ${i.title}` })),
                  ]}
                />
              </Field>
              <Button type="submit" size="sm">Give access to @{person.handle}</Button>
            </form>
          ) : (self || query.handle !== undefined) && (
            <p role="alert" className="text-body-sm text-text">
              {self ? 'We could not verify your handle. Check your profile and try again.' : notices.get('missing')}
            </p>
          )}
        </div>
      </section>

      <section className="mb-10">
        <SectionHeader title="Private roles" />
        <p className="mb-4 text-body-sm text-muted">Only the account you approve gets these pages. Admins and Janitors already open every page; other staff and founders need approval. For one page, choose it directly above.</p>
        <ul className="grid gap-4 lg:grid-cols-2">
          {REVIEW_ROLES.map((r) => (
            <li key={r.slug} className="rounded-card border border-border bg-surface p-4">
              <p className="font-semibold text-text">{r.title}</p>
              <p className="mt-1 text-body-sm text-muted">{r.items.map((slug) => label('item', slug)).join(' · ')}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-10">
        <SectionHeader title={person?.handle ? 'Grants for @' + person.handle : 'Recent grants'} count={grants.length} />
        {person ? <Link href={PATH} className="text-body-sm text-primary hover:underline">See recent grants</Link>
          : <p className="mb-3 text-body-sm text-muted">Showing the latest 500 grants. Find an account above to see its grants.</p>}
        {grants.length === 0 ? (
          <EmptyState icon={Library} title="No grants yet" description="Find someone by handle above or send an invite for a standard page below." />
        ) : (
          <>
            <p className="mb-3 text-body-sm text-muted">Removing a grant leaves any overlapping roles and pages in place. A standard invite link can be used again until you replace it.</p>
            <ul className="divide-y divide-border rounded-card border border-border bg-surface">
              {grants.map((g) => {
                const inactive = g.granted_via !== 'admin' && (
                  (g.scope === 'item' && !standard.some((i) => i.slug === g.target)) ||
                  (g.scope === 'role' && !roles.some((r) => r.slug === g.target)) ||
                  (g.scope === 'category' && !shelves.some((c) => c.slug === g.target))
                )
                const name = g.handle ? `@${g.handle}` : g.name
                const title = label(g.scope, g.target)
                return (
                  <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-text">
                        {g.handle ? <Link href={`/people/${g.handle}`} className="hover:underline">{name}</Link> : name}{' '}
                        <Badge>{g.scope === 'role' ? 'Role' : g.scope === 'category' ? 'Shelf' : 'Page'}</Badge>{' '}
                        {title}
                      </p>
                      <p className="text-meta text-muted">{inactive ? 'Inactive link grant' : g.granted_via === 'link' ? 'Opened a link' : 'Given by an admin'} · {when(g.granted_at)}</p>
                    </div>
                    <form action={revokeGrantAction}>
                      <input type="hidden" name="id" value={g.id} />
                      <ConfirmSubmitButton label="Revoke" confirm={`Remove ${title} access for ${name}?`} />
                    </form>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>

      <section className="mb-10">
        <SectionHeader title="Standard roles" count={roles.length} />
        <p className="mb-3 text-body-sm text-muted">Anyone who opens an invite while signed in gets the standard pages it covers. Private pages always require approval by account.</p>
        <ul className="grid gap-4 lg:grid-cols-2">
          {roles.map((r) => (
            <li key={r.slug} className="rounded-card border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-text">{r.title} <span className="text-meta text-muted">({r.slug})</span></p>
                <Rotate scope="role" slug={r.slug} />
              </div>
              <div className="mt-3"><CopyLink url={url(r.invite_token)} label={r.title} /></div>
              <form action={setRoleScopeAction} className="mt-4 space-y-2">
                <input type="hidden" name="slug" value={r.slug} />
                <Checkbox name="all" defaultChecked={r.all_access} label="All standard pages" />
                <fieldset className="space-y-1">
                  <legend className="text-meta text-muted">Shelves</legend>
                  {shelves.map((c) => (
                    <Checkbox key={c.slug} name="category" value={c.slug} defaultChecked={r.category_slugs.includes(c.slug)} label={c.title} />
                  ))}
                </fieldset>
                <fieldset className="space-y-1">
                  <legend className="text-meta text-muted">Single pages</legend>
                  {standard.map((i) => (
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
        <SectionHeader title="Standard invite links" count={standard.length} />
        {BUILD_PAGES.filter((p) => !lib.items.some((i) => i.href === p.href)).map((p) => (
          <p key={p.href} className="mb-3 rounded-card border border-border bg-surface p-3 text-body-sm text-text">
            <Badge tone="warning">Missing library entry</Badge> {p.title} ({p.href}) needs a library entry before it can be assigned individually.
          </p>
        ))}
        <div className="space-y-4">
          {shelves.map((c) => (
            <div key={c.slug} className="rounded-card border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-text">{c.title}</p>
                <Rotate scope="category" slug={c.slug} />
              </div>
              <div className="mt-2"><CopyLink url={url(c.invite_token)} label={`${c.title} shelf`} /></div>
              <ul className="mt-3 divide-y divide-border">
                {standard.filter((i) => i.category_slug === c.slug).map((i) => (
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
    </AdminTemplate>
  )
}
