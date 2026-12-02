import type { Data } from '@/lib/page-editor/types'
import { BETA_CTA_LABEL, BETA_CTA_HREF, CATEGORY_LINE, FOUNDING_PLACE } from '@/lib/site'
import { PLAN_STORY } from '@/lib/pricing/plan-story'

// ─────────────────────────────────────────────────────────────────────────────
// ABOUT — the DAWN 2 rebuild, expressed in blocks (owner directive: the template
// IS the page). 2026-11-04 (LIVE-2166, owner: "make each a different layout"): the
// story beats are photo-led FounderChapters and the principles a PrincipleOrbit
// (components/page-editor/blocks/site-story.tsx).
//
// THE STRIP-DOWN (owner, 2026-12-02, LIVE-2822): less copy, more space, one paid
// membership step at the end. The real readers are a few hundred North County
// locals checking who is behind Frequency, so the page is the story in three
// short chapters, the four rules, the Lab's dated plan and the questions. Cut:
// the third chapter (the circle), the arc photo trio (it retold the story) and the
// "what we hand you" timeline. The hero's zero-percent fact and the principle that typed
// fee terms are gone: no price, fee or percentage is typed here.
//
// CONTRACT:
//  • One `const L` layout literal, reused on every block so the rhythm stays even.
//  • Compose ONLY from registered blocks (lib/page-editor/config.tsx). Canon terms
//    verbatim (Circle, Journey, Frequency Lab). No em dashes. Sentence-case
//    headings. Contractions always. Honest at day zero: the only numbers are the
//    real story's (2020, a thousand at sunrise) and the Lab's planning year.
//  • Movement-register language stays RATIONED (CONTENT-VOICE §6d): the one
//    rationed line rides the PhotoBeat.
//  • CTA SYSTEM: the hero carries the member entry and a quiet host door; the
//    closing ink CallToAction carries the one paid step, Join Crew to /pricing.
// ─────────────────────────────────────────────────────────────────────────────

const L = { spaceTop: 'default', spaceBottom: 'default', visibility: 'all' } as const

export const data: Data = {
  root: {},
  content: [
    // ── Hero ── photographic, with the glass fact dock overhanging the seam. ────
    {
      type: 'Hero',
      props: {
        id: 'ab-hero',
        variant: 'image',
        eyebrow: 'Our story',
        title: 'The third place is gone. We hand people the tools to bring it back.',
        titleAccent: '',
        subtitle:
          'It started on a cliff above Moonlight Beach in Encinitas: a thousand strangers breathing together at sunrise. Now we give that to the people who host the next one.',
        image: '/images/site/moonlight-1.jpg',
        focal: 'center',
        minHeight: 'auto',
        facts: [
          { value: '2020', label: 'A cliff at dawn' },
          { value: '1,000', label: 'Strangers at sunrise' },
          { value: '2028', label: 'The first Lab, planned' },
        ],
        ctaPrimaryLabel: BETA_CTA_LABEL,
        ctaPrimaryHref: BETA_CTA_HREF,
        ctaSecondaryLabel: 'I host a class or circle',
        ctaSecondaryHref: '/spaces',
        note: '',
        tone: 'surface',
        width: 'default',
        align: 'center',
        layout: L,
      },
    },

    // ── The story, told as photo-led chapters on a dotted spine: the founder's portrait opens it, then
    // the cliff and the fade, each beat beside its own photograph (FounderChapters). ──────────────────
    {
      type: 'FounderChapters',
      props: {
        id: 'ab-story',
        eyebrow: 'Where it comes from',
        kicker: 'Most of a generation feels it. Almost nobody has a word for it.',
        items: [
          {
            label: '01',
            image: '/brand/frequency/photos/daniel-tyack.jpg',
            alt: 'Daniel Tyack, founder of Frequency',
            caption: 'Daniel Tyack, founder',
            title: 'A hunger nobody could name.',
            body: "The corner café, the town square: the places where you're known by name and missed when you don't show up. We traded them for feeds, and felt the loss long before we could explain it.",
          },
          {
            label: '02',
            image: '/images/site/PHOTO-2020-10-17-13-49-14.jpeg',
            alt: 'A wide circle of people with their arms around each other on a clifftop above the ocean',
            caption: '',
            title: 'It started on a cliff at dawn.',
            body: `In 2020 a few people in ${FOUNDING_PLACE} started meeting on the bluffs above Moonlight Beach. Just breath, cold air and each other. Within eighteen months, close to a thousand were showing up at sunrise.`,
          },
          {
            label: '03',
            image: '/images/site/sunset.jpg',
            alt: 'The sun setting over the ocean beside a sandstone bluff and a lifeguard tower',
            caption: '',
            title: 'And then it fell apart.',
            body: "A thousand people and nowhere to put them. It ran on a few people's energy, and energy runs out. It left a clear picture of what to build so the next one lasts.",
          },
        ],
        layout: L,
      },
    },

    // ── The mission, carried by a photograph. The one rationed movement line. ───
    {
      type: 'PhotoBeat',
      props: {
        id: 'ab-beat',
        image: '/images/site/adult-playground-parachute.jpg',
        alt: 'Adults holding the edges of a parachute together on a sunny lawn',
        eyebrow: 'Why we exist',
        line: 'Somewhere to belong, near you.',
        lineAccent: 'near you',
        note: "Not a following. Infrastructure for the people who keep a group going.",
        focal: 'center',
        layout: L,
      },
    },

    // ── What we believe: the four principles held around one orb (PrincipleOrbit). ─────────────────
    {
      type: 'PrincipleOrbit',
      props: {
        id: 'ab-values',
        eyebrow: 'What we believe',
        title: "The principles we won't trade away.",
        titleAccent: '',
        kicker: 'Four hard rules, learned the hard way.',
        items: [
          {
            icon: 'compass',
            title: 'Guru-free',
            body: 'No one on a pedestal. The community is the point, not any one voice.',
          },
          {
            icon: 'crew',
            title: 'Leaderful, not leader-dependent',
            body: 'Leaders rise from the people who keep showing up, so it never rests on one person.',
          },
          {
            icon: 'wallet',
            title: 'One honest price',
            body: 'Hosting is free and selling starts at Business. Every plan is on the pricing page, and your data leaves with you any month.',
          },
          {
            icon: 'home',
            title: 'A third place',
            body: 'Not home, not work: somewhere to exhale and be missed when you skip it.',
          },
        ],
        layout: L,
      },
    },

    // ── The Lab (LIVE-2103). /vision merged in here (owner ruling 2026-11-03), and /the-lab had
    // merged into /vision before it, so the dated plan lives on this page now. FUTURE TENSE (ADR-1735):
    // the Lab is a plan, nothing is bookable, and the first one is planned for 2028.
    {
      type: 'BuildTimeline',
      props: {
        id: 'ab-lab',
        eyebrow: 'The Lab',
        title: 'Where this actually is.',
        titleAccent: '',
        kicker: 'A third space the community is planning, in person.',
        intro: "There's nothing to sell yet, so there are no membership rates here.",
        items: [
          {
            label: 'Now',
            title: 'Circles, in borrowed spaces.',
            body: 'Circles meet in parks, living rooms and rented studios across North County.',
            highlight: 'normal',
          },
          {
            label: '2027',
            title: 'Site and permits.',
            body: `Finding a site in ${FOUNDING_PLACE} and planning the facilities.`,
            highlight: 'normal',
          },
          {
            label: '2028',
            title: 'The first Lab is planned.',
            body: 'More would depend on what we learn and what each town needs.',
            highlight: 'normal',
          },
        ],
        footnote: 'Planning dates, not promises. The Lab is not open and nothing there is bookable.',
        texture: 'none',
        flow: 'soft',
        tone: 'canvas',
        layout: L,
      },
    },

    // ── The explainer, as questions (SCAN-1017). These answers came over from the retired
    // /what-is-frequency page; the Accordion block emits the FAQPage node, so the answer engines that
    // quoted that page quote this one. Money lines read PLAN_STORY, never a retyped figure.
    {
      type: 'Accordion',
      props: {
        id: 'ab-faq',
        eyebrow: 'The short version',
        title: 'What is Frequency?',
        titleAccent: '',
        items: [
          {
            q: 'What is Frequency?',
            a: `${CATEGORY_LINE} Frequency is small local Circles that meet on a rhythm, nearby Events, and the tools the people who host them need. It is built to rebuild the third place: somewhere that is not home and not work where you are known by name.`,
          },
          {
            q: 'How does Frequency work?',
            a: 'Pick something you like doing, join a Circle near you (a small group that meets on a set rhythm), and show up in person. The same faces keep turning up, which is how strangers become regulars.',
          },
          {
            q: 'Is Frequency a social media app?',
            a: 'No. There is no feed and no follower count. The point is to get the same few people together in person on a regular rhythm.',
          },
          {
            q: 'How does Frequency make money?',
            a: `${PLAN_STORY.lines} ${PLAN_STORY.selling} The full ladder is on the pricing page.`,
          },
          {
            q: 'Where is Frequency available?',
            a: `Frequency is starting in ${FOUNDING_PLACE}: Encinitas, Carlsbad, Oceanside, Vista, Escondido and San Diego. It spreads person to person, one Circle and one town at a time.`,
          },
          // The Lab's short answers, from the retired /vision page (and /the-lab before it). One FAQ
          // block per page, so they join this one rather than emit a second FAQPage node.
          {
            q: 'What is The Lab?',
            a: `The Lab is a third space the Frequency community is planning: movement, a sauna, a cold plunge and space to switch off in person. The first one is planned for 2028 in ${FOUNDING_PLACE}. It is not open yet.`,
          },
          {
            q: 'When will The Lab open?',
            a: 'The first Lab is planned for 2028, with site and permit work planned for 2027. Those are planning dates. Nothing at The Lab is bookable yet.',
          },
          {
            q: 'What will be inside The Lab?',
            a: 'The plan includes movement studios, a cedar thermal circuit, a cold plunge pool, a no-alcohol connection bar and a flexible events floor. Details may change as the site is planned.',
          },
        ],
        emphasis: { scale: 'default', accent: 'none' },
        tone: 'surface',
        width: 'default',
        align: 'left',
        layout: L,
      },
    },

    // ── Close: the one paid step (owner 2026-12-02). Crew, to /pricing, which reads the catalog. The
    // free path is the hero's member entry above. ─────────────────────────────────────────────────
    {
      type: 'CallToAction',
      props: {
        id: 'ab-cta',
        eyebrow: 'Crew',
        heading: 'Back the place you gather.',
        headingAccent: '',
        body: 'Crew is pay what you want. It keeps Frequency independent and gives you the tools to start a Circle of your own.',
        ctaPrimaryLabel: 'Join Crew',
        ctaPrimaryHref: '/pricing',
        ctaSecondaryLabel: '',
        ctaSecondaryHref: '',
        emphasis: { scale: 'default', accent: 'none' },
        tone: 'ink',
        width: 'default',
        align: 'center',
        layout: L,
      },
    },
  ],
}
