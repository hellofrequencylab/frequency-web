// THE GATE EVERY CLIENT-CALLABLE LAUNCH ACTION PASSES (VLS-08): the launch is switched on, the caller is signed
// in, and they have a launch in progress. One copy, read by both action files (./actions.ts and ./shell-actions.ts),
// so the two cannot drift. Not a 'use server' module: nothing here is callable from a browser. Server-only.
//
// Keep this file light. The members shell reaches it through ./shell-actions.ts, so whatever it
// imports is carried by every function under the (main) layout (HYG-245).

import { getMyProfileId } from '@/lib/auth'
import { launchSystemEnabled } from './enabled'
import type { LaunchSnapshot } from './state'
import * as store from './store'

export const OFF = 'The launch is not open yet.'
export const SIGN_IN = 'Sign in to keep going.'
export const GONE = 'There is no launch in progress.'
export const RETRY = 'We could not save that. Try again.'

export async function mine(): Promise<{ profileId: string; launch: LaunchSnapshot } | { error: string }> {
  if (!launchSystemEnabled()) return { error: OFF }
  const profileId = await getMyProfileId()
  if (!profileId) return { error: SIGN_IN }
  const launch = await store.getActiveLaunch(profileId)
  return launch ? { profileId, launch } : { error: GONE }
}
