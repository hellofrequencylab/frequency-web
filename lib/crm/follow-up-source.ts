// Only accept the exact internal path shape used by the inbox. Never treat user-entered
// notes as a general navigation target, or move a user across hosts.
const SOURCE = /^\/spaces\/([A-Za-z0-9_-]+)\/crm\/conversations\?id=([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i

export function conversationPath(slug: string, id: string) {
  return '/spaces/' + encodeURIComponent(slug) + '/crm/conversations?id=' + encodeURIComponent(id)
}

export function followUpSource(notes?: string | null) {
  const [line, ...body] = (notes ?? '').split(/\r?\n/)
  const match = SOURCE.exec(line)
  if (!match) return null
  const [, slug, id] = match
  return { slug, id, href: conversationPath(slug, id), description: body.join('\n').trim() }
}

// Keep the original link on its own line even when a manager replaces the description.
// submitters cannot replace the source by typing a different link in an existing follow-up.
export function withFollowUpSource(notes: string | null | undefined, next: string) {
  const source = followUpSource(notes)
  if (!source) return next
  const description = followUpSource(next)?.description ?? next
  return (source.href + '\n' + description.trim()).slice(0, 4000).trim()
}
