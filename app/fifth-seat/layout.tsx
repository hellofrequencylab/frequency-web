import { SiteShell } from '@/components/frequency/site/shell/site-shell'

// THE FIFTH SEAT PAGE LIVES OUTSIDE THE (marketing) ROUTE GROUP ON PURPOSE (LIVE-4600).
//
// app/(marketing)/loading.tsx puts every page of that group behind a Suspense boundary, and a response
// that has started streaming keeps its 200 status: a page there that calls notFound() answers "Page not
// found" with status 200 (node_modules/next/dist/docs/app/api-reference/file-conventions/loading.md).
// A closed Fifth Seat page must be a real 404, the same answer an address with no route gets, so this
// folder sits at the top of app/ with no loading file at or above it (the probe on LIVE-4600 holds that),
// and wears the site's header and footer through this layout, as app/for does (ADR-591).
//
// The shell reads no request data. The page below is the one that decides who may see it.
export default function FifthSeatLayout({ children }: { children: React.ReactNode }) {
  return <SiteShell>{children}</SiteShell>
}
