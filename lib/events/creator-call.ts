// The one place the creator call link lives (LIVE-2651). It opens the free 10-minute "Frequency
// walkthrough" service (first on the Daniel Tyack Space, now on Frequency, see below), so a creator lands on that
// walkthrough and not on the Space's other services. Owner ruling 2026-12-01: every claimed event's
// next step is this call. Owner ruling 2026-12-02 (LIVE-2841): it is offered as a free 10-minute
// walkthrough with the Frequency team, not a call with one person. Change the service here, nowhere else.

// MOVED TO FREQUENCY (LIVE-2849, owner 2026-12-02): "I want them through Frequency but feature both Daniel Tyack
// and Feargal Walsh as a rep they can book with." The walkthrough is now a service on the Frequency Space, taken by
// turns by its reps (space_service_type_hosts), and the booker picks Any available or one rep by name. The old
// service on the Daniel Tyack Space stays for links already sent.

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

export const CREATOR_CALL_SPACE_SLUG = 'frequency'
export const CREATOR_CALL_SERVICE_ID = 'e04a1d31-8a90-4d71-a68e-7deaf7f313af'
/** The call's path on the site, for a caller that builds its own origin (the operator emails). THE WALKTHROUGH PAGE
 *  (owner 2026-12-02): Daniel's own booking page on the site chrome, not a Space's Book tab, which read as an empty
 *  member profile. Same service and engine underneath; the old Space Book links redirect here. */
export const CREATOR_CALL_PATH = '/walkthrough'
export const CREATOR_CALL_URL = `${APP_URL}${CREATOR_CALL_PATH}`
export const CREATOR_CALL_LABEL = 'Book a free 10-minute walkthrough'
