import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { resolveHostedSpace } from '@/lib/sites/hosted'
import { appOrigin, normalizeHost } from '@/lib/sites/host'
import { SITE_ADMIN_COOKIE, siteAdminHandoffPath, siteAdminView } from '@/lib/sites/site-admin-pass'
import { siteAdminAllowed } from '@/lib/sites/site-admin'
import { WebsiteEditorPage } from '@/components/sites/editor/editor-page'
import { builderV3Cohort, builderV3Requested } from '@/lib/builder/state'
import { envFlag, envStringOrNull } from '@/lib/env/string'

// THE WEBSITE'S ADMIN PAGE (LIVE-864), `/admin/editor` on a website's own host, rewritten here by the proxy
// (lib/sites/host.ts): the Website builder. The Executive Overview and Yearly Calendar pages that also lived
// here were retired (owner 2026-12-15, LIVE-3874), so any other view is a 404.
//
// Never cached: the page reads its pass cookie, so it renders per request and nothing private is stored
// for anyone else. No pass, or one that no longer opens this site (lib/sites/site-admin.ts), sends the
// person to the Frequency console's handoff, which signs them in if needed, checks they run the Space and
// sends them straight back here.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function SiteAdminPage({ params, searchParams }: { params: Promise<{ host: string; view: string }>; searchParams: Promise<{ builder?: string | string[] }> }) {
  const { host: hostParam, view: viewParam } = await params
  const view = siteAdminView(viewParam)
  const host = normalizeHost(decodeURIComponent(hostParam))
  const space = view ? await resolveHostedSpace(host) : null
  if (!view || !space) notFound()

  const token = (await cookies()).get(SITE_ADMIN_COOKIE)?.value
  if (!(await siteAdminAllowed(token, host, space))) redirect(`${appOrigin()}${siteAdminHandoffPath(space.slug, view)}`)

  return <WebsiteEditorPage host={host} space={space} token={token!} builder={builderV3Requested((await searchParams).builder, envFlag('BUILDER_V3'), builderV3Cohort(envStringOrNull('BUILDER_V3_SPACES')), space.slug) ? 'v3' : undefined} />
}
