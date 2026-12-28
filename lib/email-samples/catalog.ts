// THE STOCK EMAIL CATALOG (EMAIL-026). One list of every stock template Frequency sends, each rendered with
// fixture data to a send-ready payload, so the whole set can be read in one place, pinned by one test
// (lib/email-samples/catalog.test.ts) and mailed to an inbox in one command (scripts/email-samples.mjs,
// the owner's 2026-10-19 ask: "send every stock template to danieltyack@gmail.com").
//
// A spec either returns the payload (a pure builder) or calls the real sender, whose enqueueEmail the test
// intercepts (the outbox is mocked there), so a transactional sender's own subject, html and text are what
// ships as the sample. Nothing here is imported by app code: it is a reading of the senders, not a path.
// Voice canon: fixture copy carries no em dashes.

import type { EmailPayload } from '@/lib/email'
import {
  buildBookingFollowUpEmail,
  buildBookingReminderEmail,
  buildDirectMessageEmail,
  buildHousingMatchEmail,
  buildHubTagEmail,
  buildThreadReplyEmail,
  buildHuntFinishedEmail,
  buildPlanShareEmail,
  buildTimeVoteInviteEmail,
  buildTimeConfirmedEmail,
  sendBookingCancelledEmail,
  sendBookingConfirmationEmail,
  sendDispatchNotificationEmail,
  sendEventCancelledEmail, sendEventDateChangedEmail, sendEventReinstatedEmail, sendEventRequestDeclinedEmail,
  sendEventClaimInviteEmail,
  sendEventClaimedReceiptEmail,
  sendFounderWelcomeEmail,
  sendEventReminderEmail,
  sendEventRsvpConfirmationEmail,
  sendEventUpdateEmail,
  sendGuestBookingConfirmEmail,
  sendBookingRequestOwnerEmail,
  sendGuestEventCancelledEmail,
  sendGuestEventReminderEmail,
  sendGuestEventUpdateEmail,
  sendGuestRsvpConfirmationEmail,
  sendGuestTicketEmail,
  sendInviteEmail,
  sendMadeItEmail,
  sendEventReplayEmail,
  sendCoursePreviewEmail,
  sendCredentialEmail,
  sendMemberTicketEmail,
  sendOptinConfirmEmail,
  sendOptinWelcomeEmail,
  sendOutreachNoteEmail,
  sendScanIntroEmail,
  sendSignupRecoveryEmail,
  sendSpaceFollowerEventReminderEmail,
  sendThisWeekEmail,
  sendWeeklyDigestEmail,
  sendWelcomeEmail,
} from '@/lib/email'
import { receiptHtml, receiptText, type ReceiptContent } from '@/lib/billing/receipt-email'
// EMAIL-027: the stock emails built outside lib/email.ts, each through its exported builder.
import { buildContactLeadEmail } from '@/lib/crm/lead-notify'
import { buildLeadMagnetResourceEmail } from '@/lib/crm/lead-magnet-resource-email'
import { buildContactAckEmail } from '@/lib/crm/contact-ack-email'
import { buildReservationEmail } from '@/lib/fifth-seat/reservation-email'
import { promotedSeatHtml, promotedSeatText, PROMOTED_SEAT_LINE } from '@/lib/events/waitlist-notify'
import { briefHtml, briefText, ownerBriefEmailHtml } from '@/lib/ai/vera/owner-brief'
import type { TodayCard } from '@/lib/ai/vera/today'
import { buildRenewalNoticeEmail } from '@/lib/billing/renewal-notice-email'
import { buildTrialEndingEmail } from '@/lib/billing/trial-ending-email'
import { buildPlanPaymentFailedEmail } from '@/lib/billing/plan-payment-failed'
import { saleEmailHtml, saleEmailText } from '@/lib/billing/ticket-sale-notify'
import { tipEmailHtml, tipEmailText } from '@/lib/billing/tips-notify'
import { shippedNoticeContent } from '@/lib/commerce/shipped-notice'
import { actorEmailMessage } from '@/lib/automations'
import { compileEmailDoc, plainTextEmail } from '@/lib/email-studio/shell'
import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import { DEFAULT_EMAIL_COLORS } from '@/lib/email-studio/render'
import { renderCampaignHtml } from '@/lib/spaces/campaign-html'
import { renderReplyEmail, renderCoalescedEmail, bodyToHtml } from '@/lib/comms/email-template'
import { conversationFrom } from '@/lib/comms/from-address'
import { spaceFromLine } from '@/lib/spaces/email'
import { envString } from '@/lib/env/string'
import { designerKitDatesEmail, designerKitNoteEmail, designerKitReceiptEmail, designerKitWelcomeEmail, type DesignerKitEmailBrand } from '@/lib/theme/designer-kit-email'
import { networkKitDatesEmail, networkKitNoteEmail, networkKitReceiptEmail, networkKitWelcomeEmail, type NetworkKitEmailBrand } from '@/lib/theme/network-kit-email'
import { templeKitDatesEmail, templeKitNoteEmail, templeKitReceiptEmail, templeKitWelcomeEmail, type TempleKitEmailBrand } from '@/lib/theme/temple-kit-email'
import { nocturneKitDatesEmail, nocturneKitNoteEmail, nocturneKitReceiptEmail, nocturneKitWelcomeEmail, type NocturneKitEmailBrand } from '@/lib/theme/nocturne-kit-email'
import { SERVICES_SURFACE } from '@/lib/theme/services'
import { SERVICES_EMAIL_TYPES, servicesKitEmail, type ServicesKitEmailBrand } from '@/lib/theme/services-kit-email'
import { CYBERWITCH_SURFACE } from '@/lib/theme/cyberwitch'
import { CYBERWITCH_EMAIL_TYPES, cyberwitchKitEmail, type CyberWitchKitEmailBrand } from '@/lib/theme/cyberwitch-kit-email'
import { MINDLESS_SURFACE } from '@/lib/theme/mindless'
import { MINDLESS_EMAIL_TYPES, mindlessKitEmail, type MindlessKitEmailBrand } from '@/lib/theme/mindless-kit-email'
import { COPPER_ARMORY_EMAIL_TYPES, copperArmoryKitEmail, type CopperArmoryEmailBrand } from '@/lib/theme/copper-armory-kit-email'
import { ALLOY_EMAIL_TYPES, alloyKitEmail, type AlloyEmailBrand } from '@/lib/theme/alloy-kit-email'
import { MELD_EMAIL_TYPES, meldKitEmail, type MeldEmailBrand } from '@/lib/theme/meld-kit-email'
import { COWORK_EMAIL_TYPES, coworkKitEmail, type CoworkEmailBrand } from '@/lib/theme/cowork-kit-email'
import { HOF_EMAIL_TYPES, hofKitEmail, type HofEmailBrand } from '@/lib/theme/hearts-on-fire-kit-email'
import { CT_EMAIL_TYPES, celestialTableKitEmail, type CtEmailBrand } from '@/lib/theme/celestial-table-kit-email'
import { CELESTIAL_EMAIL_TYPES, celestialKitEmail, type CelestialEmailBrand } from '@/lib/theme/celestial-kit-email'
import { SHEAR_EMAIL_TYPES, shearKitEmail, type ShearEmailBrand, type ShearEmailFacts } from '@/lib/theme/shear-kit-email'
import { BOUTIQUE_EMAIL_TYPES, boutiqueKitEmail, type BoutiqueEmailBrand, type BoutiqueEmailFacts } from '@/lib/theme/boutique-kit-email'
import QRCode from 'qrcode'
import { TRAVEL_EMAIL_TYPES, travelKitEmail, type TravelEmailBrand } from '@/lib/theme/travel-kit-email'
import { NEW_WORLD_EMAIL_TIDE, NEW_WORLD_EMAIL_TYPES, newWorldKitEmail, newWorldKitEmailFrom } from '@/lib/theme/new-world-kit-email'
import { newWorldKitSpotlightContent } from '@/lib/spotlight/new-world-kit-content'
import { houseKitDatesEmail, houseKitNoteEmail, houseKitReceiptEmail, houseKitWelcomeEmail, type HouseKitEmailBrand, type HouseKitEmailTheme } from '@/lib/theme/house-kit-email'
import { freeHumanDatesEmail, freeHumanNoteEmail, freeHumanReceiptEmail, freeHumanWelcomeEmail, type FreeHumanEmailBrand } from '@/lib/theme/free-human-email'
import type { EntityLayout } from '@/lib/entity-blocks/layout'
import { sampleDates } from '@/lib/spotlight/sample-dates'

/** Who the email comes from in production, so a sample lands with the real From header:
 *  - `system`: the platform sender, EMAIL_FROM (`Frequency <noreply@send.frequencylocal.com>`).
 *  - `space-campaign`: a Space's campaign or drip. The Space's name masks the shared verified address
 *    (lib/spaces/email.ts spaceFromLine); a paid Space with a verified domain sends from its own identity
 *    instead (resolveSpaceEmailDefaultIdentity), which no fixture can show.
 *  - `space-conversation`: a Space's CRM reply. The Space's name over the conversational address
 *    (lib/comms/from-address.ts conversationFrom, EMAIL_CONVERSATION_FROM), or the Space's verified inbox
 *    address `hello@<slug>.<root>` when it has one. */
type SampleSender = 'system' | 'space-campaign' | 'space-conversation'

export interface SampleSpec {
  /** Stable id, also the filename stem when the catalog is written out. */
  id: string
  /** The family the template belongs to, for the index and the sample subject. */
  group: 'Welcome and sign-up' | 'Events' | 'Tickets and bookings' | 'Digests' | 'Money' | 'Spaces and campaigns' | 'Conversations' | 'Community' | 'Owner notices'
  /** Which production sender the template goes out as (default `system`). */
  sender?: SampleSender
  /** Returns the payload, or calls a sender whose enqueueEmail the test captures (then returns nothing). */
  run: () => Promise<EmailPayload | void> | EmailPayload | void
}

const SAMPLE_SPACE_NAME = 'North Light Yoga'

/** The production From header for a sample, from the same helpers the senders use. */
export function sampleFrom(sender: SampleSender = 'system'): string {
  const platform = envString('EMAIL_FROM', 'Frequency <noreply@send.frequencylocal.com>')
  if (sender === 'space-campaign') return spaceFromLine(SAMPLE_SPACE_NAME, platform)
  if (sender === 'space-conversation') return conversationFrom(SAMPLE_SPACE_NAME, { via: false })
  return platform
}

const SITE = 'https://frequencylocal.com'
const TO = 'sample@frequencylocal.com'
const PROFILE = '00000000-0000-4000-8000-000000000001'
const EVENT_URL = `${SITE}/events/sunrise-sound-bath`
const WHEN = 'Saturday, November 7, 9:00 AM PT'
const WHEN_LABEL = 'tomorrow at 9:00 AM'

const ORDER_RECEIPT: ReceiptContent = {
  greetingName: 'Maya',
  lead: 'Your order from North Light Yoga is paid, $45 in total.',
  lines: [
    { label: 'Order', value: '5 class pass' },
    { label: 'Total', value: '$45' },
    { label: 'Seller', value: 'North Light Yoga' },
    { label: 'Date', value: 'October 19, 2026' },
  ],
  closing: ['North Light Yoga can see the order now and will send it on.', 'My orders keeps every purchase you make on Frequency, with the seller and the total.'],
  actionLabel: 'See my orders',
  actionUrl: `${SITE}/orders`,
}

const DONATION_RECEIPT: ReceiptContent = {
  greetingName: null,
  lead: 'Thank you for giving $25 to Tidepool Trust.',
  lines: [{ label: 'Amount', value: '$25' }, { label: 'Date', value: 'October 19, 2026' }],
  closing: ['Keep this email for your records.'],
  madeWith: { label: 'Made with Frequency', url: SITE },
}

/** A block email that places one of every palette block, including the three data cards (EMAIL-025). */
const SHOWCASE_LAYOUT: EntityLayout = {
  rows: [
    { id: 'r0', columns: 1, cells: [['photoHero']] },
    { id: 'r1', columns: 1, cells: [['displayHeading']] },
    { id: 'r2', columns: 1, cells: [['prose']] },
    { id: 'r3', columns: 1, cells: [['eventCard']] },
    { id: 'r4', columns: 1, cells: [['circleCard']] },
    { id: 'r5', columns: 1, cells: [['productCard']] },
    { id: 'r6', columns: 1, cells: [['editorial']] },
    { id: 'r7', columns: 1, cells: [['cardGrid']] },
    { id: 'r8', columns: 1, cells: [['callout']] },
    { id: 'r9', columns: 1, cells: [['quote']] },
    { id: 'r10', columns: 1, cells: [['divider']] },
    { id: 'r11', columns: 1, cells: [['heading']] },
    { id: 'r12', columns: 1, cells: [['text']] },
    { id: 'r13', columns: 1, cells: [['image']] },
    { id: 'r14', columns: 1, cells: [['button']] },
  ],
  content: {
    photoHero: { eyebrow: 'This month at North Light', title: 'The season turns, and so does the schedule', subtitle: 'Sunrise sessions are back, three mornings a week.', image: `${SITE}/og/default.png`, alt: 'A sunrise over the water' },
    displayHeading: { text: 'Hello, neighbor' },
    prose: { text: 'Here is what is happening around the studio this month. Every block below is one the editor offers, so you can see how a full email reads.' },
    eventCard: { event: { id: 'sample-event' }, title: 'Sunrise sound bath', when: WHEN, where: 'Moonlight Beach, Encinitas', image: `${SITE}/og/default.png`, url: EVENT_URL, ctaLabel: 'RSVP' },
    circleCard: { circle: { id: 'sample-circle' }, title: 'Dawn swimmers', blurb: 'We swim at first light, every week, rain or shine, and then coffee after on the sand.', url: `${SITE}/circles/dawn-swimmers`, ctaLabel: 'Join the circle' },
    productCard: { product: { id: 'sample-product' }, title: 'Cedar candle', price: '$24', image: `${SITE}/og/default.png`, url: `${SITE}/market/sample-product`, ctaLabel: 'Shop this' },
    editorial: { eyebrow: 'From the host', title: 'Why we start at dawn', body: 'The water is glass, the beach is empty, and the day has not asked anything of you yet. That is the whole idea.' },
    cardGrid: { eyebrow: 'Coming up', title: 'Three ways in', cards: [{ title: 'Beginner mornings', text: 'Tuesdays, no gear needed.' }, { title: 'Open water', text: 'Saturdays for the steady swimmers.' }] },
    callout: { title: 'Bring a friend in November', body: 'First visit is on us. Forward this and they can RSVP straight from the card.', buttonLabel: 'Share the invite', buttonUrl: EVENT_URL },
    quote: { text: 'I came for the swim and stayed for the people.', by: 'Jordan, member since spring' },
    divider: {},
    heading: { text: 'One more thing' },
    text: { text: 'Reply to this email and it lands in the studio inbox. A real person reads it.' },
    image: { src: `${SITE}/og/default.png`, alt: 'The studio at first light' },
    button: { label: 'See the full calendar', url: `${SITE}/spaces/north-light/events` },
  },
}

const SPACE_BRAND = {
  wordmark: 'North Light Yoga',
  address: 'North Light Yoga, 123 Coast Hwy, Encinitas, CA 92024',
  colors: { ...DEFAULT_EMAIL_COLORS },
}

const REPLY_BRAND = { name: 'North Light Yoga', logoUrl: null, accent: null, url: `${SITE}/spaces/north-light` }

const UNSUB = `${SITE}/unsubscribe/t`

/** Two Today cards for the owner brief: the fields the brief prints, with the scoring fields it ignores stubbed. */
const BRIEF_CARDS: TodayCard[] = [
  { contactId: 'c1', subjectProfileId: PROFILE, name: 'Maya', context: 'At risk', whyNow: 'Three swims in a row, then nothing for a month.', actionDraft: 'Send a two-line note asking if Tuesday still works.', playbookId: 'win-back', playbookName: 'Win back · Suggest', autonomyTier: 'suggest', score: 0.8, confidence: 'high', topSignals: ['No visit in 31 days'] } as unknown as TodayCard,
  { contactId: 'c2', subjectProfileId: null, name: 'Jon', context: 'New', whyNow: 'Signed up on Friday and has not picked a circle.', actionDraft: 'Point him at the beginner mornings.', playbookId: 'welcome', playbookName: 'Welcome · Suggest', autonomyTier: 'suggest', score: 0.6, confidence: 'medium', topSignals: ['Joined 3 days ago'] } as unknown as TodayCard,
]

/** The Network Theme Kit's four emails (EMAIL-026 follows the theme): one fixture Space in the default Marigold scheme. */
const NETWORK_BRAND: NetworkKitEmailBrand = {
  profile: 'general',
  spaceName: 'Table Nine',
  mastheadNote: 'Meetups · Members',
  postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://tablenine.example',
  siteLabel: 'tablenine.example',
  unsubscribeUrl: `${SITE}/unsubscribe/s`,
  manageUrl: `${SITE}/manage-emails`,
}
const NETWORK_DATES_ON = sampleDates([0, 6, 14])
const NETWORK_DATES = [
  { lead: `${NETWORK_DATES_ON[0]!.mon} ${NETWORK_DATES_ON[0]!.day}`, title: 'Friday coffee', sub: '9:00 AM · The courtyard, Main Street' },
  { lead: `${NETWORK_DATES_ON[1]!.mon} ${NETWORK_DATES_ON[1]!.day}`, title: 'Newcomer table', sub: '6:00 PM · Downtown library' },
  { lead: `${NETWORK_DATES_ON[2]!.mon} ${NETWORK_DATES_ON[2]!.day}`, title: 'Show and tell', sub: '9:00 AM · The courtyard, Main Street' },
]

/** The Designer Theme Kit's four emails (EMAIL-026 follows the theme): one fixture Space in the default Ochre accent. */
const DESIGNER_BRAND: DesignerKitEmailBrand = {
  profile: 'general',
  spaceName: 'Atelier North',
  mastheadNote: 'Design · Interiors · Build',
  postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://ateliernorth.example',
  siteLabel: 'ateliernorth.example',
  unsubscribeUrl: `${SITE}/unsubscribe/s`,
  manageUrl: `${SITE}/manage-emails`,
}
const DESIGNER_DATES_ON = sampleDates([0, 8, 15])
const DESIGNER_DATES = [
  { lead: `${DESIGNER_DATES_ON[0]!.mon} ${DESIGNER_DATES_ON[0]!.day}`, title: 'Open studio', sub: '10:00 AM · The workshop, Mill Street' },
  { lead: `${DESIGNER_DATES_ON[1]!.mon} ${DESIGNER_DATES_ON[1]!.day}`, title: 'Planning a home, an evening talk', sub: '6:30 PM · The gallery room' },
  { lead: `${DESIGNER_DATES_ON[2]!.mon} ${DESIGNER_DATES_ON[2]!.day}`, title: 'Material library morning', sub: '9:30 AM · The workshop, Mill Street' },
]

/** The Temple Theme Kit's four emails (EMAIL-026 follows the theme): one fixture house in the default clay profile. */
const TEMPLE_BRAND: TempleKitEmailBrand = {
  profile: 'general',
  spaceName: 'Olive House',
  mastheadNote: 'Gatherings · Ojai, California',
  postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://olivehouse.example',
  siteLabel: 'olivehouse.example',
  unsubscribeUrl: `${SITE}/unsubscribe/s`,
  manageUrl: `${SITE}/manage-emails`,
}
const TEMPLE_COVER = `${SITE}/sites/temple-kit/photos/photo-02.jpg`
const TEMPLE_DATES = [
  { lead: '20', title: 'New moon sound bath', sub: '7:00 PM · The great room' },
  { lead: '29', title: 'Long table supper', sub: '6:00 PM · The long table, under the olives' },
  { lead: '7', title: 'Breath at the fire circle', sub: '5:00 PM · The fire circle' },
]

/** The Nocturne Theme Kit's four emails (code id midnight): one fixture house in the general kit, the violet. */
const NOCTURNE_BRAND: NocturneKitEmailBrand = {
  profile: 'general',
  spaceName: 'Lantern Hall',
  mastheadNote: 'Evenings · Asheville',
  city: 'Asheville, North Carolina',
  postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://lanternhall.example',
  siteLabel: 'lanternhall.example',
  unsubscribeUrl: `${SITE}/unsubscribe/s`,
  manageUrl: `${SITE}/manage-emails`,
}
const NOCTURNE_COVER = `${SITE}/sites/midnight/photos/nature-grain.jpg`
const NOCTURNE_DATES = [
  { lead: '14', title: 'Full moon listening room', sub: '8:00 PM · The back room · 3 left' },
  { lead: '21', title: 'Candle and breath', sub: '7:30 PM · The hall' },
  { lead: '28', title: 'Late supper and stories', sub: '8:30 PM · The long table' },
]

/** The Free Human Theme Kit's four emails: one fixture studio in the default madder profile. */
const FREE_HUMAN_BRAND: FreeHumanEmailBrand = {
  profile: 'general',
  spaceName: 'Free Human Movement',
  mastheadNote: 'Embody. Create. Rise.',
  postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://freehumanmovement.example',
  siteLabel: 'freehumanmovement.example',
  unsubscribeUrl: `${SITE}/unsubscribe/s`,
  manageUrl: `${SITE}/manage-emails`,
}
/** The Bold, Wildheart, Aiden Tyack and Craftsman kits' four emails. Every default is generic and coaches the owner what to write there. */
const houseKitBrand = (theme: HouseKitEmailTheme): HouseKitEmailBrand => ({
  theme,
  spaceName: 'Your Space name',
  mastheadNote: 'Where you meet · Your city',
  postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://yourspace.example',
  siteLabel: 'yourspace.example',
  unsubscribeUrl: `${SITE}/unsubscribe/s`,
  manageUrl: `${SITE}/manage-emails`,
})
const HOUSE_KIT_COVER: Record<HouseKitEmailTheme, string> = {
  bold: `${SITE}/brand/frequency/photos/boc-fire-night.jpg`,
  wildheart: `${SITE}/brand/wildheart/photos/cacao-circle.jpg`,
  'aiden-tyack': `${SITE}/sites/aiden-tyack/photos/riders-on-coast-road.webp`,
  craftsman: `${SITE}/sites/craftsman/photos/hands-stitching-a-strap.webp`,
  'jack-up-the-vibe': `${SITE}/sites/jack-up-the-vibe/photos/jack-at-his-table-with-forks.webp`,
}
const HOUSE_KIT_DATES = [
  { lead: '14', title: 'Name the gathering', sub: 'Time · Where it happens · How many spots are left' },
  { lead: '21', title: 'The next one', sub: 'Time · Where it happens' },
  { lead: '28', title: 'One more worth the trip', sub: 'Time · Where it happens' },
]
const HOUSE_KIT_QUOTE = { text: 'Paste a real line from someone who came. One or two sentences in their own words.', who: 'Their first name', role: 'What they came to' }
const houseKitSamples = (theme: HouseKitEmailTheme) => {
  const b = houseKitBrand(theme)
  const cover = { coverUrl: HOUSE_KIT_COVER[theme], coverAlt: 'Describe the photo in a few words for people who cannot see it.' }
  const url = 'https://yourspace.example/calendar'
  return [
    { id: `${theme}-kit-note`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...houseKitNoteEmail(b, { subject: 'Say what this note is about in a few words', title: 'Lead with the one thing', em: 'people should feel.', lead: 'Start with what your people are missing, then say what is coming up and why it is worth showing up for. Two or three sentences is plenty.', ctaLabel: 'See what is on', ctaUrl: url, ...cover, feature: { kicker: 'Coming up', title: 'The next few dates', rows: HOUSE_KIT_DATES, ctaLabel: 'See all dates', ctaUrl: url }, quote: HOUSE_KIT_QUOTE }) }) },
    { id: `${theme}-kit-welcome`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...houseKitWelcomeEmail(b, { ...cover, ctaLabel: 'See what is on', ctaUrl: url, steps: [{ title: 'Name the first thing to do', sub: 'Say it in one line: come to a date, book a call, or read one post.' }, { title: 'Name the second', sub: 'Something small that helps a new person feel at home.' }, { title: 'Say hello', sub: 'Reply to this email. It goes to a person, not a robot.' }], quote: HOUSE_KIT_QUOTE }) }) },
    { id: `${theme}-kit-dates`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...houseKitDatesEmail(b, { dates: HOUSE_KIT_DATES, ctaUrl: url }) }) },
    { id: `${theme}-kit-receipt`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...houseKitReceiptEmail(b, { what: 'The name of what they booked', when: 'Day, date · Time', where: 'Where it happens', who: 'One place', whoNote: 'Reserved under their name', paid: 'The price', paidNote: 'Card ending 4242 · Receipt no. 1047', calendarUrl: 'https://yourspace.example/calendar.ics', manageUrl: 'https://yourspace.example/bookings' }) }) },
  ]
}
const SERVICES_BRAND: ServicesKitEmailBrand = {
  name: 'Harbor Home Care', descriptor: 'Home repair & maintenance', owner: 'Alex Rivera', role: 'Owner', city: 'San Diego', phone: '(619) 555-0100',
  accent: { fill: SERVICES_SURFACE.accent.accent, text: SERVICES_SURFACE.accent.text }, register: 'night', postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://harborhomecare.example', siteLabel: 'harborhomecare.example', unsubscribeUrl: `${SITE}/unsubscribe/s`,
}
const CYBERWITCH_BRAND: CyberWitchKitEmailBrand = {
  name: 'Ash & Ember', descriptor: 'Readings, ritual and spellwork', owner: 'Mara Quill', role: 'Reader', city: 'San Diego', phone: '(619) 555-0100',
  accent: { fill: CYBERWITCH_SURFACE.accent.accent, text: CYBERWITCH_SURFACE.accent.text }, postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://ashandember.example', siteLabel: 'ashandember.example', unsubscribeUrl: `${SITE}/unsubscribe/s`,
}
const MINDLESS_BRAND: MindlessKitEmailBrand = {
  name: 'Your Space name', descriptor: 'What you do, in a few words', owner: 'Your name', role: 'Founder', city: 'Your city',
  accent: { fill: MINDLESS_SURFACE.accent.accent, text: MINDLESS_SURFACE.accent.text }, postalLine: PLATFORM_POSTAL_LINE,
  siteUrl: 'https://yourspace.example', siteLabel: 'yourspace.example', unsubscribeUrl: `${SITE}/unsubscribe/s`,
}
// The private Conscious Copper Armory theme's eleven letters in Night and Day (LIVE-3172), for the consciouscopperarmory Space's own mail.
const COPPER_ARMORY_BRAND: CopperArmoryEmailBrand = {
  name: 'Conscious Copper Armory', postalLine: PLATFORM_POSTAL_LINE, siteUrl: 'https://consciouscopperarmory.frequencylocal.com', unsubscribeUrl: `${SITE}/unsubscribe/s`,
}
// Alloy's eleven letters (LIVE-4490, dark only), in Gold, with placeholder words any Space replaces.
const ALLOY_BRAND: AlloyEmailBrand = { name: 'Your Space name', postalLine: PLATFORM_POSTAL_LINE, siteUrl: 'https://yourspace.example', unsubscribeUrl: `${SITE}/unsubscribe/s` }
// The private Meld theme's eleven letters (LIVE-3385), for the meld Space's own mail.
// The private Hearts on Fire theme's eleven letters, for the heart-on-fire Space's own mail.
const HOF_BRAND: HofEmailBrand = { name: 'Hearts on Fire', postalLine: PLATFORM_POSTAL_LINE, siteUrl: 'https://heart-on-fire.frequencylocal.com', unsubscribeUrl: `${SITE}/unsubscribe/s` }
// The private Celestial Table theme's eleven letters, for the celestial-table Space's own mail.
// The public Celestial theme's eleven letters (LIVE-4342), for any Space that wears it: a neutral table, one sample date and receipt.
const CELESTIAL_BRAND: CelestialEmailBrand = { name: 'The Long Table', postalLine: PLATFORM_POSTAL_LINE, siteUrl: 'https://celestial.example', unsubscribeUrl: `${SITE}/unsubscribe/s` }
const CELESTIAL_FACTS: Partial<Record<(typeof CELESTIAL_EMAIL_TYPES)[number], Parameters<typeof celestialKitEmail>[2]>> = {
  'booking-confirmation': { date: '2027-03-20T19:00:00Z', season: 'spring' },
  event: { date: '2027-03-20T19:00:00Z', season: 'spring' },
  receipt: { rows: [{ label: 'One seat', value: 'Spring garden lunch' }, { label: 'Paid', value: '$45' }] },
  inquiry: { quote: 'Can I bring a friend to the next one?' },
}
const CT_BRAND: CtEmailBrand = { name: 'The Celestial Table', postalLine: PLATFORM_POSTAL_LINE, siteUrl: 'https://celestialtable.com', unsubscribeUrl: `${SITE}/unsubscribe/s` }
// The private Shear theme's eleven letters, for the shearkarma Space's own mail. The facts are the design system's own sample record
// (its Email card), handed in the way a send hands them in: the kit itself types no name, date, price or number.
const SHEAR_BRAND: ShearEmailBrand = { name: 'Shear Karma', postalLine: PLATFORM_POSTAL_LINE, address: '2810 Pio Pico Drive, Suite B, Carlsbad, CA 92008', siteUrl: 'https://shearkarma.frequencylocal.com', unsubscribeUrl: `${SITE}/unsubscribe/s`, hours: 'Tue to Sat from 10 · Mon 1 to 6 · Closed Sunday' }
const SHEAR_PHOTO = 'https://frequencylocal.com/sites/shear/photos'
const SHEAR_FACTS: Partial<Record<(typeof SHEAR_EMAIL_TYPES)[number], ShearEmailFacts>> = {
  'booking-confirmation': { date: '2027-01-21T10:00:00Z', rows: [{ label: 'Service', value: 'Scalp Spa', sub: '90 minutes' }, { label: 'With', value: 'Sharla Fagan' }, { label: 'Where', value: 'Suite B', sub: '2810 Pio Pico Dr' }, { label: 'Price', value: '$380' }], secondary: 'Manage or reschedule from your Frequency account.' },
  reminder: { date: '2027-01-21T14:00:00Z', rows: [{ label: 'Service', value: 'Rooting colour', sub: '2 hours' }, { label: 'With', value: 'April Kisselburg' }] },
  welcome: { image: `${SHEAR_PHOTO}/hero-knit-portrait.webp`, rows: [{ label: 'Hours', value: 'Tue to Sat from 10', sub: 'Mon 1 to 6 · Closed Sunday' }, { label: 'Parking', value: 'Free, outside Suite B' }], secondary: 'Or reply with a question. A person reads every one.' },
  'review-request': { quote: 'How did you feel when you walked out?' },
  receipt: { rows: [{ label: 'The Journey', value: '$2,222.00' }, { label: 'Tip', value: '$200.00' }, { label: 'Eco fee', value: '$2.00', sub: 'Funds Green Circle recycling' }], total: ['Paid', '$2,424.00'] },
  post: { image: `${SHEAR_PHOTO}/golden-hour-profile.webp`, kicker: 'From the journal · 4 min read', title: 'Why we went non-toxic in 2011.', lead: 'Fifteen years ago Sharla stopped using ammonia. Here is what changed for our team, our guests and the scalp.' },
  event: { image: `${SHEAR_PHOTO}/leaf-blades.webp`, title: 'New moon sound bath.', date: '2027-01-18T19:00:00Z', rows: [{ label: 'With', value: 'Kacie Lee Sears' }, { label: 'Where', value: 'The studio' }, { label: 'Price', value: '$35' }], note: 'Wear something soft. We bring the blankets, eye pillows and tea.', noteLabel: 'What to bring' },
  order: { items: [{ title: 'Scalp oil', meta: 'Rosemary and cedar · 30 ml', price: '$38.00' }, { title: 'Linen hair wrap', meta: 'Natural flax', price: '$24.00' }], itemsTotal: ['Total', '$62.00'] },
  member: { rows: [{ label: 'Plan', value: 'Intuitive Massage' }, { label: 'Each month', value: '$95' }, { label: 'This month', value: '1 session ready to book' }], secondary: 'Change or pause your membership any time.' },
  newsletter: { image: `${SHEAR_PHOTO}/leaf-blades.webp`, quote: 'Rest is not a reward. It is the work.', quoteBy: 'Sharla Fagan', items: [{ kicker: 'Gathering', title: 'New moon sound bath', meta: 'Sunday the 18th, 7pm' }, { kicker: 'Journal', title: 'Caring for colour between visits', meta: 'Three habits for a calm scalp' }] },
  inquiry: { quote: 'Is the healing room available to rent on Saturday afternoons for a small breathwork circle?', quoteBy: 'Your message · Space rental', rows: [{ label: 'Reply by', value: 'Tomorrow' }] },
}
// The public Boutique theme's eleven letters (LIVE-4281), for the kit's sample studio "Linden House": every name, address,
// price and date here is invented sample data, never a real studio's.
const BOUTIQUE_BRAND: BoutiqueEmailBrand = { name: 'Linden House', postalLine: PLATFORM_POSTAL_LINE, address: '128 Linden Lane, Suite 2', hours: 'Tue to Sat, 10 to 6', siteUrl: 'https://example.com', unsubscribeUrl: `${SITE}/unsubscribe/s` }
const BOUTIQUE_PHOTO = 'https://frequencylocal.com/sites/boutique/photos'
const BOUTIQUE_FACTS: Partial<Record<(typeof BOUTIQUE_EMAIL_TYPES)[number], BoutiqueEmailFacts>> = {
  'booking-confirmation': { date: '2027-01-21T10:00:00Z', rows: [{ label: 'Service', value: 'Signature facial', sub: '60 minutes' }, { label: 'With', value: 'Ava Reyes' }, { label: 'Price', value: '$120' }] },
  reminder: { date: '2027-01-21T14:00:00Z', rows: [{ label: 'Service', value: 'Cut and color', sub: '2 hours' }, { label: 'With', value: 'Noor Haddad' }] },
  welcome: { image: `${BOUTIQUE_PHOTO}/linen-arch-light.webp`, rows: [{ label: 'Hours', value: 'Tue to Sat, 10 to 6' }, { label: 'Parking', value: 'Free, behind the building' }] },
  'review-request': { quote: 'How did you feel when you walked out?' },
  receipt: { rows: [{ label: 'Signature facial', value: '$120.00' }, { label: 'Tip', value: '$20.00' }], total: ['Paid', '$140.00'] },
  post: { image: `${BOUTIQUE_PHOTO}/sage-sprig.webp`, kicker: 'From the journal · 3 min read', title: 'A slower kind of care.', lead: 'Why we leave room in every appointment, and what it changes for you.' },
  event: { image: `${BOUTIQUE_PHOTO}/leaf-blades.webp`, title: 'An evening of rest.', date: '2027-01-18T19:00:00Z', rows: [{ label: 'Where', value: 'The studio' }, { label: 'Price', value: '$35' }] },
  order: { items: [{ title: 'Hair oil', meta: 'Rosemary · 30 ml', price: '$32.00' }, { title: 'Linen hair wrap', meta: 'Natural flax', price: '$24.00' }], itemsTotal: ['Total', '$56.00'] },
  member: { rows: [{ label: 'Plan', value: 'Monthly care' }, { label: 'Each month', value: '$95' }, { label: 'This month', value: '1 session ready to book' }], secondary: 'Change or pause your membership any time.' },
  newsletter: { image: `${BOUTIQUE_PHOTO}/leaf-blades.webp`, items: [{ kicker: 'Event', title: 'An evening of rest', meta: 'Sunday the 18th, 7pm' }, { kicker: 'Journal', title: 'A slower kind of care', meta: '3 min read' }] },
  inquiry: { quote: 'Do you have any openings for a facial next Saturday morning?', quoteBy: 'Your message', rows: [{ label: 'Reply by', value: 'Tomorrow' }] },
}
const MELD_BRAND: MeldEmailBrand = { name: 'Meld', postalLine: PLATFORM_POSTAL_LINE, siteUrl: 'https://meld.frequencylocal.com', unsubscribeUrl: `${SITE}/unsubscribe/s` }
// The public Co-Work theme's eleven letters (LIVE-4285), Meld's build with the Space's name as the masthead.
const COWORK_BRAND: CoworkEmailBrand = { name: 'Your Space name', postalLine: PLATFORM_POSTAL_LINE, siteUrl: 'https://yourspace.example', unsubscribeUrl: `${SITE}/unsubscribe/s` }
// The Travel theme's eleven letters in Day and Night (LIVE-3232). The facts are the design export's own sample record
// (ui_kits/site/data.js), handed in the way a send hands them in: the kit itself types no name, date, price or code.
const TRAVEL_BRAND: TravelEmailBrand = { name: 'Travel', postalLine: PLATFORM_POSTAL_LINE, siteUrl: 'https://travel.example', unsubscribeUrl: `${SITE}/unsubscribe/s` }
const TRAVEL_PHOTO = (name: string, alt: string) => ({ url: `${SITE}/sites/travel/photos/${name}.webp`, alt })
/** A real QR for the sample link, as the grid of modules the reminder draws. */
function travelSampleQr(link: string): boolean[][] {
  const { size, data } = QRCode.create(link, { errorCorrectionLevel: 'M' }).modules
  return Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => Boolean(data[y * size + x])))
}
const TRAVEL_FACTS: Record<(typeof TRAVEL_EMAIL_TYPES)[number], Parameters<typeof travelKitEmail>[3]> = {
  confirm: { firstName: 'Jo', stamp: { top: 'Mar', main: '14' }, trip: { title: 'Seven slow days on the coast', dates: 'Mar 14 to 21, 2027', room: 'Shared room', meet: 'The station, 3:00 pm' }, ctaUrl: 'https://travel.example/before-you-come', calendarUrl: 'https://travel.example/trips/coast/calendar' },
  reminder: { firstName: 'Jo', daysToGo: 7, photo: TRAVEL_PHOTO('arrival', 'Your guide greeting a traveler at the station'), arrival: { meetingPoint: 'The station, front entrance', arrivalTime: '3:00 pm, Mar 14', whoMeets: 'Tomás, with your name on a sign', pack: 'Swim things, a warm layer, walking shoes' }, qr: travelSampleQr('https://travel.example/welcome'), ctaUrl: 'https://travel.example/welcome' },
  welcome: { firstName: 'Jo', host: 'Marisol', groupName: 'Coast week, March 2027', groupCount: 8, items: [{ title: 'Meet the group', line: 'First names only. Say where you are coming from and someone will offer a ride.', meta: 'In the group' }, { title: 'Day 1 of the prep program', line: 'A 5 minute morning practice. One a day for 21 days, if you want it.', meta: 'Get ready' }], ctaUrl: 'https://travel.example/group' },
  review: { firstName: 'Jo', hosts: 'Marisol, Dev and Tomás', stamp: { top: 'Mar', main: '21' }, ctaUrl: 'https://travel.example/notes/new' },
  receipt: { receipt: { kind: 'deposit', item: 'Seven slow days on the coast', tier: 'Shared room', paid: '$500', balanceLeft: '$1,900', balanceDue: 'Feb 1, 2027', nudgeDays: 14 }, ctaUrl: 'https://travel.example/booking' },
  post: { items: [{ title: 'What we learned from 6 coast weeks', line: 'Fewer plans, longer dinners, and why the do nothing day is staying.', meta: 'Field note. 6 min read' }, { title: 'The short packing list', line: 'Eleven things. Promise you will not need the rest.', meta: 'Packing. 3 min read' }], ctaUrl: 'https://travel.example/field-notes' },
  event: { photo: TRAVEL_PHOTO('cove', 'A small group walking down to a cove at golden hour'), trips: [{ title: 'Seven slow days on the coast', dates: 'Mar 14 to 21, 2027', place: 'Pacific coast', left: 4, group: 12 }, { title: 'Clay, fire and the long table', dates: 'May 2 to 7, 2027', place: 'High desert', left: 2, group: 10 }, { title: 'Sound and salt week', dates: 'Sep 18 to 25, 2027', place: 'Island shore', left: 0, group: 12, waitlist: true }], ctaUrl: 'https://travel.example/trips' },
  order: { gift: { code: 'TRAVEL-2027-COVE', value: '$250' }, ctaUrl: 'https://travel.example/gift' },
  member: { rows: [{ label: 'Plan', value: 'Alumni, $12 a month' }, { label: 'Early access', value: 'New dates 7 days before everyone else' }, { label: 'Alumni group', value: 'Open all year' }], note: 'The winter weekend opens to alumni first. You will get that email a week ahead.', ctaUrl: 'https://travel.example/alumni' },
  letter: { photo: TRAVEL_PHOTO('room', 'A simple bedroom with an open window onto the sea'), letter: { issue: 'December', title: 'The house is closed for winter.', paragraphs: ['Dev is repainting the long table. I am reading the notes you left in the guest book, and Tomás says the cove is too cold for anyone but him.', 'Spring dates are up. The coast week has 4 seats left, and the desert week has 2.', 'That is all the news. Write back if you like, I read everything.'], signoff: 'Marisol', ctaLabel: 'See the spring dates' }, ctaUrl: 'https://travel.example/trips' },
  inquiry: { host: 'Dev', replyTime: 'one working day', callMinutes: 15, message: 'Hi, I would be coming alone and I am not a strong swimmer. Is the coast week still a good fit?', ctaUrl: 'https://travel.example/book-a-call' },
}
const FREE_HUMAN_COVER = `${SITE}/brand/frequency/photos/boc-beach-sound-bath.jpg`
const FREE_HUMAN_DATES_ON = sampleDates([0, 9, 16])
const FREE_HUMAN_DATES = [
  { lead: `${FREE_HUMAN_DATES_ON[0]!.mon} ${FREE_HUMAN_DATES_ON[0]!.day}`, title: 'New moon circle', sub: '7:00 PM · The long room' },
  { lead: `${FREE_HUMAN_DATES_ON[1]!.mon} ${FREE_HUMAN_DATES_ON[1]!.day}`, title: 'Honey and bread supper', sub: '6:00 PM · The garden table' },
  { lead: `${FREE_HUMAN_DATES_ON[2]!.mon} ${FREE_HUMAN_DATES_ON[2]!.day}`, title: 'Turning of the season', sub: '4:30 PM · By the sea' },
]

export const SAMPLE_SPECS: readonly SampleSpec[] = [
  // ── Welcome and sign-up ──────────────────────────────────────────────────────────────────────────────
  { id: 'welcome', group: 'Welcome and sign-up', run: () => sendWelcomeEmail({ to: TO, displayName: 'Maya', inviterName: 'Jordan' }) },
  { id: 'invite', group: 'Welcome and sign-up', run: () => sendInviteEmail({ to: TO, inviterName: 'Jordan', contextName: 'Dawn swimmers', contextKind: 'circle', inviteUrl: `${SITE}/join/abc123` }) },
  { id: 'scan-intro', group: 'Welcome and sign-up', run: () => sendScanIntroEmail({ to: TO, recipientName: 'Maya', inviterName: 'Jordan', joinUrl: `${SITE}/join/abc123`, unsubscribeUrl: `${SITE}/unsubscribe/t` }) },
  { id: 'signup-recovery', group: 'Welcome and sign-up', run: () => sendSignupRecoveryEmail({ to: TO, firstName: 'Maya', resumeUrl: `${SITE}/sign-up?resume=abc123` }) },
  { id: 'optin-confirm', group: 'Welcome and sign-up', run: () => sendOptinConfirmEmail({ to: TO, confirmUrl: `${SITE}/confirm/abc123`, firstName: 'Maya' }) },
  { id: 'optin-welcome', group: 'Welcome and sign-up', run: () => sendOptinWelcomeEmail({ to: TO, firstName: 'Maya', unsubscribeUrl: `${SITE}/unsubscribe/t` }) },

  // ── Events ───────────────────────────────────────────────────────────────────────────────────────────
  { id: 'event-rsvp-confirmation', group: 'Events', run: () => sendEventRsvpConfirmationEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', hostName: 'Jordan', circleName: 'Dawn swimmers', eventUrl: EVENT_URL, icsUrl: `${EVENT_URL}.ics`, googleCalUrl: 'https://calendar.google.com/calendar/r/eventedit?text=Sunrise+sound+bath', status: 'going' }) },
  { id: 'event-rsvp-waitlist', group: 'Events', run: () => sendEventRsvpConfirmationEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', hostName: 'Jordan', circleName: null, eventUrl: EVENT_URL, icsUrl: null, googleCalUrl: null, status: 'waitlist' }) },
  { id: 'guest-rsvp-confirmation', group: 'Events', run: () => sendGuestRsvpConfirmationEmail({ to: TO, guestName: 'Maya', eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', hostName: 'Jordan', circleName: 'Dawn swimmers', eventUrl: EVENT_URL, icsUrl: `${EVENT_URL}.ics`, googleCalUrl: null, signUpUrl: `${SITE}/sign-up`, seatUrl: `${EVENT_URL}/seat/abc123`, status: 'going' }) },
  { id: 'event-reminder-24h', group: 'Events', run: () => sendEventReminderEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', whenLabel: WHEN_LABEL, whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', eventUrl: EVENT_URL, lead: '24h' }) },
  { id: 'event-reminder-2h', group: 'Events', run: () => sendEventReminderEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', whenLabel: 'in two hours', whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', eventUrl: EVENT_URL, lead: '2h' }) },
  { id: 'space-follower-event-reminder', group: 'Events', run: () => sendSpaceFollowerEventReminderEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, spaceName: 'North Light Yoga', eventTitle: 'Sunrise sound bath', whenLabel: WHEN_LABEL, whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', eventUrl: EVENT_URL }) },
  { id: 'guest-event-reminder', group: 'Events', run: () => sendGuestEventReminderEmail({ to: TO, guestName: 'Maya', eventTitle: 'Sunrise sound bath', whenLabel: WHEN_LABEL, whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', eventUrl: EVENT_URL, held: 'rsvp', claimUrl: `${SITE}/claim/abc123` }) },
  { id: 'event-update', group: 'Events', run: () => sendEventUpdateEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', updateTitle: 'We moved to the north end', body: 'The south lot is closed for repaving, so meet us by the lifeguard tower at the north end. Same time.', eventUrl: EVENT_URL }) },
  { id: 'guest-event-update', group: 'Events', run: () => sendGuestEventUpdateEmail({ to: TO, eventTitle: 'Sunrise sound bath', updateTitle: 'We moved to the north end', body: 'The south lot is closed for repaving, so meet us by the lifeguard tower at the north end. Same time.', eventUrl: EVENT_URL }) },
  { id: 'event-cancelled', group: 'Events', run: () => sendEventCancelledEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, eventUrl: EVENT_URL, refunded: true }) },
  { id: 'event-date-changed', group: 'Events', run: () => sendEventDateChangedEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', was: 'Sat, Mar 13 at 7:00 AM', now: WHEN, eventUrl: EVENT_URL, icsUrl: `${EVENT_URL}/event.ics` }) },
  { id: 'event-request-declined', group: 'Events', run: () => sendEventRequestDeclinedEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, eventUrl: EVENT_URL }) },
  { id: 'event-reinstated', group: 'Events', run: () => sendEventReinstatedEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, eventUrl: EVENT_URL, refunded: true }) },
  { id: 'guest-event-cancelled', group: 'Events', run: () => sendGuestEventCancelledEmail({ to: TO, guestName: 'Maya', eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, eventUrl: EVENT_URL, refunded: false }) },
  { id: 'made-it', group: 'Events', run: () => sendMadeItEmail({ to: TO, name: 'Maya', eventTitle: 'Sunrise sound bath', eventUrl: EVENT_URL, madeItUrl: `${EVENT_URL}/made-it`, next: { title: 'Full moon swim', whenAbsolute: 'Friday, November 20, 6:30 PM PT', url: `${SITE}/events/full-moon-swim`, shareUrl: `${SITE}/events/full-moon-swim?share=1` }, joinUrl: `${SITE}/sign-up`, unsubscribeUrl: `${SITE}/unsubscribe/t`, dedupeKey: 'sample' }) },
  { id: 'event-replay', group: 'Events', run: () => sendEventReplayEmail({ to: TO, eventTitle: 'The Business of Community · Live series · Week 1 · The Engine', eventUrl: EVENT_URL, replayUrl: 'https://example.com/replay', next: { title: 'Week 2 · The Container', whenAbsolute: 'Thursday, February 11, 10:00 AM PT', url: `${SITE}/events/week-2` }, unsubscribeUrl: `${SITE}/unsubscribe/t`, dedupeKey: 'sample' }) },
  { id: 'course-preview', group: 'Welcome and sign-up', run: () => sendCoursePreviewEmail({ to: TO, courseTitle: 'The Business of Community 101', week1Url: `${SITE}/courses/the-business-of-community-101/week-1`, courseUrl: `${SITE}/courses/business-of-community`, run: { label: 'Thursdays, February 4 to 25', time: '10:00 AM to 11:30 AM PT', seatUrl: `${SITE}/events/week-1` }, offer: { priceLine: '$398, or included with a Founding Year paid by January 31.', callUrl: `${SITE}/spaces/danieltyack/book` }, confirmUrl: `${SITE}/subscribe/confirm?t=abc` }) },
  { id: 'credential-certified', group: 'Community', run: () => sendCredentialEmail({ to: TO, name: 'Maya', courseTitle: 'The Business of Community 101', level: 'certified', credentialUrl: `${SITE}/credentials/abc`, note: null, retryUrl: `${SITE}/courses/the-business-of-community-101/certify`, courseUrl: `${SITE}/courses/business-of-community` }) },
  { id: 'credential-returned', group: 'Community', run: () => sendCredentialEmail({ to: TO, name: 'Maya', courseTitle: 'The Business of Community 101', level: null, credentialUrl: null, note: 'Add the run sheet from a gathering you actually ran.', retryUrl: `${SITE}/courses/the-business-of-community-101/certify`, courseUrl: `${SITE}/courses/business-of-community` }) },
  { id: 'promoted-seat', group: 'Events', run: () => { const p = { recipientName: 'Maya', eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', hostName: 'Jordan', circleName: 'Dawn swimmers', eventUrl: EVENT_URL, icsUrl: `${EVENT_URL}.ics`, googleCalUrl: 'https://calendar.google.com/calendar/r/eventedit?text=Sunrise+sound+bath', unsubscribeUrl: UNSUB }; return { to: TO, subject: `${PROMOTED_SEAT_LINE} Sunrise sound bath`, html: promotedSeatHtml(p), text: promotedSeatText(p) } } },
  { id: 'event-claim-invite', group: 'Events', run: () => sendEventClaimInviteEmail({ to: TO, organizerName: 'Jordan', posterName: 'Jordan', eventTitle: 'Sunrise sound bath', whenLine: WHEN, location: 'Moonlight Beach, Encinitas', claimUrl: `${SITE}/claim/abc123`, eventUrl: EVENT_URL }) },
  { id: 'event-claimed-receipt', group: 'Events', run: () => sendEventClaimedReceiptEmail({ to: TO, eventTitle: 'Sunrise sound bath', eventUrl: EVENT_URL }) },
  { id: 'founder-welcome', group: 'Money', run: () => sendFounderWelcomeEmail({ to: TO, welcomeUrl: `${SITE}/spaces/north-light/welcome` }) },

  // ── Tickets and bookings ─────────────────────────────────────────────────────────────────────────────
  { id: 'member-ticket', group: 'Tickets and bookings', run: () => sendMemberTicketEmail({ to: TO, recipientName: 'Maya', eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', addressHidden: false, hostName: 'Jordan', circleName: 'Dawn swimmers', eventUrl: EVENT_URL, qty: 2, tierName: 'General', amountLabel: '$30', icsUrl: `${EVENT_URL}.ics`, googleCalUrl: null }) },
  { id: 'guest-ticket', group: 'Tickets and bookings', run: () => sendGuestTicketEmail({ to: TO, eventTitle: 'Sunrise sound bath', whenAbsolute: WHEN, location: 'Moonlight Beach, Encinitas', hostName: 'Jordan', circleName: null, eventUrl: EVENT_URL, qty: 1, amountLabel: '$15', claimUrl: `${SITE}/claim/abc123` }) },
  { id: 'booking-confirmation-member', group: 'Tickets and bookings', run: () => sendBookingConfirmationEmail({ to: TO, recipientName: 'Maya', audience: 'member', spaceName: 'North Light Yoga', serviceName: 'Private session', whenAbsolute: WHEN, durationMinutes: 60, otherPartyName: 'Jordan', manageUrl: `${SITE}/bookings/abc123`, icsBase64: null, madeWith: { label: 'Made with Frequency', url: SITE } }) },
  { id: 'booking-confirmation-owner', group: 'Tickets and bookings', run: () => sendBookingConfirmationEmail({ to: TO, recipientName: 'Jordan', audience: 'owner', spaceName: 'North Light Yoga', serviceName: 'Private session', whenAbsolute: WHEN, durationMinutes: 60, otherPartyName: 'Maya', manageUrl: `${SITE}/spaces/north-light/bookings/abc123`, icsBase64: null }) },
  { id: 'guest-booking-confirm', group: 'Tickets and bookings', run: () => sendGuestBookingConfirmEmail({ to: TO, guestName: 'Maya', spaceName: 'North Light Yoga', serviceName: 'Private session', whenAbsolute: WHEN, durationMinutes: 60, confirmUrl: `${SITE}/bookings/confirm/abc123`, holdMinutes: 30 }) },
  { id: 'booking-request-owner', group: 'Tickets and bookings', run: () => sendBookingRequestOwnerEmail({ to: TO, recipientName: 'Jordan', spaceName: 'North Light Yoga', serviceName: 'Private session', whenAbsolute: WHEN, durationMinutes: 60, guestName: 'Maya', guestEmail: 'maya@example.com', holdMinutes: 30, bookingsUrl: `${SITE}/spaces/north-light/settings/offerings?tab=bookings` }) },
  { id: 'booking-reminder', group: 'Tickets and bookings', run: () => buildBookingReminderEmail({ to: TO, recipientName: 'Maya', spaceName: 'North Light Yoga', serviceName: 'Private session', whenAbsolute: WHEN, manageUrl: `${SITE}/bookings/abc123` }) },
  { id: 'booking-follow-up', group: 'Tickets and bookings', run: () => buildBookingFollowUpEmail({ to: TO, recipientName: 'Maya', spaceName: 'North Light Yoga', serviceName: 'Private session', note: 'Drink some water and take it easy tonight.', bookAgainUrl: `${SITE}/spaces/north-light-yoga/book?service=abc123`, reviewUrl: `${SITE}/spaces/north-light-yoga/reviews`, unsubscribeUrl: `${SITE}/unsubscribe/abc123` }) },
  { id: 'booking-cancelled', group: 'Tickets and bookings', run: () => sendBookingCancelledEmail({ to: TO, recipientName: 'Maya', audience: 'member', spaceName: 'North Light Yoga', serviceName: 'Private session', whenAbsolute: WHEN, reason: 'Jordan is out sick this week.', bookUrl: `${SITE}/spaces/north-light/book` }) },

  // ── Digests ──────────────────────────────────────────────────────────────────────────────────────────
  { id: 'weekly-digest', group: 'Digests', run: () => sendWeeklyDigestEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, dispatches: [{ title: 'Notes from the water', excerpt: 'Three mornings, one tide chart, and a new favorite spot.', url: `${SITE}/dispatches/notes-from-the-water`, authorName: 'Jordan' }], upcomingEvents: [{ title: 'Sunrise sound bath', startsAt: '2026-11-07T17:00:00Z', location: 'Moonlight Beach, Encinitas', url: EVENT_URL }], topStreak: { type: 'swim', count: 4 }, rank: { name: 'Regular', zaps: 120 }, goAgain: [{ title: 'Full moon swim', url: `${SITE}/events/full-moon-swim` }], nearbyEvents: [{ title: 'Tide pool walk', startsAt: '2026-11-08T16:00:00Z', location: 'Swami\'s, Encinitas', url: `${SITE}/events/tide-pool-walk` }] }) },
  { id: 'this-week', group: 'Digests', run: () => sendThisWeekEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, regionName: 'North County San Diego', events: [{ id: 'e1', title: 'Sunrise sound bath', startsAt: '2026-11-07T17:00:00Z', timeZone: 'America/Los_Angeles', where: 'Moonlight Beach, Encinitas', url: EVENT_URL }, { id: 'e2', title: 'Tide pool walk', startsAt: '2026-11-08T16:00:00Z', timeZone: 'America/Los_Angeles', where: 'Swami\'s, Encinitas', url: `${SITE}/events/tide-pool-walk` }], dedupeKey: 'sample' }) },

  // ── Money ────────────────────────────────────────────────────────────────────────────────────────────
  { id: 'receipt-order', group: 'Money', run: async () => ({ to: TO, subject: 'Your order from North Light Yoga', html: await receiptHtml(ORDER_RECEIPT), text: receiptText(ORDER_RECEIPT) }) },
  { id: 'order-shipped', group: 'Money', run: async () => { const { subject, content } = shippedNoticeContent({ greetingName: 'Maya', seller: 'North Light Yoga', summary: 'Cedar candle x2', first: 'Cedar candle', fulfilment: { carrier: 'USPS', tracking: '9400 1000 0000 0000 0000 00', trackingUrl: 'https://tools.usps.com/go/TrackConfirmAction?tLabels=9400100000000000000000', shippedAt: '2026-10-19T17:00:00Z' }, ordersUrl: `${SITE}/orders` }); return { to: TO, subject, html: await receiptHtml(content), text: receiptText(content) } } },
  { id: 'receipt-donation', group: 'Money', run: async () => ({ to: TO, subject: 'Thank you for giving to Tidepool Trust', html: await receiptHtml(DONATION_RECEIPT), text: receiptText(DONATION_RECEIPT) }) },

  // ── Spaces and campaigns ─────────────────────────────────────────────────────────────────────────────
  { id: 'block-campaign-showcase', group: 'Spaces and campaigns', sender: 'space-campaign', run: () => {
    const out = compileEmailDoc({ layout: SHOWCASE_LAYOUT, subject: 'Every block in one email', preheader: 'The full palette, including the live Event, Circle and Product cards.' }, { brand: SPACE_BRAND, unsubscribeUrl: `${SITE}/unsubscribe/s`, manageUrl: `${SITE}/manage-emails`, sentWithFrequency: true })
    return { to: TO, subject: out.subject, html: out.html, text: out.text }
  } },
  { id: 'block-campaign-frequency', group: 'Spaces and campaigns', run: () => {
    const out = compileEmailDoc({ layout: SHOWCASE_LAYOUT, subject: 'Every block, in the Frequency shell', preheader: 'The same email as Frequency sends it.' }, { unsubscribeUrl: `${SITE}/unsubscribe/t`, manageUrl: `${SITE}/manage-emails` })
    return { to: TO, subject: out.subject, html: out.html, text: out.text }
  } },
  { id: 'plain-campaign-space', group: 'Spaces and campaigns', sender: 'space-campaign', run: () => ({ to: TO, subject: 'Sunrise sessions are back', html: renderCampaignHtml('Hi there,\n\nSunrise sessions are back three mornings a week starting Tuesday. Bring a towel and a friend.\n\nSee you at the water,\nJordan', { brand: SPACE_BRAND, sentWithFrequency: true }), text: 'Sunrise sessions are back three mornings a week starting Tuesday.' }) },
  { id: 'plain-campaign-frequency', group: 'Spaces and campaigns', run: () => { const out = plainTextEmail('Hi Maya,\n\nA few things are new this month: the calendar now shows your circles first, and every event page has a Made it button.\n\nThe Frequency team', { unsubscribeUrl: `${SITE}/unsubscribe/t`, manageUrl: `${SITE}/manage-emails`, audienceLine: 'You are receiving this as a Frequency member.' }); return { to: TO, subject: 'New this month on Frequency', html: out.html, text: out.text } } },

  // ── Conversations ────────────────────────────────────────────────────────────────────────────────────
  { id: 'conversation-reply-space', group: 'Conversations', sender: 'space-conversation', run: () => { const out = renderReplyEmail('Thanks for asking. Yes, the Tuesday session is beginner friendly, and the water is warmer than it looks.', 'Jordan\nNorth Light Yoga', REPLY_BRAND); return { to: TO, subject: 'Re: Is Tuesday OK for a beginner?', html: out.html, text: out.text } } },
  { id: 'conversation-reply-frequency', group: 'Conversations', run: () => { const out = renderReplyEmail('Thanks for writing in. Your account is set and the invite went out this morning.', 'The Frequency team', null); return { to: TO, subject: 'Re: Invite not received', html: out.html, text: out.text } } },
  { id: 'conversation-coalesced', group: 'Conversations', sender: 'space-conversation', run: () => { const text = 'Two new replies in your conversation with Maya.\n\nMaya: Is there parking at the north end?\nMaya: Never mind, found it.'; const out = renderCoalescedEmail(text, bodyToHtml(text), 'Jordan\nNorth Light Yoga', REPLY_BRAND); return { to: TO, subject: 'New replies from Maya', html: out.html, text: out.text } } },

  // ── Community ────────────────────────────────────────────────────────────────────────────────────────
  { id: 'dispatch-notification', group: 'Community', run: () => sendDispatchNotificationEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, authorName: 'Jordan', dispatchTitle: 'Notes from the water', excerpt: 'Three mornings, one tide chart, and a new favorite spot.', dispatchUrl: `${SITE}/dispatches/notes-from-the-water` }) },
  { id: 'outreach-note', group: 'Community', run: () => sendOutreachNoteEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, authorName: 'Jordan', body: 'We missed you at the last two swims. The water is warm and the group asked about you. Come Tuesday?' }) },
  { id: 'direct-message', group: 'Community', run: () => buildDirectMessageEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, senderName: 'Sam', preview: 'Is the room on Fifth still free for December? I can come by Saturday to see it.', threadPath: '/messages/abc123' }) },
  { id: 'housing-match', group: 'Community', run: () => buildHousingMatchEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, counterpartName: 'Sam', kind: 'listing', city: 'Encinitas', matchPath: '/housing/matches/abc123' }) },
  { id: 'automation-note', group: 'Community', run: () => { const out = actorEmailMessage('Hi Maya,\n\nYou made it to three swims this month. The group noticed, and so did we.\n\nSee you at the water,\nThe Frequency team', UNSUB); return { to: TO, subject: 'Three swims this month', html: out.html, text: out.text } } },
  { id: 'plan-share-requested', group: 'Community', run: () => buildPlanShareEmail({ to: TO, recipientName: 'Jordan', recipientProfileId: PROFILE, moment: 'requested', otherSpaceName: 'Tidepool Trust', planTitle: 'Winter beach cleanups', calendarPath: '/spaces/north-light/settings/calendar' }) },
  { id: 'hub-tag', group: 'Community', run: () => buildHubTagEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, title: 'Jordan tagged you on Winter beach cleanups', preview: 'Can you bring the extra gloves on Saturday?', path: '/spaces/north-light/settings/calendar', replyTo: 'reply+nabc123-sig@reply.frequencylocal.com' }) },
  { id: 'thread-reply', group: 'Community', run: () => buildThreadReplyEmail({ to: TO, recipientName: 'Maya', recipientProfileId: PROFILE, title: 'Jordan wrote about Winter beach cleanups', preview: 'I can bring the gloves. Who has the bags?', path: '/spaces/north-light/settings/calendar', replyTo: 'reply+nabc123-sig@reply.frequencylocal.com' }) },
  { id: 'hunt-finished', group: 'Community', run: () => buildHuntFinishedEmail({ to: TO, recipientProfileId: PROFILE, trailTitle: 'Tidepool Trail', eventTitle: 'Harbor finale night' }) },
  { id: 'time-vote-invite', group: 'Community', run: () => buildTimeVoteInviteEmail({ to: TO, recipientName: 'Maya', spaceName: SAMPLE_SPACE_NAME, planTitle: 'Winter beach cleanups', whenLabels: ['Sat, Dec 6, 10:00 AM', 'Sun, Dec 7, 2:00 PM', 'Sat, Dec 13, 10:00 AM'], votePath: '/find-a-time/abc', askedBy: 'Jordan' }) },
  { id: 'time-confirmed', group: 'Community', run: () => buildTimeConfirmedEmail({ to: TO, recipientName: 'Maya', spaceName: SAMPLE_SPACE_NAME, planTitle: 'Winter beach cleanups', whenLabel: 'Sat, Dec 6, 10:00 AM', invite: { filename: 'invite.ics', content: Buffer.from('BEGIN:VCALENDAR').toString('base64') }, calendarPath: null }) },
  // LIVE-4602: the one email a Fifth Seat reservation sends, shown with every line it can carry (an inviter, and a link that is not live yet).
  { id: 'fifth-seat-reserved', group: 'Community', run: () => ({ to: 'alex@example.test', ...buildReservationEmail({ name: 'Alex', inviteUrl: `${SITE}/fifth-seat?by=AAAAAAAAQACAAAAAAAAAAQ`, inviteLive: false, inviterName: 'Jordan' }) }) },
  // ── Owner notices (EMAIL-027: the stock emails built outside lib/email.ts) ──────────────────────────
  { id: 'contact-lead', group: 'Owner notices', run: () => buildContactLeadEmail({ to: TO, ownerName: 'Jordan', who: 'Maya Chen', spaceName: SAMPLE_SPACE_NAME, preview: 'Hi, is the Tuesday sunrise session OK for a beginner? I can swim but I have never done open water.', optedIn: true, keptOutOfCrm: false, crmUrl: `${SITE}/spaces/north-light/crm`, replyTo: 'maya@example.com' }) },
  { id: 'lead-magnet-resource', group: 'Tickets and bookings', run: () => buildLeadMagnetResourceEmail({ to: TO, resourceUrl: 'https://frequencylocal.com/resources/first-gathering.pdf', label: 'Your first gathering checklist' }) },
  { id: 'contact-ack', group: 'Tickets and bookings', run: () => buildContactAckEmail({ to: TO, visitorName: 'Maya Chen', spaceName: SAMPLE_SPACE_NAME, slug: 'north-light', baseUrl: SITE, signedOut: true }) },
  { id: 'ticket-sale-host', group: 'Owner notices', run: () => { const c = { hostName: 'Jordan', buyerName: 'Maya', countLabel: '2 tickets', eventTitle: 'Sunrise sound bath', tierName: 'General', grossLabel: '$40', feeLabel: '$2.40', feeIsZero: false, overage: null, eventUrl: EVENT_URL }; return { to: TO, subject: 'You sold 2 tickets to Sunrise sound bath', html: saleEmailHtml(c), text: saleEmailText(c) } } },
  { id: 'tip-received', group: 'Owner notices', run: () => { const p = { recipientName: 'Jordan', tipperName: 'Maya', amount: '$10', note: 'Thank you for the extra time after class.' }; return { to: TO, subject: 'Maya sent you a $10 tip', html: tipEmailHtml(p), text: tipEmailText(p) } } },
  { id: 'renewal-reminder', group: 'Owner notices', run: () => buildRenewalNoticeEmail({ to: TO, touch: 'reminder_30', planLabel: 'Collective', spaceName: SAMPLE_SPACE_NAME, dateLabel: 'November 19, 2026', rateLabel: '$99 a month', greetingName: 'Jordan', billingUrl: `${SITE}/spaces/north-light/settings/billing` }) },
  { id: 'trial-ending', group: 'Owner notices', run: () => buildTrialEndingEmail({ to: TO, planLabel: 'Business', spaceName: SAMPLE_SPACE_NAME, trialEndLabel: 'November 19, 2026', amountLabel: '$49 a month', greetingName: 'Jordan', billingUrl: `${SITE}/spaces/north-light/settings/billing` }) },
  { id: 'plan-payment-failed', group: 'Owner notices', run: () => buildPlanPaymentFailedEmail({ to: TO, planLabel: 'Business', spaceName: SAMPLE_SPACE_NAME, greetingName: 'Jordan', billingUrl: `${SITE}/spaces/north-light/settings/billing` }) },
  { id: 'renewal-overdue', group: 'Owner notices', run: () => buildRenewalNoticeEmail({ to: TO, touch: 'overdue', planLabel: 'Collective', spaceName: SAMPLE_SPACE_NAME, dateLabel: 'October 19, 2026', rateLabel: '$99 a month', greetingName: null, billingUrl: `${SITE}/spaces/north-light/settings/billing` }) },
  { id: 'owner-brief', group: 'Owner notices', run: () => { const intro = 'Two people are worth a note today, and the rest can wait.'; return { to: TO, subject: 'Your Frequency brief: 2 moves today', html: ownerBriefEmailHtml(briefHtml(intro, BRIEF_CARDS, 3), UNSUB), text: briefText(intro, BRIEF_CARDS, 3) + `\nUnsubscribe or manage emails: ${UNSUB}\n` } } },

  // ── The Network Theme Kit's emails (code id network-kit) ────────────────────────────────────────────
  { id: 'network-kit-note', group: 'Spaces and campaigns', run: () => { const out = networkKitNoteEmail(NETWORK_BRAND, { subject: 'This Friday, and one member worth knowing', title: 'Your people are', em: 'already here.', lead: 'Coffee is at 9:00. This week a member shares how she found her first clients at this table. Bring a friend; first visits are free.', ctaLabel: 'Come to a meetup', ctaUrl: 'https://tablenine.example/meetups', coverUrl: `${SITE}/og/default.png`, coverAlt: 'People at a long table, talking.', feature: { kicker: 'Coming up', title: 'The next few dates', rows: NETWORK_DATES, ctaLabel: 'See all dates', ctaUrl: 'https://tablenine.example/meetups' }, quote: { text: 'I came for the coffee and left with three introductions.', who: 'Maya', role: 'Member' } }); return { to: TO, ...out } } },
  { id: 'network-kit-welcome', group: 'Spaces and campaigns', run: () => { const out = networkKitWelcomeEmail(NETWORK_BRAND, { coverUrl: `${SITE}/og/default.png`, coverAlt: 'People at a long table, talking.', ctaLabel: 'Come to a meetup', ctaUrl: 'https://tablenine.example/meetups', steps: [{ title: 'Come to a meetup', sub: 'Pick a date and show up. Say you are new at the door.' }, { title: 'Join a circle', sub: 'Small groups that meet on their own between meetups.' }, { title: 'Say hello', sub: 'Reply to this email. It goes to an organizer, not a robot.' }] }); return { to: TO, ...out } } },
  { id: 'network-kit-dates', group: 'Spaces and campaigns', run: () => { const out = networkKitDatesEmail(NETWORK_BRAND, { dates: NETWORK_DATES, ctaUrl: 'https://tablenine.example/meetups' }); return { to: TO, ...out } } },
  { id: 'network-kit-receipt', group: 'Spaces and campaigns', run: () => { const out = networkKitReceiptEmail(NETWORK_BRAND, { what: 'Friday coffee', when: 'Friday, November 6, 9:00 AM', where: 'The courtyard, Main Street', who: 'One seat', whoNote: 'Reserved under your name', paid: 'Free', paidNote: 'Receipt no. 1047', calendarUrl: 'https://tablenine.example/calendar.ics', manageUrl: 'https://tablenine.example/bookings' }); return { to: TO, ...out } } },

  // ── The Designer Theme Kit's emails (code id designer) ─────────────────────────────────────────────────
  { id: 'designer-kit-note', group: 'Spaces and campaigns', run: () => { const out = designerKitNoteEmail(DESIGNER_BRAND, { subject: 'From the studio this season', title: 'We make spaces that balance beauty, structure,', em: 'and soul.', lead: 'What we are sourcing, what we are building and the date of the next open studio.', ctaLabel: 'Start a project', ctaUrl: 'https://ateliernorth.example/book', coverUrl: `${SITE}/og/default.png`, coverAlt: 'A finished kitchen in morning light.', feature: { kicker: 'Coming up', title: 'The next few dates', rows: DESIGNER_DATES, ctaLabel: 'See all dates', ctaUrl: 'https://ateliernorth.example/events' }, quote: { text: 'They listened to how we actually live, then made a home that fits it.', who: 'A past client', role: 'Home project' } }); return { to: TO, ...out } } },
  { id: 'designer-kit-welcome', group: 'Spaces and campaigns', run: () => { const out = designerKitWelcomeEmail(DESIGNER_BRAND, { coverUrl: `${SITE}/og/default.png`, coverAlt: 'A finished kitchen in morning light.', ctaLabel: 'Start a project', ctaUrl: 'https://ateliernorth.example/book', steps: [{ title: 'Come to one thing', sub: 'Pick a date from the calendar and show up. No account needed.' }, { title: 'Book a first conversation', sub: 'A short call to talk about the room and what you want from it.' }, { title: 'Say hello', sub: 'Reply to this email. It goes to a person, not a robot.' }] }); return { to: TO, ...out } } },
  { id: 'designer-kit-dates', group: 'Spaces and campaigns', run: () => { const out = designerKitDatesEmail(DESIGNER_BRAND, { dates: DESIGNER_DATES, ctaUrl: 'https://ateliernorth.example/events' }); return { to: TO, ...out } } },
  { id: 'designer-kit-receipt', group: 'Spaces and campaigns', run: () => { const out = designerKitReceiptEmail(DESIGNER_BRAND, { what: 'Open studio', when: 'Friday, November 6, 10:00 AM', where: 'The workshop, Mill Street', who: 'One place', whoNote: 'Reserved under your name', paid: 'Free', paidNote: 'Receipt no. 1047', calendarUrl: 'https://ateliernorth.example/calendar.ics', manageUrl: 'https://ateliernorth.example/bookings' }); return { to: TO, ...out } } },

  // ── The Temple Theme Kit's emails (code id temple-kit) ──────────────────────────────────────────────
  { id: 'temple-kit-note', group: 'Spaces and campaigns', run: () => { const out = templeKitNoteEmail(TEMPLE_BRAND, { subject: 'This week, in one note', title: 'A house for', em: 'gathering.', lead: 'The solstice is close. Seats for the ceremony open this week and the long table returns in December. Come to one thing and see how it feels.', ctaLabel: 'See what is open', ctaUrl: 'https://olivehouse.example/gatherings', coverUrl: TEMPLE_COVER, coverAlt: 'A white stone house with an arched door, olive trees and a pool.', feature: { kicker: 'Gatherings', title: 'The next few dates', rows: TEMPLE_DATES, ctaLabel: 'See what is open', ctaUrl: 'https://olivehouse.example/gatherings' }, quote: { text: 'We were married under the olive trees. Everyone heard every word.', who: 'Maya and Theo', role: 'Married at the house' } }); return { to: TO, ...out } } },
  { id: 'temple-kit-welcome', group: 'Spaces and campaigns', run: () => { const out = templeKitWelcomeEmail(TEMPLE_BRAND, { coverUrl: TEMPLE_COVER, coverAlt: 'A white stone house with an arched door, olive trees and a pool.', ctaLabel: 'See what is open', ctaUrl: 'https://olivehouse.example/gatherings', steps: [{ title: 'Come to one thing', sub: 'Pick a date from the calendar and show up. No account needed.' }, { title: 'The next few dates', sub: 'Gatherings' }, { title: 'Say hello', sub: 'Reply to this letter. It goes to a person, not a robot.' }], quote: { text: 'We were married under the olive trees. Everyone heard every word.', who: 'Maya and Theo', role: 'Married at the house' } }); return { to: TO, ...out } } },
  { id: 'temple-kit-dates', group: 'Spaces and campaigns', run: () => { const out = templeKitDatesEmail(TEMPLE_BRAND, { dates: TEMPLE_DATES, ctaUrl: 'https://olivehouse.example/gatherings' }); return { to: TO, ...out } } },
  { id: 'temple-kit-receipt', group: 'Spaces and campaigns', run: () => { const out = templeKitReceiptEmail(TEMPLE_BRAND, { what: 'New moon sound bath', when: 'Thursday, November 20 · 7:00 PM', where: 'The great room', who: 'One place', whoNote: 'Reserved under your name', paid: '$45', paidNote: 'Card ending 4242 · Receipt no. 1047', calendarUrl: 'https://olivehouse.example/calendar.ics', manageUrl: 'https://olivehouse.example/bookings' }); return { to: TO, ...out } } },
  // ── The Nocturne Theme Kit's emails (code id midnight) ─────────────────────────────────────────────
  { id: 'nocturne-kit-note', group: 'Spaces and campaigns', run: () => { const out = nocturneKitNoteEmail(NOCTURNE_BRAND, { subject: 'This week, in one note', title: 'Good things happen', em: 'when people show up.', lead: 'The listening room is back on the full moon, and the long table returns at the end of the month. Come to one evening and see how it feels.', ctaLabel: 'See what is on', ctaUrl: 'https://lanternhall.example/evenings', coverUrl: NOCTURNE_COVER, coverAlt: 'Dark wood grain, lit from one side.', feature: { kicker: 'Evenings', title: 'The next few dates', rows: NOCTURNE_DATES, ctaLabel: 'See all dates', ctaUrl: 'https://lanternhall.example/evenings' }, quote: { text: 'I came for one evening and stayed for the winter. It is the quietest room in town.', who: 'Ruth A.', role: 'Comes in the evenings' } }); return { to: TO, ...out } } },
  { id: 'nocturne-kit-welcome', group: 'Spaces and campaigns', run: () => { const out = nocturneKitWelcomeEmail(NOCTURNE_BRAND, { coverUrl: NOCTURNE_COVER, coverAlt: 'Dark wood grain, lit from one side.', ctaLabel: 'See what is on', ctaUrl: 'https://lanternhall.example/evenings', steps: [{ title: 'Come to one thing', sub: 'Pick a date from the calendar and show up. No account needed.' }, { title: 'The next few dates', sub: 'Evenings' }, { title: 'Say hello', sub: 'Reply to this letter. It goes to a person, not a robot.' }], quote: { text: 'I came for one evening and stayed for the winter. It is the quietest room in town.', who: 'Ruth A.', role: 'Comes in the evenings' } }); return { to: TO, ...out } } },
  { id: 'nocturne-kit-dates', group: 'Spaces and campaigns', run: () => { const out = nocturneKitDatesEmail(NOCTURNE_BRAND, { dates: NOCTURNE_DATES, ctaUrl: 'https://lanternhall.example/evenings', kicker: 'Evenings' }); return { to: TO, ...out } } },
  { id: 'nocturne-kit-receipt', group: 'Spaces and campaigns', run: () => { const out = nocturneKitReceiptEmail(NOCTURNE_BRAND, { what: 'Full moon listening room', when: 'Saturday, November 14 · 8:00 PM', where: 'The back room', who: 'One place', whoNote: 'Reserved under your name', paid: '$25', paidNote: 'Card ending 4242 · Receipt no. 1047', calendarUrl: 'https://lanternhall.example/calendar.ics', manageUrl: 'https://lanternhall.example/bookings' }); return { to: TO, ...out } } },
  // ── The Free Human Theme Kit's emails (code id free-human) ──────────────────────────────────────────
  { id: 'free-human-note', group: 'Spaces and campaigns', run: () => { const out = freeHumanNoteEmail(FREE_HUMAN_BRAND, { subject: 'This week, in one note', title: 'Come back to', em: 'your body.', lead: 'The new moon is close. Seats for the circle open this week and the long supper returns in December. Come to one thing and see how it feels.', ctaLabel: 'See what is open', ctaUrl: 'https://freehumanmovement.example/calendar', coverUrl: FREE_HUMAN_COVER, coverAlt: 'The sea at sunset, warm and wide.', feature: { kicker: 'Gatherings', title: 'The next few dates', rows: FREE_HUMAN_DATES, ctaLabel: 'See what is open', ctaUrl: 'https://freehumanmovement.example/calendar' }, quote: { text: 'I walked in carrying everything and walked out lighter.', who: 'A member', role: 'Came to the new moon circle' } }); return { to: TO, ...out } } },
  { id: 'free-human-welcome', group: 'Spaces and campaigns', run: () => { const out = freeHumanWelcomeEmail(FREE_HUMAN_BRAND, { coverUrl: FREE_HUMAN_COVER, coverAlt: 'The sea at sunset, warm and wide.', ctaLabel: 'See what is open', ctaUrl: 'https://freehumanmovement.example/calendar', steps: [{ title: 'Come to one thing', sub: 'Pick a date from the calendar and show up. No account needed.' }, { title: 'See the next few dates', sub: 'Circles, suppers and wheels, all on the calendar.' }, { title: 'Say hello', sub: 'Reply to this letter. It goes to a person, not a robot.' }], quote: { text: 'I walked in carrying everything and walked out lighter.', who: 'A member', role: 'Came to the new moon circle' } }); return { to: TO, ...out } } },
  { id: 'free-human-dates', group: 'Spaces and campaigns', run: () => { const out = freeHumanDatesEmail(FREE_HUMAN_BRAND, { dates: FREE_HUMAN_DATES, ctaUrl: 'https://freehumanmovement.example/calendar' }); return { to: TO, ...out } } },
  { id: 'free-human-receipt', group: 'Spaces and campaigns', run: () => { const out = freeHumanReceiptEmail(FREE_HUMAN_BRAND, { what: 'New moon circle', when: 'Thursday, November 20 · 7:00 PM', where: 'The long room', who: 'One place', whoNote: 'Reserved under your name', paid: '$25', paidNote: 'Card ending 4242 · Receipt no. 1047', calendarUrl: 'https://freehumanmovement.example/calendar.ics', manageUrl: 'https://freehumanmovement.example/bookings' }); return { to: TO, ...out } } },
  // ── The Bold and Wildheart Theme Kits' emails (generic, coaching defaults) ─────────────────────────────
  ...houseKitSamples('bold'),
  ...houseKitSamples('wildheart'),
  // The private Aiden Tyack theme's four letters (LIVE-2515), for the aidentyack Space's own mail.
  ...houseKitSamples('aiden-tyack'),
  // The public Craftsman theme's four letters (Aiden Tyack's generic twin).
  ...houseKitSamples('craftsman'),
  // The private Jack Up the Vibe theme's four letters (LIVE-3165), for the jack-up-the-vibe Space's own mail.
  ...houseKitSamples('jack-up-the-vibe'),
  ...NEW_WORLD_EMAIL_TYPES.map((type) => ({ id: `new-world-${type}`, group: 'Spaces and campaigns' as const, run: () => { const k = newWorldKitEmailFrom(newWorldKitSpotlightContent('general')); return { to: TO, ...newWorldKitEmail(type, { ...SERVICES_BRAND, ...k.brand, accent: NEW_WORLD_EMAIL_TIDE }, k.facts) } } })),
  ...CYBERWITCH_EMAIL_TYPES.map((type) => ({ id: `cyberwitch-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...cyberwitchKitEmail(type, CYBERWITCH_BRAND) }) })),
  ...MINDLESS_EMAIL_TYPES.map((type) => ({ id: `mindless-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...mindlessKitEmail(type, MINDLESS_BRAND) }) })),
  ...SERVICES_EMAIL_TYPES.map((type) => ({ id: `services-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...servicesKitEmail(type, SERVICES_BRAND) }) })),
  ...COPPER_ARMORY_EMAIL_TYPES.flatMap((type) => (['night', 'day'] as const).map((mode) => ({ id: `copper-armory-${type}${mode === 'day' ? '-day' : ''}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...copperArmoryKitEmail(type, mode, COPPER_ARMORY_BRAND) }) }))),
  ...ALLOY_EMAIL_TYPES.map((type) => ({ id: `alloy-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...alloyKitEmail(type, 'gold', ALLOY_BRAND) }) })),
  ...MELD_EMAIL_TYPES.map((type) => ({ id: `meld-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...meldKitEmail(type, MELD_BRAND) }) })),
  ...COWORK_EMAIL_TYPES.map((type) => ({ id: `cowork-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...coworkKitEmail(type, COWORK_BRAND) }) })),
  ...HOF_EMAIL_TYPES.map((type) => ({ id: `hearts-on-fire-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...hofKitEmail(type, HOF_BRAND) }) })),
  ...CELESTIAL_EMAIL_TYPES.map((type) => ({ id: `celestial-kit-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...celestialKitEmail(type, CELESTIAL_BRAND, CELESTIAL_FACTS[type]) }) })),
  ...CT_EMAIL_TYPES.map((type) => ({ id: `celestial-table-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...celestialTableKitEmail(type, CT_BRAND) }) })),
  ...SHEAR_EMAIL_TYPES.map((type) => ({ id: `shear-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...shearKitEmail(type, SHEAR_BRAND, SHEAR_FACTS[type]) }) })),
  ...BOUTIQUE_EMAIL_TYPES.map((type) => ({ id: `boutique-${type}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...boutiqueKitEmail(type, BOUTIQUE_BRAND, BOUTIQUE_FACTS[type]) }) })),
  ...TRAVEL_EMAIL_TYPES.flatMap((type) => (['day', 'night'] as const).map((mode) => ({ id: `travel-${type}${mode === 'night' ? '-night' : ''}`, group: 'Spaces and campaigns' as const, run: () => ({ to: TO, ...travelKitEmail(type, mode, TRAVEL_BRAND, TRAVEL_FACTS[type]) }) }))),
]
