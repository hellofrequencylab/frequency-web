import { articleTemplate, type ArticleSpec } from '@/lib/page-editor/templates/article'
import { HOST_CTA_LABEL } from '@/lib/site'

// ─────────────────────────────────────────────────────────────────────────────
// HOW TO START A CIRCLE — the FIRST seeker article enrolled in the page editor
// (UX-MATURITY-PLAN Lift 5d, ADR-1068). SEO pillar on the Leader track
// (CONTENT-VOICE §7b.2): how to start a Circle, how to start a community group,
// how to run a recurring meetup that does not fizzle.
//
// This file is a SPEC, not a document. The document is assembled by
// `articleTemplate` (templates/article.ts), which owns the CONTENT-VOICE §10.9
// article grammar — question H2s, the direct answer first, one concept per
// section, an FAQ, and the schema each block carries. Nothing structural is
// decided here; only the words.
//
// LIVE-3565 (owner 2026-12-11) ADDED to this copy and cut nothing: a circle photo in the hero, two
// answer sections up top (what a Circle is, why circles matter), the first-gathering format, where to
// meet (North County named once, the audience left wide), and five more FAQ answers. Every question,
// step and answer below that predates it is unchanged.
//
// EVERY STRING BELOW IS THE COPY THE CODED ROUTE SHIPPED, verbatim. The conversion
// moved words between renderers; it did not rewrite them. Block for block, in order:
//   PhotoHero        → Hero                      (hero)
//   Lead + Body      → Text                      (answer + intro)
//   PullQuote        → Statement                 (openingBeat)
//   Section 1        → Heading + Text            (+ MediaText beat, was ZigZag)
//   Section 2        → Heading + Text            (+ DawnHowToSteps, was Steps)
//                                                (+ Statement beat, was Statement)
//   Section 3        → Heading + Text + Buttons  (+ MediaText beat, was ZigZag)
//   Section 4        → Heading + Text
//   Section 5        → Heading + Text + Buttons
//   FaqList          → Accordion
//   BetaCTA          → CallToAction
//
// THE FOUR SCHEMA NODES, and who emits each one now (none from the route body):
//   · Article   — app/(marketing)/how-to-start-a-circle/page.tsx passes the page's
//                 own TITLE / DESCRIPTION / dates / three images to <BlockDocJsonLd>,
//                 so the node is unchanged from the coded page.
//   · HowTo     — the DawnHowToSteps block, built from `howTo` below. `intro` is the
//                 page DESCRIPTION on purpose: the block feeds it to the HowTo
//                 `description`, which is what the coded howToSchema passed.
//   · FAQPage   — the Accordion block, from `faq` below.
//   · Breadcrumb — still the route's own <JsonLd>.
//
// Images: the three real-gathering photos are the multimodal AIO signal (§8b) and the
// E-E-A-T proof (§8e). All three are still ON the page (hero + two media beats) and
// all three are still in the Article node.
// ─────────────────────────────────────────────────────────────────────────────

// LIVE-3565 (owner 2026-12-11, "a better hero, with a picture of people in a circle"): the hero is a real
// North County Circle sitting together on a coastal terrace. It is also this page's share card photo
// (lib/og/page-cards.ts), so the preview and the page now open on the same picture. Static public asset,
// not a stored upload, so next/image serving it is fine (PERF-012 is about stored uploads).
// LIVE-3566 (owner 2026-12-11: "ZERO CTAs to start a circle ... make sure they can actually start a circle").
// The one door into the Circle builder. /circles/new is members-only, so the link goes through /join with
// `next`: a new visitor signs up and lands in the builder, a signed-in member is sent straight there.
const START_CIRCLE_HREF = '/join?next=/circles/new'
// The Starter Circles gallery (ready plans with the format written out), through the same door.
const STARTERS_HREF = '/join?next=/circles/templates'

const HERO_IMAGE = '/images/site/meditation-circle-outdoor.jpg'
const ROOM_IMAGE = '/images/site/mens-group.jpg'
const TABLE_IMAGE = '/images/site/community-dinner.jpg'

/** The page's meta description. Also the HowTo `description`, exactly as the coded
 *  route passed it, so the node does not change on conversion. */
const DESCRIPTION =
  'How to start a Circle: pick one thing, set a standing time, invite a few people, and run the same simple format until the same faces come back.'

// THE STRIP-DOWN (owner, 2026-12-02, LIVE-2829): a search article keeps its substance (every question H2,
// the five HowTo steps, every FAQ answer) and loses only fluff, repetition and stacked CTAs. The reader
// wants to gather people, and hosting a Circle is free with Crew, so the close is the one paid step that
// unlocks it: Join Crew, to /pricing. The "never take a cut" and "one honest price" lines go (no price,
// fee or percentage is typed), the room imagery goes, and each section keeps at most one link.
export const spec: ArticleSpec = {
  slug: 'how-to-start-a-circle',
  // A how-to: sticky side headings beside checklist panels, and the five steps as a timeline.
  design: 'manual',
  eyebrow: 'For the natural connector',
  title: 'How to start a Circle',
  subtitle:
    'You keep wishing this town had more going on. You can be the reason it does. Starting a Circle is smaller than it sounds: one thing, a standing time, a few people.',
  image: HERO_IMAGE,
  alt: 'A large circle of people sitting on cushions and blankets on a terrace by the ocean, palm trees behind them',
  heroCtaLabel: HOST_CTA_LABEL,
  heroCtaHref: START_CIRCLE_HREF,
  heroSecondaryLabel: 'See how Circles work',
  heroSecondaryHref: '/the-community',

  answer:
    'To start a Circle, pick one simple thing to do together, set a standing time, and invite a few people to the first one. You are not building a community. You are starting one small group that meets again.',
  intro:
    'The instinct is to plan something big. What works is smaller: one activity, the same time each week, and a handful of people you would like to see again. Yoga in the park, a breathwork sit, a Saturday hike, a supper table: get it repeating and the group builds from the people who keep showing up.',
  openingBeat: {
    kind: 'statement',
    text: 'You do not have to build a community. Host one Circle. We hand you the format.',
    accent: 'Host one Circle. We hand you the format.',
  },

  // The steps sit after section 2, exactly where the coded page put them, so the
  // reading order is unchanged by the conversion.
  // LIVE-3565 put two answer sections ahead of it (what a Circle is, why circles matter), so the count moved
  // from 2 to 4 and the steps still follow "What are the steps to start a Circle?".
  howToAfter: 4,

  sections: [
    // LIVE-3565: the definition, written to be quoted whole by an answer engine (what a Circle is, its
    // size, its shape) and the reason the page exists, before the how. Added, nothing above or below cut.
    {
      question: 'What is a Circle?',
      answer:
        'A Circle is a small group of people, usually three to twelve, who meet at a regular time around one shared thing: a walk, a meal, a practice, a conversation. It is smaller than a club and steadier than an event. The same faces, on a rhythm, by name.',
      body: 'Most Circles meet in person, in a park, on a beach, in a backyard or a studio, and some meet on a call. What makes it a Circle is the shape, not the place: everyone sits where they can see everyone else, nobody is at the front, and each person gets a turn.',
    },
    {
      question: 'Why do circles matter?',
      answer:
        'Because people need a few places where they are known by name, and a circle is one of the oldest ways people have made one. No stage, no audience, no front row. Faces, turns and time.',
      body: 'People have sat in circles around fires and tables for as long as there have been people. The shape does something a crowd cannot: it puts everyone at the same distance from the middle, so nobody performs and nobody hides.\n\nMost of us have lost the standing places that used to do this: the porch, the congregation, the team, the regular table. About four in ten US adults say they feel lonely (Stanford, 2025). A Circle will not fix that on its own. It gives a handful of people one standing place to be known, and belonging has always started that way: small, on a rhythm, in person.',
      beat: {
        kind: 'statement',
        text: 'A circle has no front row. Everyone sits the same distance from the middle.',
        accent: 'Everyone sits the same distance from the middle.',
      },
    },
    {
      question: 'How many people do I need to start a group?',
      answer:
        'Three or four who actually show up beats a list of twenty who might. Start smaller than feels impressive.',
      body: 'A small group that shows up feels warm. A big list that half-empties feels like a flop even when six good people came. Invite a handful you want to see again, tell them exactly when and where, and let it grow from the people who come back.',
      beat: {
        kind: 'media',
        image: ROOM_IMAGE,
        alt: 'A small group of men standing together around a fire pit at night',
        eyebrow: 'What actually works',
        title: 'Consistency, not charisma.',
        body: 'Groups live or die on whether the time stays the same and the format is simple enough to repeat without you performing.\n\nPick a day, keep it, and run the same light shape each time. A steady, ordinary rhythm turns strangers into regulars faster than any amount of energy.',
        side: 'left',
      },
    },
    {
      question: 'What are the steps to start a Circle?',
      answer:
        'Pick one thing, set a standing time, invite a few people, run the same simple format, and keep showing up. Five plain steps:',
      links: [{ label: HOST_CTA_LABEL, href: START_CIRCLE_HREF, variant: 'primary' }],
      beat: {
        kind: 'statement',
        text: 'You do not have to get it perfect. You have to hold the same time twice.',
        accent: 'You have to hold the same time twice.',
      },
    },
    // LIVE-3565: the first gathering, as a plain run of five moments. `steps`, not `howTo`: one HowTo node
    // per page stays the claim, and this is a format, not a second guide.
    {
      question: 'What happens at a first Circle gathering?',
      answer:
        'Keep the first one simple: a welcome, a short opening round, the thing you came to do, a closing round, and the next date said out loud before anyone leaves. An hour to two is plenty.',
      body: `Want the plan written out? Each [Starter Circle](${STARTERS_HREF}) comes with one you can copy.`,
      steps: [
        {
          name: 'Welcome people as they arrive',
          text: 'Learn names at the door. Ask one person to greet newcomers, so nobody stands alone wondering if they are in the right place.',
        },
        {
          name: 'Open with a round',
          text: 'Go around the circle once. A name and one line: how you are arriving, or why you came. Short enough that anyone can say it.',
        },
        {
          name: 'Do the one thing',
          text: 'The walk, the meal, the sit, the song. This is most of the time together, and it is why people came.',
        },
        {
          name: 'Close with a round',
          text: 'One more turn each: a word or a line about what they are taking with them. It ends the gathering on purpose instead of letting it drift.',
        },
        {
          name: 'Say the next date before anyone leaves',
          text: 'Same time, same place, said out loud. The next date is what turns one good afternoon into a Circle.',
        },
      ],
    },
    {
      question: 'Why do most community groups fizzle out?',
      answer:
        'Because they lean on one person’s energy instead of a structure anyone can keep. Groups die from inconsistency and burnout, not from a quiet host.',
      body: `When the whole thing rides on one person, it ends the first time they are tired, traveling, or having a hard month. A fixed time and a simple, repeatable format take the weight off, so the Circle survives an off night. [See the Starter Circles we hand new hosts](${STARTERS_HREF}).`,
      beat: {
        kind: 'media',
        image: TABLE_IMAGE,
        alt: 'Friends gathered around a long table at night under string lights',
        eyebrow: 'Where this lands',
        title: 'We hand you the rails.',
        body: 'A Circle on Frequency is this small repeating group, with the format, the rhythm and the simple opening and closing already built.\n\nYou bring the one thing you want to gather around and the few people you want there. We hand you the structure that keeps it going after the first burst of energy fades.',
        side: 'right',
        ctaLabel: HOST_CTA_LABEL,
        ctaHref: START_CIRCLE_HREF,
      },
    },
    // LIVE-3565: where to meet, with the local truth stated once (Frequency began in North County San Diego)
    // and the audience left wide (any town, or a call). One link, to the North County hub.
    {
      question: 'Where should a Circle meet?',
      answer:
        'Somewhere free, easy to find and the same every time: a park, a beach, a backyard, someone’s home, a library meeting space, or a cafe or studio that likes having regulars.',
      body: `Pick a place people can find the second time without a map, with space to sit in a circle and quiet enough to hear each other. Ask a local business before you arrive with twelve people. Many are glad to host a regular group on a quiet weekday evening.\n\nFrequency started in North County San Diego, where people gather on beach bluffs, in backyards, parks and studios from Oceanside to Encinitas. The shape travels: it works the same in any town, and on a call. [See what is on in North County](/north-county-san-diego), or [start a Circle](${START_CIRCLE_HREF}) where you are.`,
    },
    {
      question: 'What does it cost to start a Circle?',
      answer: 'People join free. Host with Crew, at a price you pick. You pay when you start charging.',
      body: 'Crew is pay what you want, and it is what lets you host a Circle. If your Circle later grows into something you sell tickets or classes through, that is when a Space on Business comes in. Every plan is on the [pricing page](/pricing).',
    },
    {
      question: 'Where to start',
      answer:
        'Look at the Circles already meeting near you to see the shape of it, then pick one thing, one time, and a few people, and hold your first one. If you would rather find your people before you host, start there instead.',
      body: 'See [the Circles already meeting near you](/discover/circles). For the longer guide, from a first gathering to a group that runs itself, read [how to build community](/how-to-build-community).',
      links: [{ label: HOST_CTA_LABEL, href: START_CIRCLE_HREF, variant: 'primary' }],
    },
  ],

  howTo: {
    name: 'How to start a Circle',
    intro: DESCRIPTION,
    steps: [
      {
        name: 'Pick one thing, not a community',
        text: 'Choose a single, simple thing the group does together: a walk, a dinner, a book, a morning swim. One activity people can show up for without explaining themselves. You are not founding an organization, you are starting one repeating group.',
      },
      {
        name: 'Set a standing time and keep it',
        text: 'Pick a day and time and repeat it without asking. The same Tuesday, on a rhythm you can keep. A standing slot beats a perfect one because friendship runs on repeats, and a moving target gives you none.',
      },
      {
        name: 'Invite a few people, not everyone',
        text: 'Personally ask five or six people you would actually like to see again. A small group that shows up is warmer than a big list that does not. Tell them exactly when, where, and what you will do, so saying yes is easy.',
      },
      {
        name: 'Run the same simple format',
        text: 'Open the same way, do the thing, close the same way. A light, repeatable shape lets people relax into it instead of wondering what is happening. The format carries the night so you do not have to perform host.',
      },
      {
        name: 'Show up again, especially when it is small',
        text: 'The second and third meetings are where a Circle either becomes real or quietly dies. Some nights two people come. Hold the time anyway. Consistency, not charisma, is what turns strangers into regulars.',
      },
    ],
  },

  faq: [
    // LIVE-3565: five questions added (what a Circle is, Circle vs meetup, where to meet, a small turnout,
    // online). The seven that were here stay, word for word.
    {
      q: 'What is a Circle?',
      a: 'A Circle is a small group, usually three to twelve people, that meets at a regular time around one shared activity, like a walk, a meal, a practice or a conversation. Everyone sits where they can see each other, nobody is at the front, and the same people come back. It is smaller than a club and steadier than a one-off event.',
    },
    {
      q: 'How do I start a Circle?',
      a: 'Pick one simple thing to do together, set a standing time, and personally invite five or six people to the first one. Do not try to build a whole community. Start one small repeating group around a single activity, run the same easy format, and come back next time. The group is built from the repeats, not from the launch.',
    },
    {
      q: 'How many people do I need to start a group?',
      a: 'Three or four who actually show up beats a list of twenty who might. A small group that shows up feels warm; a big list that half-empties feels like a failure even when it is not. Start tiny on purpose and let it grow from people who came twice.',
    },
    {
      q: 'How often should a Circle meet?',
      a: 'Weekly or every other week, on the same day, is the sweet spot. Often enough that faces stay familiar between meetings, rare enough that you can keep the commitment for months. The exact cadence matters far less than keeping it the same.',
    },
    {
      q: 'What do you actually do at a Circle meeting?',
      a: 'One simple thing, the same way each time. A walk, a shared meal, a practice, a conversation with a light opening and closing. A repeatable shape lets people relax instead of guessing what happens next, and it means you do not have to reinvent the night every time.',
    },
    {
      q: 'What is the difference between a Circle and a meetup?',
      a: 'A meetup is usually open to anyone, and different people come each time. A Circle is smaller and steadier: the same few people, the same time, the same simple format, so people get to know each other by name. Plenty of Circles start as a meetup and settle into a Circle once regulars appear.',
    },
    {
      q: 'Where should a Circle meet?',
      a: 'Somewhere free, easy to find and the same every time: a park, a beach, a backyard, someone’s home, a library meeting space, or a cafe or studio that likes having regulars. Pick a place quiet enough to hear each other, with space to sit in a circle.',
    },
    {
      q: 'What if only one or two people come?',
      a: 'Hold it anyway. Do the thing with whoever came and say the next date out loud. Small turnouts are normal in the first month, and the people who come to a small one are often the ones who become your regulars.',
    },
    {
      q: 'Can a Circle meet online?',
      a: 'Yes. A Circle is defined by its rhythm and its people, not the place. Some Circles meet on a call, and some mix the two. If your people are spread out, a call at the same time each week works the same way.',
    },
    {
      q: 'Why do most community groups fizzle out?',
      a: 'Because they lean on one person’s energy instead of a structure anyone can keep. Groups die from inconsistency and burnout, not from a lack of charisma. A fixed time and a simple format that does not depend on the founder being on are what keep a group alive after the novelty wears off.',
    },
    {
      q: 'Do I have to be an extrovert to host a Circle?',
      a: 'No. Hosting is mostly logistics and consistency, not performance. If you can pick a time, send a few invites, and keep showing up, you can hold a Circle. Quiet, reliable hosts often build the steadiest groups, because the group feels steady rather than run.',
    },
    {
      q: 'What does it cost to start a Circle?',
      a: 'People join free. Host with Crew, at a price you pick. You pay when you start charging. Crew is pay what you want, and it is what lets you host a Circle. If your Circle grows into something you sell tickets or classes through, that is when a Space on Business comes in. Every plan is on the pricing page.',
    },
  ],

  // The one paid step (owner 2026-12-02): hosting a Circle is free with Crew, so the close is Join Crew,
  // to /pricing, which reads the catalog. The free path is the hero's and the last section's links.
  close: {
    heading: 'The town you wish you lived in starts with one Circle you hold.',
    body: 'Crew is pay what you want. It keeps Frequency independent and gives you the tools to start a Circle of your own.',
    // LIVE-3566: the close leads with the thing the page teaches. Join Crew to /pricing stays beside it.
    ctaLabel: HOST_CTA_LABEL,
    ctaHref: START_CIRCLE_HREF,
    secondaryLabel: 'Join Crew',
    secondaryHref: '/pricing',
  },
}

export const data = articleTemplate(spec)
