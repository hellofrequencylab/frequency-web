'use server'

// THE LAUNCH ACTIONS THE MEMBERS SHELL CALLS (VLS-08, LIVE-1915): the header's launch box (minimise, the two-step
// stop, the two-step hide of Finish setup) and the right rail's photo "Skip for now". Both sit in the (main)
// layout, so this file is reachable from that layout and every function under it carries whatever this file
// imports (HYG-245). That is why these are apart from ./actions.ts: that file imports the code that makes a Space
// and publishes its starter website, which pulls in the whole website block registry.
//
// KEEP THIS FILE LIGHT. It may import the launch store, the gate, the events writer and the hide IO. It must never
// import ./actions.ts, ./spotlight-io.ts, ./review-io.ts, or anything else that reaches lib/spaces/provision.ts.
// The gates are the same as in ./actions.ts: the launch is switched on and the caller is signed in (./gate.ts).

import { redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { launchSystemEnabled } from './enabled'
import { recordLaunchEvent } from './events'
import { GONE, OFF, RETRY, SIGN_IN, mine } from './gate'
import { askHideSetup, confirmHideSetup } from './setup-hidden-io'
import * as store from './store'

export async function setMinimizedAction(minimized: boolean): Promise<ActionResult> {
  const who = await mine()
  if ('error' in who) return fail(who.error)
  return (await store.setMinimized(who.launch, minimized === true)) ? ok() : fail(RETRY)
}

/** Cancel, call one. The launch stays active until the second call carries the typed word. */
export async function requestCancelAction(): Promise<ActionResult> {
  const who = await mine()
  if ('error' in who) return fail(who.error)
  return (await store.requestCancel(who.launch)) ? ok() : fail(RETRY)
}

/** Cancel, call two: the typed word, inside the window. */
export async function confirmCancelAction(typed: string): Promise<ActionResult> {
  const who = await mine()
  if ('error' in who) return fail(who.error)
  const res = await store.confirmCancel(who.launch, typed)
  if (res.ok) {
    await recordLaunchEvent(who.profileId, { type: 'launch_cancelled', launchId: who.launch.id })
    return ok()
  }
  if (res.reason === 'wrong_word') return fail('Type STOP to end your launch.')
  if (res.reason === 'expired' || res.reason === 'not_requested') return fail('Ask to stop again, then type STOP.')
  return fail(GONE)
}

/** Hiding Finish setup, call one. Nothing is hidden yet: the server stamps the ask. */
export async function askHideSetupAction(): Promise<ActionResult> {
  if (!launchSystemEnabled()) return fail(OFF)
  const profileId = await getMyProfileId()
  if (!profileId) return fail(SIGN_IN)
  return (await askHideSetup(profileId)) ? ok() : fail(RETRY)
}

/** Hiding Finish setup, call two: only counts when call one came in the last ten minutes. */
export async function confirmHideSetupAction(): Promise<ActionResult> {
  if (!launchSystemEnabled()) return fail(OFF)
  const profileId = await getMyProfileId()
  if (!profileId) return fail(SIGN_IN)
  return (await confirmHideSetup(profileId)) ? ok() : fail('Ask to hide it again first, then confirm.')
}

/** The "Skip for now" button on a photo item. A plain form post: it remembers the skip on the launch and lands back on
 *  the one launch page, where the photo stays on the list with an easy way to add one later. Never a gate. */
export async function skipPhotoFormAction(formData: FormData): Promise<void> {
  if (!launchSystemEnabled()) redirect('/')
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in')
  const launch = await store.getActiveLaunch(profileId)
  if (launch) await store.skipPhotoItem(launch, String(formData.get('item') ?? ''))
  redirect('/launch')
}
