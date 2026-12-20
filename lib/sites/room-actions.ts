'use server'

import { runRoomRequest } from './room-reservations'

// authz-delegated: runRoomRequest resolves the caller, published site and capabilities on each request.
export async function roomRequest(input: unknown, publicView = false) {
  try {
    return await runRoomRequest(input, publicView === true)
  } catch {
    return { error: 'Connection interrupted. Check your reservations before trying again.' }
  }
}
