/** The most members each kind of Circle may hold, as the circles_cap_check constraint enforces it
 *  (supabase/migrations/20270346029700_retire_space_circle_column.sql). Client-safe, so a form asks
 *  for the same number the server will accept. */
const CIRCLE_CAP_BY_TYPE = { 'in-person': 50, online: 100 } as const

export function circleCapCeiling(type: string | null | undefined): number {
  return type === 'online' ? CIRCLE_CAP_BY_TYPE.online : CIRCLE_CAP_BY_TYPE['in-person']
}

export const CIRCLE_CAP_NOTE = `An in-person Circle holds up to ${CIRCLE_CAP_BY_TYPE['in-person']} people and an online one up to ${CIRCLE_CAP_BY_TYPE.online}. Pick a lower number.`
