// Which event a feed post points at (Feed rethink step 3, LIVE-4893). PURE and client-safe.
//
// A post that links an event, whether the composer's Share line ("I’m going to [Title](/events/x)")
// or a pasted https://frequencylocal.com/events/x, shows that event as a card under the post
// (components/frequency/members/feed/post-event.tsx). The link is the whole contract: no column,
// no migration. `posts.scope_event_id` stays what it is, the post's HOME scope (H1-1), which decides
// reach; an attachment must never move a post's audience, so it is not reused for this.
//
// One card per post: the FIRST event linked. The paths under /events that are pages, not events,
// are never read as a slug.

const NOT_EVENTS = new Set(['calendar', 'drafts', 'mine', 'new', 'scan'])

// A relative /events/<slug> link, or the same on our own host. Another site's /events/ path is not
// ours and is left as a plain link.
const EVENT_LINK =
  /(?:^|[\s(<[])(?:https?:\/\/(?:www\.)?frequencylocal\.com)?\/events\/([a-z0-9](?:[a-z0-9-]{0,118}[a-z0-9])?)(?=$|[\s)>\]?#.,!;:'"/])/gi

/** The slug of the first event this post body links, or null. PURE. */
export function firstEventSlug(body: string | null | undefined): string | null {
  if (!body) return null
  for (const m of body.matchAll(EVENT_LINK)) {
    const slug = m[1].toLowerCase()
    if (!NOT_EVENTS.has(slug)) return slug
  }
  return null
}
