import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { BuildShell, BuildPanel, BUILD_CONTACT } from '@/components/frequency/site/shell/library-chrome'
import { getBuildViewer, grantAccess } from '@/lib/build-access/store'
import { resolveToken } from '@/lib/build-access/access'

// /build/i/<token>: a /build invite link (LIVE-3691, owner 2026-12-13). The token names a role (collab,
// founder), a shelf or one item. Signed out: sign in first and come back here. Signed in: the grant is
// recorded (once; opening it again changes nothing) and the viewer lands on what it opened. A dead or
// rotated token shows a plain panel. Idempotent, so a GET doing the write is safe to repeat.
export const metadata: Metadata = { title: 'Frequency library invite', robots: LINK_ONLY_ROBOTS, referrer: 'no-referrer' }
export const dynamic = 'force-dynamic'

export default async function BuildInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const viewer = await getBuildViewer()
  const hit = resolveToken(viewer.library, token)
  if (hit && !viewer.profileId) redirect(`/sign-in?next=${encodeURIComponent(`/build/i/${token}`)}`)
  if (hit && viewer.profileId) {
    await grantAccess(viewer.profileId, hit.scope, hit.target, 'link')
    redirect(hit.landing)
  }
  return (
    <BuildShell signedIn={!!viewer.profileId}>
      <BuildPanel
        tag="Frequency library"
        title="This link"
        soft="has closed."
        actions={
          <>
            <a className="bl-btn bl-iri" href={BUILD_CONTACT}>Request access</a>
            <Link className="bl-btn bl-ghost" href="/build">Open the library</Link>
          </>
        }
      >
        <p>Ask for a current invite. For private pages, ask an admin to approve your @handle.</p>
      </BuildPanel>
    </BuildShell>
  )
}
