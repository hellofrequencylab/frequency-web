import { taskOrder } from '@/lib/apps/task-index'
import { stories, type AppId } from '../app-studio/app-stories'

type Offer = [slug: string, promise: string, example: string, next: AppId]
export const offers: Record<AppId, Offer> = {
  maps: [
    'mindmap',
    'Turn a list of notes into a mind map',
    'Planning a workshop? Put Venue and Invitations on separate branches. Move Confirm capacity under Venue and export the plan for your cohost.',
    'time',
  ],
  qr: [
    'qr',
    'Take people from print to a page',
    'A flyer for a single workshop can link straight to registration. A sign that stays up all season needs a managed code if the address will change.',
    'events',
  ],
  spot: [
    'spotlight',
    'One link for everything you do',
    'Set up a link in bio for a ceramic artist. Lead with the next open studio, put the shop second and explain how to request a custom piece.',
    'web',
  ],
  events: [
    'events',
    'Give your next gathering a guest list',
    'Host a sketch walk for twelve. Share the meeting point, set the guest limit and use the RSVP list to check everyone in at the trailhead.',
    'door',
  ],
  chart: [
    'onesky',
    'Read your birth chart four ways',
    'Start with just a birth date. Look at the numerology and zodiac readings first. If you know your birth time and place, add them to see houses and Human Design.',
    'learn',
  ],
  book: [
    'bookings',
    'Let clients pick a time that works',
    'Offer portrait sessions on Saturday mornings. Set a session length and a window of availability, then send one booking link. Check the confirmed appointment before reserving equipment.',
    'time',
  ],
  time: [
    'calendar',
    'See the whole studio week together',
    'Put a Friday class, a private lesson and a room setup task on the same calendar. Check the gap before the lesson to see whether the room can be reset in time.',
    'staff',
  ],
  circles: [
    'circles',
    'Keep your group together between meetups',
    'Start a neighborhood book club. Invite the first three readers, pick a meeting place and post the next book in the group conversation.',
    'events',
  ],
  cards: [
    'card',
    'Share your profile in a single scan',
    'At a makers’ market, open your card and let another member scan it. They can find your profile again after the stalls close.',
    'spot',
  ],
  door: [
    'checkin',
    'Move the line along at check-in',
    'Use the guest list at the first pottery class. For a recurring class, decide whether to add a stamp for each return visit and a reward for regulars.',
    'members',
  ],
  members: [
    'memberships',
    'Turn regular visits into a membership',
    'Write a simple offer for a print studio. Explain who gets access, which open hours are included and whether members bring their own paper.',
    'door',
  ],
  shop: [
    'shop',
    'Give your products a storefront',
    'List a limited run of mugs. Add a clear photo, enter the quantity you actually have and check each paid order before packing it.',
    'web',
  ],
  give: [
    'giving',
    'Collect one-time gifts for a shared goal',
    'Open a fund for a community garden. Describe the beds you want to repair and suggest a gift that covers one bag of soil.',
    'events',
  ],
  web: [
    'websites',
    'Bring your work together on one website',
    'Build a home for a dance studio. Put the class schedule first, link to private lessons and leave the shop in the navigation for returning students.',
    'book',
  ],
  learn: [
    'learn',
    'Teach a course one lesson at a time',
    'Start a three-lesson drawing course with a contour exercise. Ask learners to sketch a household object before the next lesson on shadows.',
    'program',
  ],
  staff: [
    'team',
    'Give teammates the access they need',
    'Invite a weekend host to help with arrivals. Check the role before sending the invitation, then review access when the season ends.',
    'time',
  ],
  messages: [
    'relay',
    'Give customer questions one shared inbox',
    'A visitor asks about a private class. Read the earlier replies before answering, then keep the next follow-up with the deal in Sales Flow.',
    'book',
  ],
  drive: [
    'campaigns',
    'Write to the people who signed up',
    'Draft a studio newsletter around one open house. Put the date in the subject, add one RSVP link and preview the message before choosing a send time.',
    'events',
  ],
  insight: [
    'insights',
    'See which scans lead to bookings',
    'Use separate managed codes for a front desk sign and a postcard. Compare scans and attributed bookings over the same week before ordering more prints.',
    'qr',
  ],
  program: [
    'programs',
    'Make a group program another host can run',
    'Turn a weekly walking group into a host guide. Include the welcome, the route briefing and a closing prompt another leader can use.',
    'circles',
  ],
  audio: [
    'airwaves',
    'Give listeners a home for your show',
    'Start a local history podcast with a short introduction. Give the first interview a descriptive title and check the recording before sharing the show.',
    'spot',
  ],
  partner: [
    'partners',
    'Share a calendar across independent Spaces',
    'A bookstore and a café cohost a reading. Agree on who owns the event, then share the listing so each partner can keep its own calendar.',
    'events',
  ],
  network: [
    'locations',
    'Run several locations with local leaders',
    'For three branches of a music school, decide what belongs to the whole school and who manages each local lesson schedule.',
    'staff',
  ],
  hunt: [
    'hunts',
    'Plan a neighborhood scavenger hunt',
    'Sketch a three-stop route from a mural to a bakery to a park. Write a clue for each stop and walk the whole route before inviting players.',
    'events',
  ],
  guide: [
    'concierge',
    'Help visitors find an answer before they ask',
    'Write a clear answer to “Where can I park?” with the entrance, the nearest public lot and who to contact for an accessible route.',
    'messages',
  ],
  device: [
    'devices',
    'Open a link with a tap',
    'For an exhibit label, choose the guide page, check the destination on a phone and plan a printed fallback for visitors without NFC.',
    'qr',
  ],
  market: [
    'market',
    'A neighborhood board for sharing things',
    'A lending post for a folding table could include its dimensions, pickup area and the day it needs to be returned. Posting is currently closed.',
    'circles',
  ],
}

export const starts: Partial<Record<AppId, [string, string]>> = {
  qr: ['/tools/qr', 'Make a free static code'],
  maps: ['/tools/mindmap', 'Make a mind map'],
  events: ['/post-your-event', 'Start an event'],
  spot: ['/free-spotlight', 'Create a profile'],
  web: ['/launch-your-website', 'Start a website'],
  drive: ['/email-marketing', 'Try the email builder'],
}
export const toolPath = (id: AppId) => '/tools/' + offers[id][0]
export const limited = (id: AppId) => ['Pilot', 'On hold'].includes(stories[id].tag)
export const guides = taskOrder.filter(
  (id): id is Exclude<AppId, 'maps' | 'qr'> => id !== 'maps' && id !== 'qr',
)
export const guideId = (slug: string) => guides.find((id) => offers[id][0] === slug)

export function description(id: AppId) {
  switch (id) {
    case 'events':
      return 'Set a time, place and guest limit. Share your event page and see who has reserved a spot.'
    case 'door':
      return 'Check guests in at your own event for free. Business adds stamp cards and rewards for regulars.'
    case 'chart':
      return 'Read one birth chart with OneSky. Comparing two charts is planned.'
    case 'maps':
      return 'Paste an outline, rearrange branches and download your map without signing in.'
    case 'qr':
      return 'Download a static QR code for free. Managed codes let you change the destination later.'
    case 'market':
      return 'Local listings are on hold. You can still sell products through a Space with Marketplace.'
    default:
      return stories[id].does
  }
}
