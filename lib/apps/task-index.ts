import type { ProductId, featureHomes, workspaceParents } from './products'

type Primary = Exclude<ProductId, keyof typeof featureHomes | keyof typeof workspaceParents>
// Registry order is the visitor's default order. These labels never grant access.
export const tasks = {
  maps: ['Make a mind map', 'mind map maker;mindmap generator;turn notes into a map;brainstorm;diagram;organize my ideas'],
  qr: ['Create a QR code', 'QR code generator;make a qr;scan link;qr maker;redirect printed code'],
  spot: ['Make a one-page profile', 'link in bio;profile page;bio link;linktree'],
  events: ['Host an event', 'RSVP page;event registration;organize an event;sell tickets'],
  chart: ['Explore a birth chart', 'birth chart;astrology;human design;numerology;zodiac;single person chart'],
  book: ['Let clients book me', 'appointment scheduling;scheduling;booking link;take appointments;book a session;appointment scheduler;reserve a time'],
  time: ['Share a team calendar', 'shared calendar;scheduling;group schedule;calendar feed;team schedule'],
  circles: ['Start a group', 'start a group;create a community;recurring meetup;club'],
  cards: ['Show my membership card', 'digital membership card;member pass;personal QR'],
  door: ['Check guests in at the door', 'event check in;check in;checkin;scan tickets;loyalty rewards'],
  members: ['Create a membership offer', 'membership tiers;subscriber benefits;recurring membership'],
  shop: ['Sell products online', 'online store;storefront;sell products;shop;product catalog'],
  give: ['Collect donations', 'donation page;accept donations;fundraising;donate'],
  web: ['Build a website', 'website builder;site builder;make a website;custom domain'],
  learn: ['Build a course', 'course builder;online lessons;learning path'],
  staff: ['Invite a teammate', 'invite staff;team roles;staff access;add a teammate'],
  messages: ['Answer customers together', 'shared inbox;team inbox;customer conversations'],
  drive: ['Draft a campaign', 'email marketing;newsletter;send a newsletter;email campaign'],
  insight: ['Measure which scans lead to bookings', 'QR analytics;referrals;conversion tracking;scan statistics'],
  program: ['Plan a group program', 'group program;cohort;class series;recurring series'],
  audio: ['Publish a podcast', 'podcast;audio player;recordings'],
  partner: ['Share listings with partners', 'partner calendar;cross listing;partner events'],
  network: ['Manage locations', 'multiple locations;chapters;location directory'],
  hunt: ['Explore a neighborhood trail', 'scavenger hunt;treasure trail'],
  guide: ['Answer common questions', 'FAQ chatbot;virtual assistant;visitor FAQ'],
  device: ['Check an NFC tag setup', 'NFC writer;program tags;write a sticker'],
  market: ['Find local listings', 'local marketplace;classifieds;roommates'],
} satisfies Record<Primary, [string, string]>

export const plannedChart = ['astrology matching','synastry','compare two charts','chart comparison','astrology compatibility']
export const taskOrder = Object.keys(tasks) as Primary[]
const taskRanks = new Map<string, number>(taskOrder.map((id, rank) => [id, rank]))

/** Break equal search scores consistently across filtered lists. Keep other destinations stable. */
export function compareTaskOrder(a: string, b: string) {
  return (taskRanks.get(a) ?? taskOrder.length) - (taskRanks.get(b) ?? taskOrder.length)
}

export function normalize(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ')
    .trim().replace(/\b(mindmap|checkin|onesky|q r)\b/g, x => ({mindmap:'mind map',checkin:'check in',onesky:'one sky','q r':'qr'})[x] ?? x)
    .replace(/\b(code|map|calendar|appointment|chart|booking|tier|event|podcast|location|task|link|course|group|product|invitation|donation|teammate|member|guest)s\b/g,'$1').replace(/\s+/g,' ')
}

export function scoreTask(query: string, exact: string[], aliases: string[], context: string[]) {
  const q = normalize(query)
  if (!q) return 1
  const labels = exact.map(normalize)
  if (labels.includes(q)) return 100
  const terms = aliases.map(normalize)
  if (terms.includes(q)) return 80
  const words = q.split(' ').filter(t=>!['i','want','a','an','the','my','to','for','please','how','do','can','me'].includes(t))
  if (!words.length) return 0
  const contains = (s:string) => words.every(w=>s.includes(w))
  if (labels.some(contains)) return 60
  if (terms.some(contains)) return 40
  return contains([...labels,...terms,...context.map(normalize)].join(' ')) ? 10 : 0
}

export function taskTerms(id: Primary, publicPage: boolean) {
  const [label,list] = tasks[id]
  return { label, aliases: [...list.split(';'), ...(id==='chart' && publicPage ? plannedChart : [])] }
}
