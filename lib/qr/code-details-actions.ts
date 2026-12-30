'use server'

// THE CLIENT-CALLABLE SERVER ACTIONS for one code's details (components/qr/code-tools.tsx). A thin seam,
// like lib/qr/space-codes-actions.ts: who may read or change a code, and the reads and the write
// themselves, live in lib/qr/space-codes.ts. This file holds no database client.

import {
  scheduleCodeSwitch, clearCodeSwitch,
  readCodeDetails as readCodeDetailsImpl,
  retargetSpaceCode as retargetSpaceCodeImpl,
  type CodeDetails as Details,
} from '@/lib/qr/space-codes'
import { type ActionResult } from '@/lib/action-result'

export type CodeDetails = Details

/** Links, live state and scan and tap totals for a code the caller owns or manages today. */
export async function readCodeDetails(id: string): Promise<ActionResult<CodeDetails>> {
  return readCodeDetailsImpl(id)
}

/** Change a plain Space redirect's destination. The printed link, owner and scan history never change. */
export async function retargetSpaceCode(id: string, target: string, version: string): Promise<ActionResult> {
  return retargetSpaceCodeImpl(id, target, version)
}

export async function scheduleDestination(id:string, version:string, target:string, at:string) {
  return scheduleCodeSwitch(id,version,target,at)
}

export async function clearDestinationSchedule(id:string, version:string) {
  return clearCodeSwitch(id,version)
}
