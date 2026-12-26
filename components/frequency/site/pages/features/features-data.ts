// The Features page's content. It began as templates/website/Features.html verbatim (the calendar is named
// "What's happening" per guidelines/messaging.md); the simplification pass (owner 2026-12-12, LIVE-3673) rebuilt the
// Spaces half around five jobs, in order: Be found, Gather, Teach and guide, Get paid, Keep in touch. The People half
// stays short (free to join). Every feature carries its three steps and a "What you can do" line. The ids are the
// page's anchors (#f-zaps, #f-doorqr, ...) and the rest of the site links to them, so they are a contract: rename
// or drop one only after you grep for `#f-<id>`, `feature('<id>')` and `featureHref('<id>')`.

import type { FqIconName } from '@/components/frequency/icon'

export interface Feature {
  id: string
  icon: FqIconName
  name: string
  line: string
  /** Spaces only: the plan that carries it. Every paid plan has every tool and the plans differ by size and
   *  selling (owner 2026-12-12, LIVE-3673), so Crew carries every tool and Business is where card payments start.
   *  The page shows a chip only for Business: selling is the one thing a visitor has to plan for. */
  tier?: 'Crew' | 'Business' | 'Collective' | 'Network'
  steps: [string, string, string]
  changes: string
}

export interface Job {
  title: string
  line: string
  photo: string
  /** What the job's photo shows, for a screen reader. */
  photoAlt: string
  features: Feature[]
}

export interface Half {
  id: 'people' | 'spaces'
  label: string
  sub: string
  heading: string
  /** One plain line under the heading (Spaces: what the plans add). The page links it on to /pricing. */
  note?: string
  jobs: Job[]
}

export const PEOPLE: Half = {
  id: 'people',
  label: 'For people',
  sub: 'Free to join',
  heading: 'Find a community gathering to try.',
  jobs: [
    {
      title: 'Find',
      line: 'See what’s happening near you.',
      photo: 'day-park-yoga.jpg',
      photoAlt: 'A group stretching together on a lawn by the sea',
      features: [
        { id: 'f-calendar', icon: 'event', name: 'What’s happening', line: 'Browse listed gatherings near you.', steps: ['Set your town once.', 'Browse Circles, events and programs by day.', 'Filter by what you like doing and when you’re free.'], changes: 'Choose a gathering and read the details before you go.' },
        { id: 'f-circles', icon: 'circle', name: 'Circles', line: 'Small groups around something you’d like to do.', steps: ['Pick a Circle that meets at a time you’re free.', 'Show up. Check the listing for arrival details.', 'Check the Circle’s schedule for its next gathering.'], changes: 'A regular time and place to meet.' },
        { id: 'f-events', icon: 'ticket', name: 'Events', line: 'One-off gatherings worth going out for.', steps: ['RSVP, or get a ticket if the Space asks for one.', 'Choose event notifications in your settings.', 'Walk in with your ticket on your phone.'], changes: 'Read the date, place and arrival details before you go.' },
      ],
    },
    {
      title: 'Show up',
      line: 'Walk in. You’re counted.',
      photo: 'day-parachute-play.jpg',
      photoAlt: 'Adults lifting a rainbow parachute together on the grass',
      features: [
        { id: 'f-checkin', icon: 'checkin', name: 'Check-in', line: 'Scan an eligible code to check in.', steps: ['Open your phone camera at the door.', 'Scan the Space’s QR code.', 'Follow the check-in confirmation on your screen.'], changes: 'A record of your check-in.' },
        { id: 'f-reminders', icon: 'nudge', name: 'Reminders', line: 'A nudge before your Circle or event.', steps: ['RSVP or join a Circle.', 'Choose event notifications in your settings.', 'Open your RSVP to update your plans.'], changes: 'Keep the date and time handy.' },
      ],
    },
    {
      title: 'Come back',
      line: 'Same people, same time.',
      photo: 'day-meditation-circle.jpg',
      photoAlt: 'A circle of people sitting together on a clifftop',
      features: [
        { id: 'f-zaps', icon: 'zap', name: 'Zaps', line: 'Points for eligible participation, practice and outreach.', steps: ['Check in at a gathering.', 'Finish something with your Circle.', 'Bring a friend to their first one.'], changes: 'Showing up becomes the game.' },
        { id: 'f-membership-p', icon: 'membership', name: 'Memberships', line: 'Join a Space with a recurring membership.', steps: ['Pick a Space you keep going back to.', 'Join their membership.', 'Check the tier’s listed benefits and any linked Circle access.'], changes: 'See the membership you’ve joined and its benefits.' },
      ],
    },
  ],
}

export const SPACES: Half = {
  id: 'spaces',
  label: 'For spaces',
  sub: 'Five jobs, one place',
  heading: 'Make a place for your next gathering.',
  note: 'Every paid plan has every tool. Opening a Space is free, Crew backs the work, and Business adds selling.',
  jobs: [
    {
      title: 'Be found',
      line: 'Put your page, your dates and your links where people look.',
      photo: 'gathering-04.jpg',
      photoAlt: 'An outdoor class with arms stretched wide on a garden lawn',
      features: [
        { id: 'f-page', icon: 'page', name: 'Your Space page', line: 'A page for your Space you change yourself.', tier: 'Crew', steps: ['Add your story, photos and hours.', 'Show the Circles and events linked to your Space.', 'Edit anytime, no designer needed.'], changes: 'People see what you run before they walk in.' },
        { id: 'f-website', icon: 'edit', name: 'Website and themes', line: 'A website for your Space, in a theme you pick.', tier: 'Crew', steps: ['Pick a theme and add your pages.', 'Change the words and photos yourself.', 'Publish when it looks right.'], changes: 'People can read about you on a site of your own.' },
        { id: 'f-spotlight', icon: 'link', name: 'Spotlight', line: 'One link page that holds your links, in your order.', tier: 'Crew', steps: ['Turn on your Space’s Spotlight.', 'Add your links and put them in order.', 'Share it in your bio or on a card.'], changes: 'Send people to one page instead of five.' },
        { id: 'f-standing', icon: 'standing', name: 'Listed on What’s happening', line: 'Your dates on the local calendar, placed by how you gather, never sold.', tier: 'Crew', steps: ['Post a Circle or an event from your Space.', 'It shows on What’s happening for your town.', 'Standing reflects how your Space gathers.'], changes: 'People browsing nearby can find your next date.' },
        { id: 'f-links', icon: 'share', name: 'Short links and QR codes', line: 'A short link and a printable code for any page, plus a code you can re-point after you print it.', tier: 'Crew', steps: ['Make a short link for a page you want to share.', 'Download its QR code for a flyer or a card.', 'See the scans and taps it gets.'], changes: 'Point a flyer straight at the right page.' },
        { id: 'f-domain', icon: 'globe', name: 'Custom domain', line: 'Use a web address you own for your site. An add-on on Business, included with Collective.', tier: 'Business', steps: ['Connect a domain you already own.', 'Add the DNS records we show you.', 'Your site opens at your own address.'], changes: 'Print your own address on everything.' },
      ],
    },
    {
      title: 'Gather',
      line: 'Run the dates and know who came.',
      photo: 'gathering-12.jpg',
      photoAlt: 'A group dancing barefoot on a beach in the late sun',
      features: [
        { id: 'f-events-s', icon: 'ticket', name: 'Events and series', line: 'One-off dates and dates that repeat.', tier: 'Crew', steps: ['Add a date, a place and a capacity.', 'Repeat it as a series if it comes back.', 'It appears on the local calendar.'], changes: 'Share the details people need to take part.' },
        { id: 'f-doorqr', icon: 'qr', name: 'RSVPs and check-in', line: 'Guests RSVP, then scan your door QR to say they made it.', tier: 'Crew', steps: ['Guests RSVP from your event page.', 'Print your Space’s QR once. Guests scan it at the door.', 'Check-ins appear in your contacts.'], changes: 'Look back at who said yes and who made it.' },
        { id: 'f-firsttimers', icon: 'nudge', name: 'First-timer nudges', line: 'See a first-timer notification after an eligible check-in.', tier: 'Crew', steps: ['A first-timer checks in.', 'Check your notifications for their name.', 'Use their name when you welcome them.'], changes: 'Welcome a first-timer by name.' },
        { id: 'f-circles-s', icon: 'circle', name: 'Circles', line: 'Your steady place.', tier: 'Crew', steps: ['Create a Circle with a time and a door.', 'Run it yourself or with a Host.', 'Members choose their event notification settings.'], changes: 'Give your Circle a regular time to meet.' },
        { id: 'f-handoff', icon: 'host', name: 'Hosts', line: 'Hand a Circle to a regular.', tier: 'Crew', steps: ['Invite a regular to host.', 'They run it under your Space.', 'You see check-ins from every Circle.'], changes: 'Share the hosting with someone you know.' },
        { id: 'f-calendar-s', icon: 'event', name: 'Calendar', line: 'Your events, plans and to-dos on one calendar.', tier: 'Crew', steps: ['See every date your Space runs in one place.', 'Share your calendar’s subscribe link.', 'People add it to Google or Apple Calendar once, and it stays current.'], changes: 'Keep your dates in front of the people who come.' },
      ],
    },
    {
      title: 'Teach and guide',
      line: 'Give people a path to follow.',
      photo: 'gathering-07.jpg',
      photoAlt: 'Two people stretching side by side on beach mats',
      features: [
        { id: 'f-journeys', icon: 'compass', name: 'Journeys', line: 'Paths of a few weeks, built from your practices.', tier: 'Crew', steps: ['Pick the practices that belong together.', 'Set out the weeks in order.', 'Publish it for people to start.'], changes: 'People follow a path you laid out.' },
        { id: 'f-practices', icon: 'practice', name: 'Practices', line: 'The things your people do, each with its own timer.', tier: 'Crew', steps: ['Write a practice in your own words.', 'Set its timer.', 'People log it when they do it.'], changes: 'Give people something to do between gatherings.' },
        { id: 'f-courses', icon: 'lesson', name: 'Courses', line: 'Run a Journey as a course, with a start date and a group going through it together.', tier: 'Crew', steps: ['Pick a Journey you have built.', 'Set a start date for the group.', 'Guide the group through it week by week.'], changes: 'Teach the same path to a new group each time.' },
        { id: 'f-programs-s', icon: 'program', name: 'Programs', line: 'A path your Circle walks together.', tier: 'Crew', steps: ['Start from a format or write your own.', 'Set the weeks and the sessions.', 'Members move through it together.'], changes: 'Set out the sessions people can follow together.' },
      ],
    },
    {
      title: 'Get paid',
      line: 'Fair when it pays.',
      photo: 'night-yoga-rave-web.jpg',
      photoAlt: 'People dancing under pink light at a night event',
      features: [
        { id: 'f-tickets', icon: 'ticket', name: 'Tickets + refunds', line: 'Sell tickets and manage your guest list.', tier: 'Business', steps: ['On Business, set a ticket price and a capacity.', 'Guests pay at checkout.', 'Review the order and refund controls if plans change.'], changes: 'No spreadsheet on the night.' },
        { id: 'f-memberships', icon: 'membership', name: 'Memberships', line: 'Recurring support with the benefits you set.', tier: 'Business', steps: ['Set a monthly price.', 'Link a Circle if you want the tier to include access, subject to capacity.', 'Manage payouts through your connected account.'], changes: 'Offer a recurring way to support your Space.' },
        { id: 'f-bookings', icon: 'clock', name: 'Bookings', line: 'Services people book in the hours you offer.', tier: 'Business', steps: ['Set the services you offer and your weekly hours.', 'People pick a time that suits them.', 'On Business, take payment when they book.'], changes: 'Stop trading messages to find a time.' },
        { id: 'f-shop', icon: 'tag', name: 'Shop', line: 'Your catalog and orders, on a Shop tab on your Space.', tier: 'Business', steps: ['Add what you offer to your catalog.', 'People check out on your Space.', 'Follow each order in your Shop console.'], changes: 'Keep what you make next to your gatherings.' },
        { id: 'f-tips', icon: 'tip', name: 'Tips', line: 'A way for guests to say thanks after an event they enjoyed.', tier: 'Crew', steps: ['Guests tip after checking in.', 'Stripe manages payouts to your connected account.', 'No platform fee, only card processing.'], changes: 'Give guests a way to leave a tip.' },
        { id: 'f-donations', icon: 'giveback', name: 'Donations', line: 'A fund people can give to, with the amounts you suggest.', tier: 'Crew', steps: ['Name your fund and say what it is for.', 'Pick the amounts people can choose from.', 'Share it from your page.'], changes: 'Give supporters a way to give between gatherings.' },
      ],
    },
    {
      title: 'Keep in touch',
      line: 'Remember everyone and invite them back.',
      photo: 'gathering-09.jpg',
      photoAlt: 'Regulars in a big group hug after a session',
      features: [
        { id: 'f-contacts', icon: 'contacts', name: 'Contacts and CRM', line: 'Who came, who’s new, and a pipeline for the people you work with.', tier: 'Crew', steps: ['Check-ins build your list automatically.', 'Move people and deals through the stages of your pipeline.', 'Keep private notes on each person.'], changes: 'Find anyone who has been in touch, and where things stand.' },
        { id: 'f-email', icon: 'send', name: 'Email + win-back', line: 'Invite people who have not been in a while.', tier: 'Crew', steps: ['Pick a group from your contacts.', 'Send an update or a win-back note.', 'Share a date or a note about what is next.'], changes: 'Keep a way to send another invitation.' },
        { id: 'f-automations', icon: 'settings', name: 'Automations', line: 'Rules and drip emails that run on their own.', tier: 'Crew', steps: ['Pick who it is for from your contacts.', 'Write the emails and set the gaps between them.', 'Turn it on, and it runs for each person it fits.'], changes: 'Follow up with new people without a reminder on your list.' },
        { id: 'f-conversations', icon: 'message', name: 'Conversations', line: 'One inbox for your Space. Assign a thread and reply as your Space.', tier: 'Crew', steps: ['Messages to your Space land in one inbox.', 'Assign a thread to someone on your team.', 'Reply as your Space. Their answer comes back to the same place.'], changes: 'Keep every conversation with your people in one place.' },
        { id: 'f-vera', icon: 'vera', name: 'Vera', line: 'Help finding, planning and creating, included with fair use.', tier: 'Crew', steps: ['Ask Vera to find a Circle, event or practice.', 'Turn a flyer into an event draft or get questions to guide your writing.', 'Review the details and choose what to keep.'], changes: 'Get a first event draft while keeping your words your own.' },
      ],
    },
    {
      title: 'Grow together',
      line: 'More than one group? Same tools, more room.',
      photo: 'gathering-08.jpg',
      photoAlt: 'A crowd of friends in one big embrace',
      features: [
        { id: 'f-partners', icon: 'host', name: 'Partner hub', line: 'Separate groups that work together, each keeping its own members and payouts.', tier: 'Collective', steps: ['Invite the Spaces you partner with.', 'Share one calendar and cross-list each other’s Circles and Journeys.', 'Each partner keeps its own members, contacts and payouts.'], changes: 'Your groups show up as one scene without merging into one business.' },
        { id: 'f-chapters', icon: 'space', name: 'Locations', line: 'One organization, every location under one home.', tier: 'Network', steps: ['Add each location as its own Space.', 'Configure membership sharing and central administration across locations.', 'A roll-up report shows the whole network.'], changes: 'Give each location its own tools and keep a view across the network.' },
      ],
    },
  ],
}

/** How many features a half carries (the jump bar's count pill). */
export const featureCount = (h: Half) => h.jobs.reduce((n, j) => n + j.features.length, 0)

/**
 * How far below the top of the viewport a linked feature lands: clear of the site header and the sticky
 * jump bar. One number for the pre-paint script in frequency-features.tsx and the hash handler in
 * features-motion.tsx, so the page settles once instead of moving again after hydration (SCAN-1265).
 */
export const FEATURE_SCROLL_OFFSET = 170
