// WHO FOUNDER OUTREACH IS FOR (owner rulings 2026-12-09, thread "Send today's paused outreach emails").
//
//   1. "I don't want to send to breweries / bars, or anything with alcohol energy." A brewery, bar, pub,
//      taproom, winery, cidery, meadery, distillery, bottle shop or liquor store never gets a founder note. Hard rule:
//      the enroll queue leaves them out and the drip runner stops any that got in another way.
//   2. "Focus on places that regulate or boost the nervous system", then "Any community places where people
//      gather for events are boosts. I want regular people from bookstores, theaters, museums and event spaces."
//      Founder outreach to people we have not met goes to yoga, breathwork, sound, meditation, somatic and movement
//      work, wellness, spiritual centers, nature, AND community gathering places (bookstores, theaters, museums, art
//      centers, game stores, event spaces, open mics). A Deal with none of those signals (a realtor, a bike shop, a
//      seafood market) is left out of the queue. A person Daniel met in person (the 'met' sequence) is not screened.
//
//   3. "Avoid religious institutions and alcohol sales", refined the same morning: "Only formal religions are out.
//      Spirituality is encouraged", "keep any Abrahamic traditions out" and "RISE is exactly our market. We just
//      don't want dogmatic / judgemental religions", and "Ideas of Yoga and Indian Tradition are celebrated while
//      being a strict Hindu is avoided". The line is dogma, in any tradition: a Hindu temple, mandir or ISKCON
//      temple is out the same way. A church, Christian ministry, Hindu temple,
//      synagogue or Jewish congregation, mosque or Islamic center never gets a founder note. Spiritual centers,
//      meditation and yoga fellowships (Self-Realization Fellowship), New Thought communities (Centers for Spiritual
//      Living, RISE Spiritual Center), Buddhist and Hindu groups are the market. Only the Deal's own names and address are read for this, not
//      its notes, so a teacher whose class happens to be held at a church is still in.
//
// Pure, word based, no IO. It reads the names and notes we already hold, so a miss is fixed by a word here.

// "Brewer" is a surname (Mark Brewer runs a spiritual center), so brew never matches when it is followed by "er" and a
// word end. Words often run together in an address ("southobrewingco", "ramonaranchwines"), so most terms are not
// fenced on the left.
const ALCOHOL =
  /(brew(?!er\b)|beer|ale ?house|\bbars?\b|saloon|\bpubs?\b|tap ?room|tap ?house|hop ?stop|winer(y|ies)|\bwine|wines\b|vineyards?|cellars\b|tasting ?room|cider|mead\b|meadery|distill|\bspirits co|liquor|cocktail|speakeasy|tavern|pour ?house|bottle ?shop)/i

const FOCUS =
  /(yoga|pilates|breath|sound ?(bath|healing|meditation|journey)|sound\b|meditat|mindful|somatic|movement|ecstatic|dance|tai ?chi|qi ?gong|qigong|reiki|healing|healer|wellness|well-being|wellbeing|massage|bodywork|acupunct|sauna|cold ?plunge|float|spa\b|retreat|sanctuary|spiritual|fellowship|kirtan|bhakti|satsang|buddhis|zen\b|dharma|nature|hike|hiking|trail|garden|farm|lagoon|conservancy|forest|beach clean|surf|climb|run club|walking|nervous system|vagus|music therapy|therapy|breathe|holistic|herbal|ayurved|doula|moms?\b|mama|nurture|books?|library|theat(er|re)|playhouse|cinema|film|museum|gallery|galleries|\barts?\b|arts\b|artist|studio|creative|craft|maker|music|concert|open mic|choir|band|bluegrass|folk|games?|gaming|comics|event|venue|community|gather|club|society|association|circle|collective|center|centre|hall|workshop|class(es)?|meetup|school)/i

const DOGMATIC =
  /(church|chapel|cathedral|parish|diocese|ministr(y|ies)|christian|catholic|baptist|methodist|lutheran|presbyterian|episcopal|evangelical|pentecostal|calvary|bible|gospel|saints|synagogue|shul\b|chabad|jewish|hebrew|torah|temple (beth|emanu|israel|sinai|solel)|beth (am|el|israel)|congregation (beth|b'nai|shir)|mosque|masjid|islamic|muslim|hindu temple|mandir|iskcon|hare krishna|gurdwara)/i

function text(parts: readonly (string | null | undefined)[]): string {
  return parts.filter((p): p is string => typeof p === 'string' && p.trim() !== '').join(' · ')
}

/** True when anything we know about them (name, title, address, notes) reads as an alcohol place. Pure. */
export function isAlcoholVenue(parts: readonly (string | null | undefined)[]): boolean {
  return ALCOHOL.test(text(parts))
}

/** True when anything we know about them reads as a place that regulates or boosts the nervous system. Pure. */
export function fitsNervousSystemFocus(parts: readonly (string | null | undefined)[]): boolean {
  return FOCUS.test(text(parts))
}

/** True when the Deal's own names or address read as a dogmatic religious institution (a church, synagogue, mosque or temple). Pass names, never notes. Pure. */
export function isReligiousInstitution(parts: readonly (string | null | undefined)[]): boolean {
  return DOGMATIC.test(text(parts))
}
