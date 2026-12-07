// LAUNCH SCHOOL: Launch 101 (Get open) and Launch 102 (Get going), Frequency's free self-paced courses that double as
// onboarding (owner 2026-12-07: "Each school would be set up like a e-learning thing and an onboarding process").
//
// THE SHAPE. Every module is one real launch step. It has two parts: a short read (the idea, in plain words, with an
// example), then a "Do it" exercise whose button opens that step of the launch flow (/launch/step/<id>, the same
// screens lib/launch/steps.ts lists). Finishing the course and setting the business up happen together, which is
// the point: a business counts on the "businesses launched" counter once its owner has finished Launch 101 and the
// launch is done (lib/courses/launch-school.ts).
//
// One running example (Rosa, opening a small ceramics studio with weekend classes) so a beginner sees one business
// come together. Names per docs/NAMING.md (Space, Spotlight, Circle, Event, Journey). Money rules per the pricing
// ladder: a listing is always free, a free Space has no money features, selling needs the Business plan.
//
// VOICE. docs/CONTENT-VOICE.md: sentence case, contractions, no em dashes, no exclamation points, no hard claims.
//
// Data only: no database writes here. scripts/seed-frequency-hosts.mts imports these and writes the Journey tree.

import type { SeedJourney } from './seed-frequency-hosts.mts'

type Lesson = SeedJourney['modules'][number]['lessons'][number]
type Module = SeedJourney['modules'][number]

const b = (...paras: string[]): string => paras.join('\n\n')
const list = (...items: string[]): string => items.map((i) => `- ${i}`).join('\n')

/** The "Do it" line that opens a launch step. Relative links open in the app, so the learner stays signed in. */
const doIt = (label: string, step: string): string => `[${label}](/launch/step/${step})`

const read = (title: string, minutes: number, ...paras: string[]): Lesson => ({ title: `Read · ${title}`, type: 'reading', minutes, body: b(...paras) })
const act = (title: string, minutes: number, ...paras: string[]): Lesson => ({ title: `Do it · ${title}`, type: 'exercise', minutes, body: b(...paras) })
const mod = (n: number, title: string, body: string, lessons: Lesson[]): Module => ({ title: `Step ${n} · ${title}`, body, lessons })

// ── Launch 101 · Get open ────────────────────────────────────────────────────────────────────────
const L101_MODULES: Module[] = [
  mod(1, 'Say what you do', 'One line a stranger gets on the first read. It goes on your Spotlight, the free page people find you by.', [
    read(
      'One line beats a paragraph',
      4,
      "Most people describe their business the way they'd explain it to a friend who already knows them. A stranger needs less. Who it's for, what they get, and where.",
      'Rosa makes pottery and teaches it. Her first try was "A creative space for connection, craft and community." True, and it says nothing. Her second: "Weekend wheel classes for beginners in Vista." Now a stranger knows if it is for them.',
      list('Who: the person you most want to walk in.', 'What: the thing they leave with.', 'Where: your town, or online.'),
      'Your Spotlight is the free page that carries that line, your photo and how to reach you. A listing on Frequency is always free.',
    ),
    act(
      'Make your Spotlight',
      10,
      'Write your one line, then open your Spotlight and put it at the top. Add a photo of you or your work if you have one. You can skip the photo and come back.',
      doIt('Open your Spotlight', 'spotlight'),
    ),
  ]),
  mod(2, 'Pick your home base', 'Your Space is where your people, events and offers live. One place to send everyone.', [
    read(
      'One door, not five',
      4,
      'Right now your business might live in a group chat, a sign-up sheet and three social apps. People get lost between them.',
      'A Space gives them one door: your events, your Circles, your list and what you offer, under your name. Rosa sends everyone to one link and stops answering the same question in four places.',
      'Pick a name people would search for, and a short handle for your link. You can change the handle later and the old one keeps working.',
    ),
    act('Set up your Space', 10, 'Open your Space, check the name, the handle and the short description. Keep it plain.', doIt('Open your Space', 'space')),
  ]),
  mod(3, 'Put one thing on the table', 'Give people one clear next step: a class, a session, a visit. Start with one.', [
    read(
      'One offer people can say yes to',
      5,
      'A menu of ten things asks people to choose. One clear offer asks them to say yes. Rosa starts with "Intro to the wheel, Saturdays, two hours." Everything else can wait.',
      list('Name it the way a customer would.', 'Say how long it is and when.', 'Say who it is for, so the right people come.'),
      "Listing what you offer is free. Taking payment inside Frequency comes with the Business plan, and you don't need it to start: a free offer, or paying at the door, works fine for now.",
    ),
    act('Add your first offer', 10, 'Add the one offer you most want people to try. You can skip this step and come back.', doIt('Add your first offer', 'offer')),
  ]),
  mod(4, 'Bring your people', 'The people who already know you are your first customers. Get them on your list.', [
    read(
      'Start with who you know',
      4,
      'Your first people usually come from your phone, not from strangers. Friends, past students, regulars, the neighbor who keeps asking.',
      'Rosa had 40 names in her phone and a sign-up sheet from a craft fair. That was her first list. Only add people who know you and would expect to hear from you.',
      'Your list belongs to you. You can bring it with you if you ever leave.',
    ),
    act('Add your people', 10, 'Import or paste the people who already know you. Even ten is a good start.', doIt('Add your people', 'people')),
  ]),
  mod(5, 'Open the doors', 'Finish your launch, then tell the people on your list that you are open.', [
    read(
      'Open is a decision',
      3,
      "Nothing about a launch is ever perfectly ready. Open means someone can find you, see what you offer and get in touch. That's enough.",
      'Rosa opened with one class on the calendar and a photo from her garage studio. She fixed the rest as people showed up.',
    ),
    act(
      'Finish your launch',
      10,
      'Open your launch list and finish what is left. When it is done, your business counts on the Launch School board.',
      '[Open your launch list](/launch)',
      'Then send one short note to your list: what you do, your one offer, and the link to your Space.',
    ),
  ]),
]

export const LAUNCH_101: SeedJourney = {
  key: 'launch-101',
  slug: 'launch-101',
  title: 'Launch 101: Get open',
  summary: 'Free, self-paced, about an hour. Five short steps that take a business from an idea to open on Frequency.',
  intro: b(
    'Launch 101 is the first course in Launch School. Five short steps, each with a quick read and one thing to do. When you finish, your business is open: people can find you, see what you offer and get in touch.',
    'Every "Do it" opens the real step on Frequency, so you are not studying a launch, you are doing one. Take it in one sitting or one step a day.',
    'When you finish Launch 101 and your launch is done, your business joins the count of businesses launched through Launch School.',
  ),
  category: 'Creator Lab',
  difficulty: 'gentle',
  tags: ['launch school', 'creator lab', 'core training', 'launch', 'small business', 'getting started'],
  dailyMinutes: 15,
  sequential: false,
  cover: '/brand/frequency/photos/boc-circle-dusk.jpg',
  modules: L101_MODULES,
  certificate: true,
  guides: ['danieltyack'],
}

// ── Launch 102 · Get going ───────────────────────────────────────────────────────────────────────
const L102_MODULES: Module[] = [
  mod(1, 'Host your first gathering', 'Put one date on the calendar. A gathering is the fastest way to meet the people who will come back.', [
    read(
      'Small and soon',
      5,
      "Your first gathering doesn't need to be big. It needs a date. Six people in a small room teach you more than a big plan you keep putting off.",
      'Rosa ran an open studio night: one hour, tea, everyone made a pinch pot. Eight came. Three signed up for Saturday class.',
      list('Pick a date within three weeks.', 'Keep it short: an hour or two.', 'Give it one simple thing to do together.'),
    ),
    act('Post your first event', 10, 'Make the event and share the link with your list.', doIt('Post your event', 'event')),
  ]),
  mod(2, 'Give people a reason to come back', 'A Circle meets regularly. A Journey guides people step by step. Pick the one that fits.', [
    read(
      'Once is a visit. Again is a community.',
      5,
      'The real test of a gathering is who comes back. Give people something to return to.',
      list('A Circle: the same people, a regular time. A weekly class, a monthly meetup.', 'A Journey: a guided path people follow at their own pace, like this course.'),
      'Rosa started a Saturday Circle for her regulars and kept the open studio night for new faces.',
    ),
    act('Start a Circle or a Journey', 10, 'Pick one and set it up. You can add the other later.', doIt('Start a Circle', 'circle'), doIt('Start a Journey', 'journey')),
  ]),
  mod(3, 'Get paid', 'Charging is what lets you keep showing up. Set up payments when you are ready to sell.', [
    read(
      'A price you can say out loud',
      6,
      "Work out what one session costs you to run, then what you'd need to keep doing it. Pick a price you can say without flinching.",
      'Selling inside Frequency, with tickets, memberships or products, comes with the Business plan. You connect a payout account once and the money goes straight to you.',
      'This is general information, not tax or legal advice. Rules differ by place, so check with a professional before you rely on it.',
    ),
    act('Set up payments', 10, 'Connect your payout account so people can pay you inside your Space.', doIt('Set up payments', 'get-paid')),
  ]),
  mod(4, 'Tell people', 'One short, warm note to your list does more than a week of posts.', [
    read(
      'Write like a neighbor',
      4,
      'Say hi, say what is new, give one link. Keep it short enough to read on a phone in a line at the store.',
      'Rosa\'s note: "Hey, I started Saturday wheel classes in my studio in Vista. Two hours, all beginners. Here\'s the link if you want a spot."',
    ),
    act('Send your first note', 10, 'Write and send one note to your list about your first gathering or offer. Send it from your Space so replies come back to you.', '[Open your launch list](/launch)'),
  ]),
  mod(5, 'Look back after 30 days', 'Thirty days in, check what worked and pick the one thing to change.', [
    read(
      'One number, one change',
      4,
      'Look at one number: how many people came back. Then pick one thing to change for next month. Only one.',
      list('Who came back, and why do you think they did?', 'What took the most effort for the least return?', 'What will you change next month?'),
    ),
    act('Do your 30-day review', 10, 'Open your review, answer the three questions and write down your one change.', doIt('Open your review', 'review')),
  ]),
]

export const LAUNCH_102: SeedJourney = {
  key: 'launch-102',
  slug: 'launch-102',
  title: 'Launch 102: Get going',
  summary: 'Free, self-paced. Five steps for your first month open: a first gathering, a reason to come back, getting paid and telling people.',
  intro: b(
    'Launch 102 picks up where Launch 101 ends. Your business is open. Now you want people to show up, come back and pay you.',
    'Same shape: five steps, each with a quick read and one thing to do on Frequency. Most people take it over their first month.',
  ),
  category: 'Creator Lab',
  difficulty: 'gentle',
  tags: ['launch school', 'creator lab', 'core training', 'launch', 'small business', 'first customers'],
  dailyMinutes: 15,
  sequential: false,
  cover: '/brand/frequency/photos/boc-circle-dusk.jpg',
  modules: L102_MODULES,
  certificate: true,
  guides: ['danieltyack'],
}

export const LAUNCH_SCHOOL_JOURNEYS: SeedJourney[] = [LAUNCH_101, LAUNCH_102]
