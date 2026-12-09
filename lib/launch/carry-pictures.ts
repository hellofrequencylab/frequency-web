// THE BUILDER'S PICTURES ON THE NEW SPACE (LIVE-3346). The builder on /launch-your-business lets a visitor pick a cover
// from their kit's photos, or bring their own cover, logo and host photo. The hold only carries the CHOICE
// (lib/launch/carry.ts: a slot like `s1`, or `up` for their own file). This file turns a kit slot into the photo it
// stood for, as an absolute URL the Space can keep as its cover. Their own files ride a different road: they wait in
// the browser (lib/create-space/uploads.ts) and are sent once the Space exists (components/launch/carried-pictures.tsx).
// PURE: no database, no request.

import { isPreviewKit, kitImagery } from '@/lib/create-space/preview-site'
import { holdFor } from '@/lib/create-space/handoff'
import type { BuilderDraft } from '@/lib/create-space/builder'
import { readCarry, type LaunchCarry } from './carry'

/** The kit photo a carried cover slot names, as an absolute URL on `origin`, or null when the choice is their own
 *  upload, missing, or not one of the kit's photos. */
export function carriedCoverUrl(carry: Pick<LaunchCarry, 'theme' | 'accent' | 'cover'>, origin: string): string | null {
  const slot = /^s(\d)$/.exec(carry.cover ?? '')
  if (!slot || !carry.theme || !isPreviewKit(carry.theme)) return null
  const accentAt = carry.accent !== undefined && /^\d{1,2}$/.test(carry.accent) ? Number(carry.accent) : undefined
  const src = kitImagery(carry.theme, accentAt).covers[Number(slot[1])]
  if (!src) return null
  if (/^https:\/\//.test(src)) return src
  if (!src.startsWith('/')) return null
  return `${origin.replace(/\/$/, '')}${src}`
}

/** Which of their own pictures the visitor chose to use, by the upload kind the browser keeps them under. */
export function carriedUploadKinds(carry: Pick<LaunchCarry, 'cover' | 'logo' | 'profile'>): ('cover' | 'logo' | 'profile')[] {
  return (['cover', 'logo', 'profile'] as const).filter((k) => carry[k] === 'up')
}

/** The upload kinds a launch's saved builder draft chose (`up`), once the launch has made its Space. Empty otherwise. */
export function launchUploadKinds(launch: { spaceId?: string | null; resume?: { draft: BuilderDraft | null } | null }): ('cover' | 'logo' | 'profile')[] {
  const draft = launch.spaceId ? launch.resume?.draft : null
  return draft && draft.name.trim() ? carriedUploadKinds(readCarry(holdFor(draft).answers.spotlight)) : []
}
