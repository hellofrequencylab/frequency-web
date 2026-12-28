// EMAIL-203: the pure half of Frequency's subscriber series in the Email app. Client safe.

import type { SequenceStatus } from '@/lib/spaces/email-sequences-core'

/** A series' id in the app's Sequences: kept apart from a Space sequence's id, so one address reads both. */
export const NURTURE_ID_PREFIX = 'nurture-'

/** The series id inside an app sequence id, or null when it is a Space sequence. */
export function nurtureIdOf(appId: string): string | null {
  if (!appId.startsWith(NURTURE_ID_PREFIX)) return null
  const id = appId.slice(NURTURE_ID_PREFIX.length)
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null
}

export interface NurtureStepView {
  id: string
  order: number
  delayHours: number
  subject: string
  body: string
  enabled: boolean
  designed: boolean
}

export interface NurtureView {
  id: string
  name: string
  who: string
  enabled: boolean
  status: SequenceStatus
  inIt: number
  done: number
  steps: NurtureStepView[]
}
