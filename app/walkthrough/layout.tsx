import { SiteShell } from '@/components/frequency/site/shell/site-shell'
import { getMyProfileId } from '@/lib/auth'

// THE WALKTHROUGH'S OWN SHELL (owner 2026-12-02): "a unique booking / funnel page that presents as dark theme for
// logged out, and light for logged in." The marketing layout cannot do that: it reads no request data so its pages
// stay static, and its body is always Stage (dark). This route is per-viewer anyway (the booking card reads the
// viewer), so its layout reads the session once and picks the surface in the FIRST paint: Stage (dark) for a
// visitor, Commons (light) for a signed-in member. No flash, and no other route is touched.
export default async function WalkthroughLayout({ children }: { children: React.ReactNode }) {
  const signedIn = !!(await getMyProfileId())
  return <SiteShell surface={signedIn ? 'commons' : 'stage'}>{children}</SiteShell>
}
