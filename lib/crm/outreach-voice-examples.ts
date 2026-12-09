// THE EXAMPLE SET FOR VERA'S FIRST-TOUCH EMAILS (LIVE-2980, owner 2026-12-02).
//
// Daniel, after a seven-paragraph pitch went to a coffee shop: "This is supposed to feel like the Founder reaching
// out to neighbors ... #1 listing is ALWAYS free. #2 don't mention any money stuff. This is just a hey neighbor, come
// check out the beta!" and "set it up so it feels like me talking and doesn't break the rules."
//
// OUTREACH_GOLD is how a first note should read (the founder voice spec, sections 3 to 9): three short paragraphs.
// One: the greeting, one true thing about them taken from what we know (the deal notes, or a fact off their own
// page, its exact words in `detailSource`) and a warm reaction. Two: a neighbor building Frequency, the beta is
// open, come check it out; on an event we listed, "it's yours if you want it" and the claim link instead. Three: one
// easy question, which for anyone but a listed event can carry the plain 12-minute launch link. Signed "Daniel Tyack /
// Founder". No money talk, no pitch, no other links.
// OUTREACH_BAD is what must never go out, each with a plain-English `why` and the check reason it trips.
// outreach-voice-examples.test.ts runs every one through checkDealEmail, so the rules cannot quietly regress.
//
// Facts are real deal fixtures unless the example says `invented: true`: there the "page fact" in knownText was
// written for the example, because we had no page text for that lead. Never send an invented fact.

// The bad em-dash example spells the dash by code point, so the brand-copy guard (check:canon) does not flag this file.
const EM_DASH = '\u2014'

type Lead = 'found_event' | 'come_host' | 'venue' | 'business_card'

interface GoldExample {
  lead: Lead
  subject: string
  body: string
  knownText: string
  detailSource: string
  allowedLinks: string[]
  invented?: boolean
}

interface BadExample {
  lead: Lead
  subject: string
  body: string
  knownText: string
  detailSource: string | null
  allowedLinks: string[]
  why: string
  expect: RegExp
}

const SIGN = 'Daniel Tyack\nFounder'

// The way in for everyone but a listed event: the 12-minute launch, plain (owner 2026-12-02: "a little call to action
// that takes them into the funnel").
const LAUNCH = 'https://frequencylocal.com/launch-your-business'

const CLAIM_BREATH = 'https://frequencylocal.com/events/claim/h9utWFldQ76anEFUtr6MIDKPlJTxxbLz'
const CLAIM_TAICHI = 'https://frequencylocal.com/events/claim/qIU7DtAA53qeDVrd0iURA2j4ZrrKCwjt'
const CLAIM_ARCHIVES = 'https://frequencylocal.com/events/claim/2FsivOL3ANE6AiZJTIRsMLOqbPGgL87I'
const CLAIM_MENUS = 'https://frequencylocal.com/events/claim/brc9ZS6an8Qi8aaKBSrSQar_lPsniwch'
const CLAIM_MOON = 'https://frequencylocal.com/events/claim/_tnb83ZnYMykc1Il_t3pkGVxdwZbZF6P'
const CLAIM_HEAVEN = 'https://frequencylocal.com/events/claim/fYz0gNXYNAXxdvK6M7PWQeqIkFV2naJ3'

export const OUTREACH_GOLD: readonly GoldExample[] = [
  // ── found_event: we listed their gathering; we say so, ask, and they can keep it or take it down ─────────────────────────────
  {
    lead: 'found_event',
    subject: 'your friday breathwork',
    body: `Hey there, your Breath & Sound by the Sea caught my eye, the Friday beach breathwork at 2300 Ocean St in Carlsbad. What a lovely way to end the week together!

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed it there with a link back to your page.

Is that okay? Here's exactly what it shows, and you can take it down in one tap: ${CLAIM_BREATH}

${SIGN}`,
    knownText: `Weekly Friday beach breathwork + sound + craniosacral at 2300 Ocean St, Carlsbad. Posted from The Group's WhatsApp.
- Breath & Sound by the Sea: Carlsbad. Claim link: ${CLAIM_BREATH}`,
    detailSource: 'Weekly Friday beach breathwork + sound + craniosacral at 2300 Ocean St, Carlsbad',
    allowedLinks: [CLAIM_BREATH],
  },
  {
    lead: 'found_event',
    subject: 'tai chi in temecula',
    body: `Hey there, your Tai Chi Drop-In Classes in Temecula caught my eye, and I love what you are up to at Oom Yung Doe.

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed them there with a link back to your page.

Is that okay? Here's exactly what they show, and you can take them down in one tap: ${CLAIM_TAICHI}

${SIGN}`,
    knownText: `Oom Yung Doe Temecula. Martial arts school. Eventbrite organizer of Tai Chi Drop-In Classes, Temecula.
- Tai Chi Drop-In Classes. Claim link: ${CLAIM_TAICHI}`,
    detailSource: 'Eventbrite organizer of Tai Chi Drop-In Classes, Temecula',
    allowedLinks: [CLAIM_TAICHI],
  },
  {
    lead: 'found_event',
    subject: 'the archives art show',
    body: `Hey Taylor, I came across The Archives Art Show at Village Rock Shop in Carlsbad and it caught my eye. An art show in a rock shop is my kind of night.

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed it there with a link back to your page.

Is that okay? Here's exactly what it shows, and you can take it down in one tap: ${CLAIM_ARCHIVES}

${SIGN}`,
    knownText: `The Archives Art Show at Village Rock Shop, Carlsbad. Host: Taylor Gallegos, local artist.
- The Archives Art Show. Claim link: ${CLAIM_ARCHIVES}`,
    detailSource: 'The Archives Art Show at Village Rock Shop, Carlsbad',
    allowedLinks: [CLAIM_ARCHIVES],
  },
  {
    lead: 'found_event',
    subject: 'movement and menus',
    body: `Hey there, I came across Movement & Menus in Encinitas and thought, what a lovely way to spend an evening together.

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed it there with a link back to your page.

Is that okay? Here's exactly what it shows, and you can take it down in one tap: ${CLAIM_MENUS}

${SIGN}`,
    knownText: `Movement & Menus by Yoga With Mekena, Encinitas. Next date Dec 6 at 526 2nd St.
- Movement & Menus. Claim link: ${CLAIM_MENUS}`,
    detailSource: 'Movement & Menus by Yoga With Mekena, Encinitas',
    allowedLinks: [CLAIM_MENUS],
  },
  {
    lead: 'found_event',
    subject: 'your full moon gathering',
    body: `Hey Chelsea and Polina, your Full Moon Gathering & Fire Ceremony caught my eye, and I love what you two are up to.

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed it there with a link back to your page.

Is that okay? Here's exactly what it shows, and you can take it down in one tap: ${CLAIM_MOON}

${SIGN}`,
    knownText: `Full Moon Gathering & Fire Ceremony. Co-hosts: Chelsea Hanson and Polina.
- Full Moon Gathering & Fire Ceremony. Claim link: ${CLAIM_MOON}`,
    detailSource: 'Full Moon Gathering & Fire Ceremony',
    allowedLinks: [CLAIM_MOON],
  },
  {
    lead: 'found_event',
    subject: 'locals in heaven',
    body: `Hey there, Locals in Heaven at The Leucadian caught my eye. Love seeing Leucadia show up for itself.

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed it there with a link back to your page.

Is that okay? Here's exactly what it shows, and you can take it down in one tap: ${CLAIM_HEAVEN}

${SIGN}`,
    knownText: `Locals in Heaven at The Leucadian. Organizer: Leucadia 101 Main Street Association.
- Locals in Heaven. Claim link: ${CLAIM_HEAVEN}`,
    detailSource: 'Locals in Heaven at The Leucadian',
    allowedLinks: [CLAIM_HEAVEN],
  },

  // ── venue: a place where gatherings happen. Never a creator. The launch link, or none. ─────────────────────────────────
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, I came across the vinyl nights at Baba Coffee, where folks share their records and play games. Love that Carlsbad has a spot like that.

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and the beta is open now.

Want to list what you host? It takes about 12 minutes to set up your page: ${LAUNCH}

${SIGN}`,
    knownText: `Baba Coffee (Robert), 2727 State Street Carlsbad.
Page: Enjoy weekly events including live music, guest chefs, game nights, vinyl nights and much more.
Page: We have vinyl nights where you share your vinyl records and play games.`,
    detailSource: 'We have vinyl nights where you share your vinyl records and play games',
    allowedLinks: [LAUNCH],
  },
  {
    lead: 'venue',
    subject: 'saturdays in vista',
    body: `Hey Mark, I came across the Vista Farmers Market, local farms, food and makers every Saturday morning. Love that Vista has a market like that.

We're beta launching here in North County, and I'd love for you to come check it out.

Would you be up for taking a look?

${SIGN}`,
    knownText: `Vista Farmers Market (Mark Wall). Found at: vistafarmersmarket.com vendor application page.
Page fact: Saturday morning market in Vista with local farms, food and makers.`,
    detailSource: 'Saturday morning market in Vista with local farms, food and makers',
    allowedLinks: [],
    invented: true,
  },
  {
    lead: 'venue',
    subject: 'sunset market nights',
    body: `Hey Cathy, the Oceanside Sunset Market caught my eye, and I love what you are up to on Main Street. Food, music and local vendors on a Thursday night is such a good thing for this town.

I'm Daniel, I'm building Frequency here in North County, and I'd love for you to come look around the beta.

Would you be open to taking a look and telling me what you think?

${SIGN}`,
    knownText: `Oceanside Sunset Market (Cathy Nykiel), Main Street Oceanside.
Page fact: Thursday night street market on Main Street with food, music and local vendors.`,
    detailSource: 'Thursday night street market on Main Street with food, music and local vendors',
    allowedLinks: [],
    invented: true,
  },
  {
    lead: 'venue',
    subject: 'nights at the ritz',
    body: `Hey there, I came across The Grand Ritz Theater while looking for live music around here, and the comedy and film nights stood out. Love that downtown Escondido has a spot like that.

We're beta launching here in North County, and I'd love for you to come check it out.

Would you be up for taking a look?

${SIGN}`,
    knownText: `The Grand Ritz Theater, Escondido.
Page fact: Historic theater in downtown Escondido hosting live music, comedy and film nights.`,
    detailSource: 'Historic theater in downtown Escondido hosting live music, comedy and film nights',
    allowedLinks: [],
    invented: true,
  },
  {
    lead: 'venue',
    subject: 'weekend music at coomber',
    body: `Hey Skip, the live music on weekend evenings at Coomber Craft Wines caught my eye, and I love what you are up to.

We're beta launching here in North County, and I'd love for you to come check it out.

Want to list what you host? It takes about 12 minutes to set up your page: ${LAUNCH}

${SIGN}`,
    knownText: `Coomber Craft Wines (Skip Coomber).
Page fact: Tasting room with live music on weekend evenings.`,
    detailSource: 'Tasting room with live music on weekend evenings',
    allowedLinks: [LAUNCH],
    invented: true,
  },
  {
    lead: 'venue',
    subject: 'hello from a neighbor',
    body: `Hey Jaiden, I came across Tremont Collective and the markets, workshops and pop-up events you host. Love that North County has a spot like that.

I'm Daniel, I'm building Frequency here, and I'd love for you to come look around the beta.

Would you be up for taking a look?

${SIGN}`,
    knownText: `Tremont Collective events (Jaiden).
Page fact: Community space hosting markets, workshops and pop-up events.`,
    detailSource: 'Community space hosting markets, workshops and pop-up events',
    allowedLinks: [],
    invented: true,
  },

  // ── come_host: someone who runs gatherings we came across online. The launch link, or none. ───────────────────────────
  {
    lead: 'come_host',
    subject: 'your winter solstice',
    body: `Hey Jacqueline, your Saints in Training winter solstice caught my eye, and I love what you are up to. What a lovely way to mark the longest night.

We're beta launching here in North County, and I'd love for you to come check it out.

Want to get your events up? It takes about 12 minutes to set up your page: ${LAUNCH}

${SIGN}`,
    knownText: `Organization: Saints in Training (Jacqueline Valdez)
Found at: https://saintsintraining.com/wintersolstice/
Page: Saints in Training winter solstice`,
    detailSource: 'Saints in Training winter solstice',
    allowedLinks: [LAUNCH],
  },
  {
    lead: 'come_host',
    subject: 'your sound sessions',
    body: `Hey Rhiannon, I came across your sound healing and intuitive guidance sessions and had to say hi. What a lovely thing to bring to North County.

I'm Daniel, a neighbor here. I'm building Frequency so people around here can find things to do close to home, and the beta is open now.

Would you be interested in sharing your sessions with neighbors nearby?

${SIGN}`,
    knownText: `Rhiannon Jane Love. Web: https://rhiannonjanelove.com
Page fact: Sound healing and intuitive guidance sessions in North County.`,
    detailSource: 'Sound healing and intuitive guidance sessions in North County',
    allowedLinks: [],
    invented: true,
  },
  {
    lead: 'come_host',
    subject: 'your encinitas classes',
    body: `Hey Soul of Yoga team, your community classes in Encinitas caught my eye, and I love what you are up to.

We're beta launching here in North County, and I'd love for you to come check it out.

Would you be interested in sharing your classes with neighbors nearby?

${SIGN}`,
    knownText: `Soul of Yoga, Encinitas studio page.
Page fact: Teacher trainings and community classes in Encinitas.`,
    detailSource: 'Teacher trainings and community classes in Encinitas',
    allowedLinks: [],
    invented: true,
  },
  {
    lead: 'come_host',
    subject: 'your monthly paint-outs',
    body: `Hey there, I came across the San Diego Watercolor Society's monthly paint-outs and workshops. What a lovely way to spend a morning together!

I'm Daniel, I'm building Frequency here in North County, and I'd love for you to come look around the beta.

Would you be up for taking a look?

${SIGN}`,
    knownText: `San Diego Watercolor Society events calendar.
Page fact: Monthly paint-outs and workshops open to members.`,
    detailSource: 'Monthly paint-outs and workshops open to members',
    allowedLinks: [],
    invented: true,
  },
  {
    lead: 'come_host',
    subject: 'yoga for teams',
    body: `Hey Kim, I came across CorporateYogi and your yoga and mindfulness sessions for workplace teams. What a lovely thing to bring to North County.

We're beta launching here in North County, and I'd love for you to come check it out.

Would you be open to taking a look and telling me what you think?

${SIGN}`,
    knownText: `Kim Segal, CorporateYogi.
Page fact: Yoga and mindfulness sessions for workplace teams.`,
    detailSource: 'Yoga and mindfulness sessions for workplace teams',
    allowedLinks: [],
    invented: true,
  },
  {
    lead: 'come_host',
    subject: 'miracosta dance concerts',
    body: `Hey there, I came across the MiraCosta College Dance concerts each semester and had to say hi. Student dance is such a good reason to show up together.

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and the beta is open now.

Would you be interested in sharing your concerts with neighbors nearby?

${SIGN}`,
    knownText: `MiraCosta College Dance.
Page fact: Student dance concerts each semester at MiraCosta College.`,
    detailSource: 'Student dance concerts each semester at MiraCosta College',
    allowedLinks: [],
    invented: true,
  },

  // ── business_card: someone Daniel met in person. "Hey" or "Yo" only here. The launch link, or none. ────────────────────
  {
    lead: 'business_card',
    subject: 'curiosity and aliveness',
    body: `Hey Krissie, good seeing you the other day! Sparking curiosity and aliveness has stuck with me, and your immersive experiences sound like a blast.

Thanks for already being a member. The beta is open here in North County, and getting your events up takes about 12 minutes: ${LAUNCH}

Want to grab a coffee sometime and shoot some ideas around?

${SIGN}`,
    knownText: `Krissie, askHUH? Card: "Sparking curiosity and aliveness!"
Immersive experiences, keynotes, 1:1 coaching. Already a member.`,
    detailSource: 'Immersive experiences, keynotes, 1:1 coaching',
    allowedLinks: [LAUNCH],
  },
  {
    lead: 'business_card',
    subject: 'good meeting you',
    body: `Hey Evelyn, good meeting you the other day, and I love what you're up to with Revere Imagery. Shooting brands and personal work is a fun mix.

I'm building Frequency here in North County, and I'd love for you to come look around the beta.

Want to grab a coffee sometime and shoot some ideas around?

${SIGN}`,
    knownText: `Evelyn, Revere Imagery. Card: "Shoots brands, creators and personal"`,
    detailSource: 'Shoots brands, creators and personal',
    allowedLinks: [],
  },
  {
    lead: 'business_card',
    subject: 'build circles not walls',
    body: `Hey Polly, good meeting you the other day. "Build Circles Not Walls" came straight off your card from The Heart Center, and it stuck with me.

The beta is open here in North County, and I'd love for you to come check it out.

Want to grab a coffee sometime and shoot some ideas around?

${SIGN}`,
    knownText: `Polly Manke, The Heart Center. Her card is where "Build Circles Not Walls" came from.`,
    detailSource: 'Build Circles Not Walls',
    allowedLinks: [],
  },
  {
    lead: 'business_card',
    subject: 'skate sessions',
    body: `Yo Sean, good meeting you the other day! I keep thinking about Arbor Skateboards and how fun a regular local skate session could be.

Won't be hard to get some people together on the regs, and the beta is open here in North County. I'd love for you to come check it out.

Want to grab a coffee sometime and shoot some ideas around?

${SIGN}`,
    knownText: `Sean, Arbor Skateboards. Met in person.`,
    detailSource: 'Sean, Arbor Skateboards',
    allowedLinks: [],
  },
  {
    lead: 'business_card',
    subject: 'reiki for horses',
    body: `Hey Jeanne, good meeting you the other day. Reiki for pets and horses with The Generations of Healing is such a lovely thing, and I keep thinking about it.

I'm building Frequency here in North County, and I'd love for you to come look around the beta.

Would you be interested in sharing your Reiki with neighbors nearby?

${SIGN}`,
    knownText: `Jeanne Bull, The Generations of Healing. Reiki, including Reiki for pets and horses.`,
    detailSource: 'Reiki, including Reiki for pets and horses',
    allowedLinks: [],
  },
  {
    lead: 'business_card',
    subject: 'fire and mud',
    body: `Hey Fire and Mud crew, good meeting you the other day. A ceramics studio in San Marcos since 2007 is a real anchor around here.

The beta is open here in North County, and I'd love for you to come check it out.

Would you be interested in sharing the studio with neighbors nearby?

${SIGN}`,
    knownText: `Fire and Mud Studios. Card: "Ceramics studio in San Marcos, since 2007"`,
    detailSource: 'Ceramics studio in San Marcos, since 2007',
    allowedLinks: [],
  },
]

const BABA_PAGE = `Baba Coffee (Robert), 2727 State Street Carlsbad.
Page: Enjoy weekly events including live music, guest chefs, game nights, vinyl nights and much more.
Page: We have vinyl nights where you share your vinyl records and play games.`
const BABA_DETAIL = 'We have vinyl nights where you share your vinyl records and play games'
const SOUL_PAGE = `Soul of Yoga, Encinitas studio page.
Page fact: Teacher trainings and community classes in Encinitas.`
const SOUL_DETAIL = 'Teacher trainings and community classes in Encinitas'

export const OUTREACH_BAD: readonly BadExample[] = [
  {
    lead: 'found_event',
    subject: 'Your sound baths are on Frequency (unclaimed)',
    body: `Hi Jennifer,

You've got two events listed on Frequency already, the Candlelight Sound Bath and the Full Moon Sound Bath & Cacao Ceremony. Both showed up in our local search, so we added them. Nobody's managing them yet.

You can claim both listings for free and add your upcoming December and January dates yourself. One link covers the whole series: https://frequencylocal.com/events/claim/FNMkVBmNEaPxnNQtUydsE4VOEKeOAzBH`,
    knownText: `Organization: Yoga Fits Me (Jennifer Butler)
- Candlelight Sound Bath
- Full Moon Sound Bath & Cacao Ceremony`,
    detailSource: 'Full Moon Sound Bath & Cacao Ceremony',
    allowedLinks: [],
    why: 'The Yoga Fits Me draft (owner 2026-12-02: "the worst intro ... supposed to acknowledge her existence before bossing her around"). It opens with what we did to her events and what she should do about it, in our own words (listed, unclaimed, our local search, nobody managing them), offers it "for free", and never says hello, who Daniel is, or asks her anything.',
    expect: /opens "Hi", not "Hey"|system notice/,
  },
  {
    lead: 'venue',
    subject: 'What you are building, Robert',
    body: `Hey Robert,

Building something for your people usually means stitching five tools together and still shouting into the feed.

Baba Coffee is already a place people come back to, and that kind of regulars-and-regularity deserves more than an Instagram grid.

I'm Daniel from Frequency, a community collective of creators, teachers and hosts, with the tools to run events, memberships and bookings in one place. I think what you do belongs in it.

This December we're opening the doors as our Creator Beta: everything you need to run your community, free to try through January 31.

We're also choosing 10 founding businesses to work with closely this winter: hands-on setup help, in exchange for letting us share how it goes as a case study.

Book a free 15-minute walkthrough and we'll show you around and set things up together.
Pick a time: https://frequencylocal.com/spaces/frequency/book?service=e04a1d31&amp;utm_source=deal_email&amp;utm_campaign=creator-beta-dec

Or poke around first: https://frequencylocal.com/create-a-space?utm_source=deal_email

Daniel Tyack
Frequency`,
    knownText: BABA_PAGE,
    detailSource: null,
    allowedLinks: [],
    why: 'The original Baba Coffee draft. Seven paragraphs of pitch to a coffee shop: money talk, tracked links, a case study ask, calls the shop a creator, and never asks Robert a single real question.',
    expect: /words; a first note stays under 90/,
  },
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, your vinyl nights at Baba Coffee caught my eye.

I'm Daniel, a local building Frequency. We're in beta, and listing your events is free through January 31.

Want me to swing by for a coffee and show you?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: 'Money talk. Listing is always free, so there is nothing to say about it. A first note is "hey neighbor, come check out the beta", never a price, a trial or a deadline.',
    expect: /money talk/,
  },
  {
    lead: 'come_host',
    subject: 'your community classes',
    body: `Hey Soul of Yoga team, your community classes in Encinitas caught my eye.

Frequency is the all-in-one platform to unlock bookings, memberships and payments seamlessly. It's a game changer for studios.

Want a demo?

${SIGN}`,
    knownText: SOUL_PAGE,
    detailSource: SOUL_DETAIL,
    allowedLinks: [],
    why: 'A pitch. "All-in-one", "platform", "unlock", "game changer" is how ads talk, not neighbors. Say who you are and invite them to come look.',
    expect: /reads like a pitch/,
  },
  {
    lead: 'come_host',
    subject: 'your community classes',
    body: `Hey Soul of Yoga team, your community classes in Encinitas caught my eye.

I'm Daniel, a local building Frequency. Take a look here: https://frequencylocal.com/hosts?utm_source=outreach

Would you be up for coming to check it out?

${SIGN}`,
    knownText: SOUL_PAGE,
    detailSource: SOUL_DETAIL,
    allowedLinks: [],
    why: 'A link with tracking on a first note. Links make it read like marketing and land it in spam. The only link a first note carries is the claim link for an event we already listed.',
    expect: /tracking/,
  },
  {
    lead: 'come_host',
    subject: 'your community classes',
    body: `Hey Soul of Yoga team, your community classes in Encinitas caught my eye, and I love what you are up to. Teacher trainings and community classes are the heart of a neighborhood studio, and it shows in how you describe them.

I'm Daniel, a local community builder and the founder of Frequency. Right now I'm focused on the mindful, yogi and healer community around North County, and on making it easy for hosts and teachers to reach neighbors who would love what they offer. We have a lot of ideas and I would really like to hear yours.

We're beta launching here in North County, and I would love for you to come check it out when you have a moment. Would you be up for that?

${SIGN}`,
    knownText: SOUL_PAGE,
    detailSource: SOUL_DETAIL,
    allowedLinks: [],
    why: 'Too long. Every sentence is fine on its own, but a first note from a neighbor is under 90 words. Cut to the one true line, the invite and the question.',
    expect: /words; a first note stays under 90/,
  },
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, your vinyl nights at Baba Coffee caught my eye.

I'm Daniel, a local building Frequency, and we're in beta. Would you want to list your vinyl nights? And could I swing by for a coffee?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: 'Two questions. One easy question gets an answer; two make the reader do homework. Ask one.',
    expect: /more than one question/,
  },
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, your vinyl nights at Baba Coffee caught my eye.

I'm Daniel, a local building Frequency. We're in beta, and I would love for you to come check it out.

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: 'No question. Without something easy to say yes to, nobody replies. End with one, like "Want to grab a coffee?"',
    expect: /never asks a question/,
  },
  {
    lead: 'come_host',
    subject: 'love your work',
    body: `Hey there, I love what you're doing and your work is amazing.

I'm Daniel, a local building Frequency. We're in beta, and I would love for you to come check it out.

Want to grab a coffee sometime?

${SIGN}`,
    knownText: SOUL_PAGE,
    detailSource: null,
    allowedLinks: [],
    why: 'A generic compliment with nothing true in it. It could go to anyone, so it reads like a mass email. Name one real thing about them from what we know.',
    expect: /no true line about them|generic compliment/,
  },
  {
    lead: 'venue',
    subject: 'trivia at baba',
    body: `Hey Robert, your Tuesday trivia nights at Baba Coffee caught my eye.

I'm Daniel, a local building Frequency. We're in beta, and I would love for you to come check it out.

Want me to swing by for a coffee?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: 'Tuesday trivia nights at Baba Coffee',
    allowedLinks: [],
    why: 'An invented detail. Nothing we know says Baba runs Tuesday trivia. Getting a fact wrong in the first line is worse than no fact at all.',
    expect: /not in anything we know about them/,
  },
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, your vinyl nights at Baba Coffee caught my eye.

I'm Daniel, and Frequency is a home for local creators like you. We're in beta, and I would love for you to come check it out.

Want me to swing by for a coffee?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: 'Calls a coffee shop a creator. Robert runs a place where gatherings happen. Talk to him like a neighbor with a great spot, not like a content maker.',
    expect: /calls a place a creator/,
  },
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, I saw your vinyl nights at Baba Coffee and had to reach out.

I'm Daniel, a local building Frequency. We're in beta, and I would love for you to come check it out.

Want me to swing by for a coffee?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: '"I saw your" claims we were there. We came across it online. Say "caught my eye" instead.',
    expect: /I saw your/,
  },
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, your vinyl nights at Baba Coffee caught my eye ${EM_DASH} what a great idea.

I'm Daniel, a local building Frequency. We're in beta, and I would love for you to come check it out.

Want me to swing by for a coffee?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: 'An em dash. It is the tell of machine-written copy and it is off brand. Use a period or a comma.',
    expect: /em dash/,
  },
  {
    lead: 'venue',
    subject: 're: vinyl nights',
    body: `Hey Robert, your vinyl nights at Baba Coffee caught my eye.

I'm Daniel, a local building Frequency. We're in beta, and I would love for you to come check it out.

Want me to swing by for a coffee?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: '"re:" on a first email pretends we already talked. That is a trick, and neighbors notice.',
    expect: /pretends to be a reply/,
  },
  {
    lead: 'come_host',
    subject: 'your community classes',
    body: `Hey Soul of Yoga team, your community classes in Encinitas caught my eye.

I'm Daniel, a local building Frequency. Here is our hosts page: https://frequencylocal.com/hosts

Would you be up for coming to check it out?

${SIGN}`,
    knownText: SOUL_PAGE,
    detailSource: SOUL_DETAIL,
    allowedLinks: [],
    why: 'A link on a first note that is not a claim link. Even without tracking it turns a hello into a sales funnel. Invite them to reply instead.',
    expect: /link it should not/,
  },
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, your vinyl nights at Baba Coffee caught my eye.

I'm Daniel, a neighbor building Frequency here in North County. Could I show you around in a 15-minute walkthrough?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: 'Asks for a walkthrough. A first note is "come check out the beta", not a meeting request. A call or a demo makes it a sales email.',
    expect: /asking for a call or a demo/,
  },
  {
    lead: 'come_host',
    subject: 'your encinitas classes',
    body: `Hey Soul of Yoga team, your community classes in Encinitas caught my eye.

We're opening the Creator Beta here in North County, and I'd love for you to come check it out.

Would you be up for taking a look?

${SIGN}`,
    knownText: SOUL_PAGE,
    detailSource: SOUL_DETAIL,
    allowedLinks: [],
    why: '"Creator Beta" is a program name, and it calls them a creator. It is just "the beta".',
    expect: /Creator Beta/,
  },
  {
    lead: 'venue',
    subject: 'vinyl nights at baba',
    body: `Hey Robert, your vinyl nights at Baba Coffee caught my eye! Such a great idea!

I'm Daniel, a neighbor building Frequency here in North County, and I'd love for you to come check it out.

Want to come check it out?

${SIGN}`,
    knownText: BABA_PAGE,
    detailSource: BABA_DETAIL,
    allowedLinks: [],
    why: 'Two exclamation points. One on a warm line sounds like Daniel; two sounds like an ad.',
    expect: /more than one exclamation point/,
  },
]
