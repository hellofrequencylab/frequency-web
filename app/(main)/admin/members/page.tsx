import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/admin/guard'
import { getCallerProfile } from '@/lib/auth'
import { isJanitor } from '@/lib/core/roles'
import { getStaffMember } from '@/lib/staff'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { Users, ArrowUpRight } from 'lucide-react'
import { MemberAdmin } from './member-admin'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { SubscribersTable } from './lists-tables'
import { listSubscribers } from '@/lib/studio/contacts'
import { readSpotlightEnabled } from '@/lib/profile/spotlight-flags'
import { applySearchTerms } from '@/lib/search/query'

export const metadata = { title: 'Members · Admin' }

export const dynamic = 'force-dynamic'

type TabKey = 'members' | 'subscribers'

export default async function AdminMembersPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; q?: string }>
}) {
  // ADR-223: janitor (web_role) OR a staff role with the `members` domain (write) —
  // Operations/Support do member assist (docs/ROLES.md §System 3). Matches the nav
  // link gate in sections.ts so the roster never shows-then-redirects.
  await requireAdmin('janitor', { staff: 'members' })

  const { view, q: rawQ } = await searchParams
  const q = (rawQ ?? '').trim().slice(0, 80)
  const tab: TabKey = view === 'subscribers' ? view : 'members'

  // Query-state (?view=) tabs on ONE route — drive the active tab explicitly by href
  // since pathname matching can't tell `?view=` variants apart.
  const tabHref: Record<TabKey, string> = {
    members: '/admin/members',
    subscribers: '/admin/members?view=subscribers',
  }

  return (
    <AdminTemplate
      title="Members"
      eyebrow="People & Messages"
      icon={Users}
      description="Members and email subscribers."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/members" />

      <AdminSection>
        <UnderlineTabs
          activeHref={tabHref[tab]}
          tabs={[
            { href: tabHref.members, label: 'Members' },
            { href: tabHref.subscribers, label: 'Subscribers' },
          ]}
        />
        <div className="mt-6">
          {tab === 'members' && <MembersTab q={q} />}
          {tab === 'subscribers' && <SubscribersTab />}
        </div>
      </AdminSection>
    </AdminTemplate>
  )
}

// ── Members ──────────────────────────────────────────────────────────────────
async function MembersTab({ q }: { q: string }) {
  const admin = createAdminClient()
  // `meta` is read server-side ONLY to derive the Spotlight boolean below; it holds
  // PII (acquisition/UTM, streak, persona) and is never passed to the client.
  const select = `
      id, auth_user_id, display_name, handle, avatar_url, bio, community_role, web_role,
      is_active, is_system, created_at, current_season_rank, current_season_zaps, meta,
      nexus_regions!nexus_region_id ( name )
    `
  // The system voice (Vera, ADR-231) is fetched separately and PINNED to the top:
  // she's the oldest row, so the newest-200 window would silently drop her, and
  // janitors must always be able to reach her settings from here.
  //
  // SRCH-004: with ?q= the window is the MATCHES, not the newest 200, so the search box reaches every
  // member. Name and handle match in SQL; email matches through the auth listing paged below.
  const [{ data: newest }, { data: systemProfiles }] = await Promise.all([
    q
      ? applySearchTerms(admin.from('profiles').select(select), ['display_name', 'handle'], q)
          .eq('is_system', false)
          .order('created_at', { ascending: false })
          .limit(200)
      : admin
          .from('profiles')
          .select(select)
          .eq('is_system', false)
          .order('created_at', { ascending: false })
          .limit(200),
    admin.from('profiles').select(select).eq('is_system', true),
  ])

  // Resolve emails by paging through the auth users (a few listUsers calls)
  // instead of one getUserById per member, which was up to 200 sequential
  // round-trips to the auth admin API on every page load.
  const emailByAuthId: Record<string, string> = {}
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    const users = data?.users ?? []
    for (const u of users) if (u.email) emailByAuthId[u.id] = u.email
    if (error || users.length < 1000) break
  }
  // Members whose sign-in email matches the search, read by auth id (the profile columns never hold it).
  let byEmail: typeof newest = []
  if (q) {
    const needle = q.toLowerCase()
    const authIds = Object.entries(emailByAuthId).filter(([, email]) => email.toLowerCase().includes(needle)).map(([id]) => id).slice(0, 200)
    const known = new Set((newest ?? []).map((m) => m.auth_user_id))
    const missing = authIds.filter((id) => !known.has(id))
    if (missing.length) {
      const { data } = await admin.from('profiles').select(select).eq('is_system', false).in('auth_user_id', missing)
      byEmail = data ?? []
    }
  }
  const members = [...(newest ?? []), ...(byEmail ?? [])]

  // Strip `meta` here: derive only the Spotlight boolean and drop the raw blob so no
  // PII crosses the server→client boundary (the member list is a client component).
  const allMembers = [...(systemProfiles ?? []), ...members].map((row) => {
    const { meta, ...m } = row as typeof row & { meta?: unknown }
    return {
      ...m,
      community_role: m.community_role ?? 'member',
      web_role: m.web_role ?? 'none',
      regionName: m.nexus_regions?.name ?? null,
      spotlightEnabled: readSpotlightEnabled(meta),
    }
  })

  const emailMap: Record<string, string> = {}
  for (const m of allMembers) {
    if (m.auth_user_id && emailByAuthId[m.auth_user_id]) emailMap[m.id] = emailByAuthId[m.auth_user_id]
  }

  const [caller, staff] = await Promise.all([
    getCallerProfile(),
    getStaffMember().catch(() => null),
  ])
  const isJanitorViewer = !!caller && isJanitor(caller.webRole)
  const canGrantModerator = isJanitorViewer || staff?.role === 'owner'
  // SCAN-755: edit profile / sign-in link / deactivate / delete are janitor-gated server actions.
  // A staffer admitted through the `members` domain gets the roster and Spotlight switches only.
  const canManageAccounts = isJanitorViewer

  return (
    <>
      <p className="mb-4 text-body-sm text-muted">{q ? `${members.length} ${members.length === 1 ? 'member matches' : 'members match'} “${q}”` : `${allMembers.filter((m) => !m.is_system).length} total members`}</p>
      <MemberAdmin
        members={allMembers}
        emailMap={emailMap}
        canGrantModerator={canGrantModerator}
        canManageAccounts={canManageAccounts}
      />
    </>
  )
}

// ── Subscribers ──────────────────────────────────────────────────────────────
async function SubscribersTab() {
  const subs = await listSubscribers()
  return (
    <>
      <p className="mb-4 text-body-sm text-muted">
        {subs.length} confirmed email {subs.length === 1 ? 'subscriber' : 'subscribers'}.
        Manage campaigns in <StudioLink href="/admin/crm/marketing">Marketing</StudioLink>.
      </p>
      <SubscribersTable rows={subs} />
    </>
  )
}

function StudioLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-0.5 font-medium text-primary-strong hover:underline">
      {children} <ArrowUpRight className="h-3 w-3" aria-hidden />
    </Link>
  )
}
