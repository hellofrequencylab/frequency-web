// The Share kind's link line (LIVE-682; events LIVE-4893). PURE and client-safe: the composer imports it, while the
// read that lists what a member can share (lib/feed/shareables.ts) stays on the server.

export interface Shareable {
  label: string
  href: string
  kind: 'practice' | 'journey' | 'event'
}

/** The line a share adds to a post body: a markdown link the post body renders as an in-app
 *  link (components/feed/post-body.tsx). Brackets in a title are dropped so the link holds. PURE. */
export function shareLine(s: Pick<Shareable, 'kind' | 'label' | 'href'>): string {
  const label = s.label.replace(/[[\]()]/g, '').trim()
  if (s.kind === 'practice') return `I’m practicing [${label}](${s.href})`
  // An event link is drawn as the event's card under the post (LIVE-4893, lib/feed/post-event-link.ts).
  if (s.kind === 'event') return `I’m going to [${label}](${s.href})`
  return `I’m on the [${label}](${s.href}) Journey`
}
