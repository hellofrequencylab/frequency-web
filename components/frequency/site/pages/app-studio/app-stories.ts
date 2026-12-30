import type { ProductId, featureHomes, workspaceParents } from '@/lib/apps/products'

export type AppId = Exclude<ProductId, keyof typeof featureHomes | keyof typeof workspaceParents>

/** Everything an app page says: one sentence, three things it does, three steps to start and who gets it. Add nothing longer. */
export type Story = {
  /** What the app does, in one plain sentence. */
  does: string
  /** Three things someone can do with it today: a short name, then one sentence. */
  points: readonly [readonly [string, string], readonly [string, string], readonly [string, string]]
  /** How to begin, in order. Name the menu items the person will really see. */
  start: readonly [string, string, string]
  /** The short label on cards and beside the name. */
  tag: 'Free' | 'Business' | 'Collective' | 'Network' | 'Pilot' | 'On hold'
  /** Who can use it, and what it takes. */
  access: string
  /** What the real screen shows. */
  screen: string
}

export const stories: Record<AppId, Story> = {
  events: {
    does: 'Find something to go to nearby, or host your own and keep track of who is coming.',
    points: [
      ['Find a gathering', 'Browse what is on by place, date or type. You can look without sharing your location.'],
      ['Host one', 'Set the time, place and number of spots, then share the link. It can repeat.'],
      ['Know who is coming', 'Guests RSVP and add it to their calendar. You check them in when they arrive.'],
    ],
    start: ['Open Events and look through what is coming up.', 'Choose Go to save your spot.', 'To host, choose New event.'],
    tag: 'Free', access: 'Free with your account. Selling tickets needs a Business Space.',
    screen: 'The Events page, with gatherings near Encinitas.',
  },
  circles: {
    does: 'Start a small group that keeps meeting, with one place to talk and plan the next time.',
    points: [
      ['Start a group', 'Make it public so neighbors can find it, or private for people you invite.'],
      ['Keep talking between meetups', 'Members share a conversation, and a cohost can help you run it.'],
      ['Pick the next date', 'Post an event to the Circle so everyone sees when you meet again.'],
    ],
    start: ['Open Circles and choose Start a Circle.', 'Name it, and pick a regular time and place.', 'Invite three people to the first meetup.'],
    tag: 'Free', access: 'Free with your account. A Space can run its own Circles too.',
    screen: 'Circles you can join nearby.',
  },
  market: {
    does: 'Swap, lend or give things away with people nearby, and look for a room or a roommate.',
    points: [
      ['Post what you have', 'Offer it, lend it or give it away. Listings are free.'],
      ['Find a place to live', 'Look for a room, a home or a roommate in Housing.'],
      ['Message the person', 'Ask a question and agree on a time to meet. No payment happens here.'],
    ],
    start: ['Browse the board once it opens.', 'Post what you want to share, lend or find.', 'Reply to messages and agree on a place to meet.'],
    tag: 'On hold', access: 'On hold. It is built and not open yet, so there is nothing to buy.',
    screen: 'The Classifieds board.',
  },
  hunt: {
    does: 'Build a walking trail of local stops, with a clue leading people to each one.',
    points: [
      ['Set the stops', 'Choose the places and write a clue for each. Three stops is enough to start.'],
      ['Put a code at each stop', 'People scan a QR code, tap a tag or type the code printed there.'],
      ['Finish together', 'Link the last stop to an event so everyone knows where to meet.'],
    ],
    start: ['Open Hunts and choose New trail.', 'Add at least three stops with a clue for each.', 'Print the codes, walk the route once, then publish.'],
    tag: 'Pilot', access: 'A pilot for selected hosts. Joining a public trail is free.',
    screen: 'Writing the stops and clues for a trail.',
  },
  cards: {
    does: 'Show your own QR code from your phone so someone you meet can find you on Frequency.',
    points: [
      ['Show your code', 'A member who scans it saves you as a contact, with a link to your profile.'],
      ['Save or print it', 'Download it as an image and change its colors.'],
      ['Tap a physical card', 'If you have an NFC card, choose what a tap opens and switch the card off if you lose it.'],
    ],
    start: ['Open My apps and choose Membership Card.', 'Show your code, or download it.', 'Ask someone to scan it to see where it goes.'],
    tag: 'Free', access: 'Your virtual card is free with your account. Crew members can ask for a physical card when they are available.',
    screen: 'Your virtual card and its QR code.',
  },
  spot: {
    does: 'Put your links, intro and contact details on one page you can share anywhere.',
    points: [
      ['Add your links', 'Put them in the order you want people to see them.'],
      ['Watch it change', 'A live preview shows the page as you edit.'],
      ['Share one address', 'Anyone can open the page. They do not need an account.'],
    ],
    start: ['Open Spotlight from My apps.', 'Add your links and put them in order.', 'Save, then choose Copy link to share it.'],
    tag: 'Free', access: 'Free with your account. A Space can publish its own Spotlight.',
    screen: 'Editing a Spotlight, with the live preview beside it.',
  },
  learn: {
    does: 'Turn what you teach into a course people can follow at their own pace.',
    points: [
      ['Write the lessons', 'Keep each one short and add a Practice to try between lessons.'],
      ['Share it', 'Invite people to join, or offer it through your Space.'],
      ['Pick up where you stopped', 'Each person sees their progress and the next lesson.'],
    ],
    start: ['Open Journeys and choose one to follow, or start your own.', 'Write the first lesson and add a Practice.', 'Share the link with the people you want to teach.'],
    tag: 'Free', access: 'Free to create and join with your account. Selling a Journey needs a Business Space.',
    screen: 'The Journeys you are making, ready to open.',
  },
  chart: {
    does: 'See your birth chart in four traditions: astrology, Human Design, numerology and the Chinese zodiac.',
    points: [
      ['Enter your birth details', 'A date is enough to start. Your birth time adds houses and Human Design.'],
      ['Compare the four', 'Read each one on its own, then see the themes they share.'],
      ['Keep your reading', 'Download or print it. Your details stay private.'],
    ],
    start: ['Open OneSky from My apps.', 'Enter your birth date, and your time and place if you know them.', 'Read each tradition, then save or print your reading.'],
    tag: 'Free', access: 'Your full personal reading is free with your account. Reports for clients are made in a Space.',
    screen: 'One chart read in four traditions.',
  },
  maps: {
    does: 'Answer questions about your business, product or project and watch it become a map.',
    points: [
      ['Start with questions', 'Name the main parts and say what each side does. The map draws itself beside you.'],
      ['See it four ways', 'Switch between Exchange, Cycle, Orbit and Tree, in Frequency colors or your Space’s own.'],
      ['Keep it or share it', 'Save up to 8 versions, download the picture or send a view link.'],
    ],
    start: ['Open My maps from My apps.', 'Choose what you want to map and answer each question.', 'Choose Finish my map, then save it.'],
    tag: 'Free', access: 'Free with your account, up to 12 saved maps.',
    screen: 'A finished map in one of its four styles.',
  },
  staff: {
    does: 'Invite the people who help run your Space and choose what each one can do.',
    points: [
      ['Invite someone', 'Search by name or send an email link, and pick their role.'],
      ['See who has access', 'The list shows every teammate, their role and any open invitation.'],
      ['Change it any time', 'Switch someone to another role, or remove them when they leave.'],
    ],
    start: ['In your Space, open Profile & Settings, then Members.', 'Find a teammate by name, or enter their email.', 'Pick their role and send the invite.'],
    tag: 'Business', access: 'Included with Business. Seats come with the plan and are not sold separately.',
    screen: 'Inviting a teammate and choosing their role.',
  },
  time: {
    does: 'See your events, bookings and tasks together on one calendar your team shares.',
    points: [
      ['See the week', 'Switch between month, week, day and a simple list.'],
      ['Plan the work around it', 'Add tasks and projects, and give each one to a teammate.'],
      ['Avoid clashes', 'Block time for setup, and see a warning before you move something onto a busy slot.'],
    ],
    start: ['In your Space, open Calendar.', 'Choose Month, Week, Day or Agenda.', 'Add an event or a task on any day.'],
    tag: 'Business', access: 'Included with Business.',
    screen: 'The team calendar for the month.',
  },
  book: {
    does: 'Let people pick an open time with you from a link, without the back and forth.',
    points: [
      ['Set your hours', 'Add a service, how long it takes, what it costs and when you are free.'],
      ['Share the link', 'People choose a time and answer your questions before you meet.'],
      ['See who is next', 'Confirmed sessions show up in your list and on your calendar.'],
    ],
    start: ['In your Space, open Money, then Bookings.', 'Add a service with its length and price.', 'Set your weekly hours and share the link.'],
    tag: 'Business', access: 'Included with Business.',
    screen: 'Upcoming bookings and the services people can choose.',
  },
  door: {
    does: 'Check people in when they arrive, and thank the ones who keep coming back.',
    points: [
      ['Scan or type', 'Scan a ticket with your phone, or enter it by hand if the scan fails.'],
      ['Share the door', 'Your cohosts and event staff can check people in too. If the signal drops, scans are sent when it returns.'],
      ['Reward a return visit', 'Give a stamp for each visit and a reward when the card is full.'],
    ],
    start: ['In your Space, open Check in.', 'Print the code for your door, or scan tickets with your phone.', 'See each arrival in the list.'],
    tag: 'Business', access: 'Checking guests in to your own event is free. Stamp cards and rewards are included with Business.',
    screen: 'The people who checked in today.',
  },
  members: {
    does: 'Offer a membership with its own price and perks, and see who has joined.',
    points: [
      ['Make a plan', 'Set the price, how often it renews and what it includes. A plan can be free.'],
      ['Add the perks', 'Give members lower prices, private Circles or early access to events.'],
      ['Look after your members', 'See who joined, who is on the waitlist and whose payment needs attention.'],
    ],
    start: ['In your Space, open Money, then Memberships.', 'Choose New plan and set the price and perks.', 'Share the join page with your people.'],
    tag: 'Business', access: 'Included with Business. A free Space can run one free plan.',
    screen: 'Membership plans and how many people are on each.',
  },
  messages: {
    does: 'Answer everyone who writes to your Space from one shared inbox, and follow each inquiry to a sale in Sales Flow.',
    points: [
      ['Share the inbox', 'Give each conversation to a teammate and leave notes only your team can see.'],
      ['Track the deal', 'Sales Flow shows every inquiry by stage, with what it is worth.'],
      ['Remember to follow up', 'Set a due date and it appears on your calendar.'],
    ],
    start: ['In your Space, open People & Messages.', 'Choose a conversation and reply.', 'Give it to a teammate, or set a follow-up date.'],
    tag: 'Business', access: 'Included with Business. Messaging friends and groups is always free.',
    screen: 'One conversation in the shared inbox, with the others beside it.',
  },
  drive: {
    does: 'Email the people who asked to hear from you, and see how it went.',
    points: [
      ['Choose who gets it', 'Pick a group from your contacts. Only people who agreed to email are included.'],
      ['Write and schedule', 'Use your own style, then send it now or later.'],
      ['See the result', 'Check who received it, who opened it and who clicked.'],
    ],
    start: ['In your Space, open Marketing, then Email.', 'Start from a template and write your message.', 'Choose who gets it, then send or schedule it. Check Results for delivery, clicks and recorded opens on a contact’s timeline.'],
    tag: 'Business', access: 'Included with Business. A free Space can send two emails a month.',
    screen: 'Starting a new email from a template.',
  },
  guide: {
    does: 'Let visitors search the questions you have already answered before they write to you.',
    points: [
      ['Publish your answers', 'Add common questions to your Space page. Nothing else is ever shown.'],
      ['Let people look first', 'A visitor searches and reads the answer in your own words.'],
      ['Get the rest', 'If nothing fits, the question goes to a person on your team.'],
    ],
    start: ['Write your common questions and answers in Settings.', 'Place the FAQ section on your Space page.', 'Open your Contact page to see what visitors see.'],
    tag: 'Pilot', access: 'A pilot for selected Spaces.',
    screen: 'The Contact page a visitor sees, with answers to look through first.',
  },
  shop: {
    does: 'Sell products from your Space and keep track of every order.',
    points: [
      ['List what you sell', 'Add photos, a price, sizes and how many you have.'],
      ['Find an order', 'Search by buyer, item or order number.'],
      ['Send it out', 'See what is paid and still needs shipping, then mark it done.'],
    ],
    start: ['In your Space, open Money, then Shop.', 'Choose Add an item, with a photo and a price.', 'Connect your payout account and share the shop.'],
    tag: 'Business', access: 'Included with Business. You connect a payout account before you can take payments.',
    screen: 'The shop, with its products and sales.',
  },
  give: {
    does: 'Give people a simple way to support your Space with a one-time gift.',
    points: [
      ['Set up the fund', 'Name it, say what it is for and suggest a few amounts.'],
      ['Share the page', 'People choose an amount and get a receipt.'],
      ['See each gift', 'Gifts appear with your other sales, so you can find any of them later.'],
    ],
    start: ['In your Space, open Money, then Donations.', 'Name the fund and say where gifts go.', 'Connect your payout account and share the page.'],
    tag: 'Business', access: 'Included with Business. You connect a payout account before you can accept gifts.',
    screen: 'Setting up a fund and its suggested amounts.',
  },
  insight: {
    does: 'See how people find your Space, and whether they book and come back.',
    points: [
      ['See your page views', 'Look at the last 7, 30 or 90 days.'],
      ['Compare your codes', 'See which QR code or tap people used before they booked.'],
      ['Notice who returns', 'Count the people who came back on another day.'],
    ],
    start: ['In your Space, open Marketing, then Your reach.', 'Choose 7, 30 or 90 days.', 'Compare your codes to see which one brings people in.'],
    tag: 'Business', access: 'Included with Business.',
    screen: 'Thirty days of page views, taps and followers.',
  },
  web: {
    does: 'Build a website for your Space with your events, services and shop already connected.',
    points: [
      ['Start from a theme', 'Pick a look, then add and move sections until it feels right.'],
      ['Add pages', 'Give a class, a teacher or your story its own page.'],
      ['Publish it', 'Use a free Frequency address, or connect a domain you own.'],
    ],
    start: ['In your Space, open Page editor.', 'Choose a theme and add the sections you need.', 'Look it over as a visitor, then publish.'],
    tag: 'Business', access: 'Included with Business. Connecting your own domain is a paid add-on, and Collective includes it.',
    screen: 'A Space page, the way a visitor sees it.',
  },
  program: {
    does: 'Package the way you run a group so someone else can host it too.',
    points: [
      ['Start from a kit', 'Copy a Frequency starter, or build from your own Circle.'],
      ['Write the host guide', 'Lay out the welcome, the prompts and the order things happen.'],
      ['Let others start one', 'New hosts get their own Circle with your plan already in it.'],
    ],
    start: ['In your Space, open Content, then Program.', 'Start from a Frequency starter or your own Circle.', 'Write the host guide and invite the first host.'],
    tag: 'Business', access: 'Included with Business.',
    screen: 'The Program page for a Space.',
  },
  audio: {
    does: 'Publish recordings as a show people can follow and come back to.',
    points: [
      ['Upload a recording', 'Add audio or video and give it a title.'],
      ['Group it into a show', 'Put episodes in order and choose where the show plays.'],
      ['Let people return', 'Listeners save an episode in Listen and carry on where they paused.'],
    ],
    start: ['In your Space, open Content, then Airwaves.', 'Upload a recording and give it a title.', 'Add it to a show and publish.'],
    tag: 'Business', access: 'Included with Business. Selling recordings is not open yet.',
    screen: 'The shows a Space has published.',
  },
  qr: {
    does: 'Print a QR code once, then change where it leads whenever you like.',
    points: [
      ['Make a code', 'Choose where it goes, match your colors and download it for print.'],
      ['Change it later', 'Point the same printed code at your next event, now or on a date you set.'],
      ['See the scans', 'Check how many people scanned each one.'],
    ],
    start: ['In your Space, open Marketing, then QR codes.', 'Make a code and choose where it leads.', 'Download it, print it and scan it once to check.'],
    tag: 'Business', access: 'Included with Business. Your personal code is free in Membership Card.',
    screen: 'The code for a Space and how often people scanned it.',
  },
  device: {
    does: 'Save a link to an NFC sticker, so a phone opens it with a tap.',
    points: [
      ['Choose the link', 'A schedule, a profile or a code from QR Studio.'],
      ['Write the sticker', 'Hold a blank tag to an Android phone while it saves.'],
      ['Check it worked', 'The app reads the link back before you put the tag out.'],
    ],
    start: ['Open Check in on an Android phone, using Chrome.', 'Choose Write to NFC tag and hold a blank tag to the phone.', 'Tap the tag again to check it worked.'],
    tag: 'Pilot', access: 'A pilot run by Frequency staff. It needs an Android phone that can write NFC tags.',
    screen: 'Writing a check-in link to a tag from an Android phone.',
  },
  partner: {
    does: 'Share a calendar with other Spaces you trust, while each one stays in charge of its own.',
    points: [
      ['Invite a Space', 'Send the owner an invitation. They decide whether to join.'],
      ['Share the calendar', 'Events from every partner show up in one place.'],
      ['Keep your own keys', 'Partners cannot edit your Space or see your members and payouts.'],
    ],
    start: ['In your Space, open Partners.', 'Send an invitation to a Space you work with.', 'Once they accept, find their public events on the shared calendar.'],
    tag: 'Collective', access: 'Included with Collective, for up to 10 partner Spaces.',
    screen: 'Partner Spaces, and an invitation still waiting.',
  },
  network: {
    does: 'Run several locations of one organization, with a local leader for each.',
    points: [
      ['Add a location', 'Give each location its own page, calendar and leader.'],
      ['Approve what goes wide', 'Choose which location events appear across the whole network.'],
      ['Share one membership', 'Members can use the same membership at every location.'],
    ],
    start: ['In your Space, open Locations.', 'Add a leader for each location.', 'Approve the location events you want everyone to see.'],
    tag: 'Network', access: 'Included with the Network plan, for organizations with three or more locations.',
    screen: 'Each location and the person who leads it.',
  },
}
