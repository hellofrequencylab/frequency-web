// THE EMAIL APP'S PATH ROUTE, LOADING. The frame stays; each screen's own skeleton (its Suspense fallback in
// page.tsx) takes over as soon as the address is read, so this only holds the place for that first moment.
export default function EmailAppPathLoading() {
  return <div role="status" aria-busy="true"><span className="sr-only">Loading</span></div>
}
