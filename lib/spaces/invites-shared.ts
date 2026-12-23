// CLIENT-SAFE shared surface for Space invites (ENTITY-SPACES-SYSTEM §3.2): the lifecycle type, the
// row + result shapes, and the pure accept-link builder. Split out of lib/spaces/invites.ts so a
// CLIENT component (components/spaces/invite-form.tsx) can import the types AND the URL helper WITHOUT
// dragging the server-only IO graph into the client bundle: invites.ts imports @/lib/auth ->
// lib/view-as.ts -> lib/supabase/server.ts (a 'server-only' module), so a value import from it inside
// a client component fails the bundle. Everything here depends only on client-safe modules (lib/site,
// plus a type-only import of SpaceRole). invites.ts re-exports these, so every existing server/test
// import from '@/lib/spaces/invites' keeps working unchanged.

import { SITE_URL } from '@/lib/site'
import { type SpaceRole } from '@/lib/spaces/membership-core'

/** An invite's lifecycle. pending = outstanding; accepted = the invitee was seated; revoked = the
 *  owner withdrew it before accept. */
export type InviteStatus = 'pending' | 'accepted' | 'revoked'

/** A `space_invites` row as the app consumes it (camelCased; the fields the surfaces need). The
 *  `token` is included so the owner list can render the copyable accept link (a share-by-hand
 *  backup alongside the emailed invite). */
export interface SpaceInvite {
  id: string
  spaceId: string
  /** The address that was typed. Null when a member was picked by name or handle: their sign-in address is
   *  not the inviter's to see, so `invitee` names them instead (LIVE-4725). */
  email: string | null
  invitee: { name: string | null; handle: string | null } | null
  role: SpaceRole
  token: string
  status: InviteStatus
  invitedBy: string | null
  expiresAt: string
  createdAt: string
}

/** The shape createInvite hands back on success: the invite plus the ready-to-share accept link. */
export interface CreatedInvite {
  invite: SpaceInvite
  /** The absolute accept link. The invite is emailed too; this is the share-by-hand backup. */
  acceptUrl: string
}

/** A person the team picker can offer: PUBLIC identity, and nothing else.
 *
 *  The absence of an email field here is the feature, not an omission. `searchTeamCandidates`
 *  returns these, and if the shape carried an address then a team-invite box would double as an
 *  email lookup for any Space owner against any member, by handle. `inviteByProfile` resolves the
 *  address server-side from the id instead, so it never crosses the boundary. Do not add one. */
export interface TeamCandidate {
  id: string
  displayName: string | null
  handle: string | null
  avatarUrl: string | null
}

/** How a team list names the person invited. Pure. */
export function inviteeLabel(invite: Pick<SpaceInvite, 'email' | 'invitee'>): string {
  const { name = null, handle = null } = invite.invitee ?? {}
  if (name) return handle ? `${name} (@${handle})` : name
  return handle ? `@${handle}` : invite.email ?? 'Member'
}

/** The absolute accept link for a token. Built off SITE_URL (lib/site.ts) so it is correct in every
 *  environment. Pure. */
export function inviteAcceptUrl(token: string): string {
  return `${SITE_URL}/spaces/invite/${encodeURIComponent(token)}`
}
