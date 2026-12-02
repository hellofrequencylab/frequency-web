// The one place the creator call link lives (LIVE-2651). It opens the free 10-minute "Frequency
// walkthrough" service on the Daniel Tyack Space, created 2026-12-01, so a creator lands on that
// walkthrough and not on the Space's other services. Owner ruling 2026-12-01: every claimed event's
// next step is this call. Owner ruling 2026-12-02 (LIVE-2841): it is offered as a free 10-minute
// walkthrough with the Frequency team, not a call with one person. Change the service here, nowhere else.

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

export const CREATOR_CALL_SPACE_SLUG = 'danieltyack'
export const CREATOR_CALL_SERVICE_ID = '480bf0fe-4b07-4ab2-9644-5841c05ddfe4'
/** The call's path on the site, for a caller that builds its own origin (the operator emails). */
export const CREATOR_CALL_PATH = `/spaces/${CREATOR_CALL_SPACE_SLUG}/book?service=${CREATOR_CALL_SERVICE_ID}`
export const CREATOR_CALL_URL = `${APP_URL}${CREATOR_CALL_PATH}`
export const CREATOR_CALL_LABEL = 'Book a free 10-minute walkthrough'
