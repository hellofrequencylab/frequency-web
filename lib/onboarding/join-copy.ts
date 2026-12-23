/** What a member reads when finishing their profile failed (LIVE-4670). A thrown message is blanked out in production,
 *  so the action answers with this, and the page falls back to it when nothing answers. */
export const NOT_FINISHED = 'We could not save your profile just now. Everything you entered is still here, so try again in a moment.'
