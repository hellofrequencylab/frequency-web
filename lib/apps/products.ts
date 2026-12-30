import { compareTaskOrder, scoreTask, taskTerms, tasks } from './task-index'
import { slugify } from '@/lib/utils'
// Product names group existing pages and functions. Availability is resolved by the
// caller's own session and the Space menu before anything reaches a member's browser.
export const PRODUCT_GROUPS = ['Community', 'Personal', 'Business', 'Network'] as const
export type ProductGroup = typeof PRODUCT_GROUPS[number]
export const PRODUCTS = {
  events: ['Events', 'Community', 'Find a gathering nearby or host your own.'],
  circles: ['Circles', 'Community', 'Gather friends, welcome members and plan what’s next.'],
  market: ['Market', 'Community', 'Trade locally, find housing or ask a seller about a listing.'],
  messages: ['Frequency Relay', 'Business', 'Handle team conversations in Inbox and track contacts, deals and follow-ups in Sales Flow.'],
  qr: ['QR Studio', 'Business', 'Change where printed codes lead, schedule redirects and track scans.'],
  maps: ['Mindmap Studio', 'Business', 'Answer a few questions and see your business, product or project as a map in four styles.'],
  cards: ['Membership Card', 'Personal', 'Show your virtual QR card and manage your physical NFC card from one place.'],
  spot: ['Spotlight', 'Personal', 'Share a personal profile or publish a separate link page for a Space.'],
  staff: ['Team', 'Business', 'Invite staff, set roles and work with independent collaborators.'],
  time: ['Calendar', 'Business', 'Schedule events, bookings and tasks together. Manage people and roles in Team.'],
  learn: ['Journeys', 'Personal', 'Build a guided course for others, on your own or through a Space.'],
  chart: ['OneSky', 'Personal', 'Explore four chart systems and download your reading. Create individual reports for clients in Business.'],
  sales: ['Sales Flow', 'Business', 'Track leads, move deals forward and plan the next conversation.'],
  shop: ['Marketplace', 'Business', 'Sell through a Space, manage inventory and fulfill orders.'],
  book: ['Bookings', 'Business', 'Set availability and check upcoming appointments.'],
  members: ['Memberships', 'Business', 'Manage tiers, benefits and member access.'],
  web: ['Websites', 'Business', 'Publish a branded website and manage pages, themes and domains.'],
  program: ['Programs', 'Business', 'Adapt a Frequency program or create your own.'],
  loyal: ['Regulars', 'Business', 'Check in returning customers and redeem rewards.'],
  audio: ['Airwaves', 'Business', 'Publish a show and give listeners a home for saved audio in Listen.'],
  media: ['Loom', 'Business', 'Organize media and see where each file appears.'],
  insight: ['Insights', 'Business', 'Review visits, referrals and which scans led to bookings.'],
  give: ['Giving', 'Business', 'Manage a donation fund and suggested gifts.'],
  drive: ['Campaigns', 'Business', 'Draft and schedule messages for your audience.'],
  hunt: ['Hunts', 'Business', 'Build a neighborhood trail and reward stops with a Local Pass.'],
  door: ['Check-in & Loyalty', 'Business', 'Check guests in with Door Team and reward repeat visits with Regulars.'],
  partner: ['Partners', 'Network', 'Coordinate listings and a calendar across independent Spaces.'],
  // The name stays Chapters for now: appSlug reads it, so it is the /build/apps URL. The words say Locations (ADR-2041).
  network: ['Chapters', 'Network', 'Manage location leaders and shared settings.'],
  pass: ['Local Pass', 'Community', 'Collect rewards at participating stops on a Hunt.'],
  listen: ['Listen', 'Community', 'Return to saved Airwaves episodes and open your digital purchases.'],
  housing: ['Housing', 'Community', 'Find a home or roommate and send a private inquiry through Market.'],
  match: ['Resonance', 'Community', 'Meet people with shared interests through mutual introductions.'],
  guide: ['Concierge', 'Business', 'Answer visitor questions from Space FAQs and hand off to a person in Relay.'],
  device: ['Device Studio', 'Business', 'A limited pilot, run by Frequency staff, that writes and verifies NFC stickers and cards.'],
} as const satisfies Record<string, readonly [string, ProductGroup, string]>

export type ProductId = keyof typeof PRODUCTS
export const productIds = Object.keys(PRODUCTS) as ProductId[]

// Keep feature IDs for saved links, reviews and permission checks. Only apps get top-level cards.
export const featureHomes = {
  housing: 'Market', match: 'Resonance', pass: 'Hunts', listen: 'Airwaves',
  media: 'Shared media library', loyal: 'Check-in & Loyalty',
} as const
export const isFeature = (id: ProductId) => Object.hasOwn(featureHomes, id)
// Relay has one catalog entry. The workspaces keep separate access checks and reviews.
export const workspaceParents = { sales: 'messages' } as const satisfies Partial<Record<ProductId, ProductId>>
export const relayWorkspaces = { messages: 'Inbox', sales: 'Sales Flow' } as const
export type RelayWorkspace = keyof typeof relayWorkspaces
export const appIds = productIds.filter(id => !isFeature(id) && !Object.hasOwn(workspaceParents, id))
export const sharedApp = (id: ProductId) => id === 'spot' || id === 'learn' || id === 'chart' || id === 'events' || id === 'circles'
export function inGroup(id: ProductId, group: string) {
  return PRODUCTS[id][1] === group || (group === 'Business' && sharedApp(id))
}
export function audience(id: ProductId) {
  return PRODUCTS[id][1] + (sharedApp(id) ? ' + Business' : '')
}
export const businessGroups: {title:string; ids:ProductId[]}[] = [
  {title:'Team & scheduling',ids:['staff','time','book','events','door']},
  {title:'People & outreach',ids:['circles','members','messages','drive','guide']},
  {title:'Sales & insights',ids:['shop','give','insight']},
  {title:'Publishing & learning',ids:['web','spot','program','learn','audio']},
  {title:'Experiences & tools',ids:['qr','device','hunt','maps','chart']},
]
// A tool can have several homes, but never contributes an extra app or license.
export type BuiltIn = {
  label: string
  about: string
  home: string
  hosts: ProductId[]
  id?: keyof typeof featureHomes
}
// A built-in that is also a product is named by its PRODUCTS row, so the name is typed once
// and the library, saved links and reviews cannot drift apart.
const feature = (id: keyof typeof featureHomes, home: string, about: string, hosts: ProductId[]): BuiltIn =>
  ({ id, label: PRODUCTS[id][0], home, about, hosts })
export const builtIns: Record<ProductGroup,BuiltIn[]> = {
  Community: [
    {label:'Messages',home:'Inbox',about:'Chat with people or groups. Relay adds a shared business inbox.',hosts:['messages']},
    feature('match','Connections','Discover mutual introductions.',['circles']),
    feature('housing','Market','Find a room, home or roommate.',['market']),
    feature('pass','Hunts','Collect rewards at participating stops.',['hunt']),
    feature('listen','Airwaves','Revisit saved episodes and open digital purchases.',['audio']),
  ],
  Personal: [
    {label:'Personal QR',home:'Membership Card',about:'Show or download your virtual profile code.',hosts:['cards']},
    {label:'Energy Matrix',home:'Profile',about:'Review your birth chart and Human Design bodygraph, then choose what to share.',hosts:['chart']},
    {label:'Academy',home:'Training',about:'Start a lesson or return to a course.',hosts:['learn']},
  ],
  Business: [
    {label:'Space home',home:'Space dashboard',about:'See today’s work, setup, settings and Vera preferences.',hosts:['staff','time']},
    {label:'Money',home:'Space dashboard',about:'Check payment readiness and payouts for what you sell.',hosts:['book','members','shop','give']},
    {label:'Plan & billing',home:'Space settings',about:'Manage your subscription and verification.',hosts:[]},
    {label:'Automations',home:'Relay + Campaigns',about:'Set triggers, drip sequences and follow-up rules.',hosts:['messages','drive']},
    {label:'Capture',home:'Relay + QR Studio',about:'See sources, email consent and the next handoff.',hosts:['messages','qr']},
    {label:'Today & projects',home:'Calendar',about:'Track tasks, deadlines, projects and calendar feeds.',hosts:['time']},
    {label:'Community wall',home:'Space',about:'Manage discussions and moderate posts.',hosts:['circles']},
    {label:'Practices',home:'Journeys + Programs',about:'Create a practice and add a timer.',hosts:['learn','program']},
    {label:'Reviews',home:'Spotlight + Insights',about:'Find feedback on your public Space page.',hosts:['spot','insight']},
    {label:'Space cards',home:'Check-in & Loyalty',about:'Manage your Space’s NFC cards and cardholder perks.',hosts:['door']},
    feature('loyal','Check-in & Loyalty','Reward returning visitors.',['door']),
    feature('media','Publishing','Reuse shared media across publishing tools.',['web','audio','program']),
  ],
  Network: [
    {label:'Listing invitations',home:'Partners',about:'Space owners can answer invitations to share Circles and Journeys.',hosts:['partner']},
  ],
}
export const appSlug = (id: ProductId) => slugify(PRODUCTS[id][0])
export const toolSlug = (tool: BuiltIn) => tool.id ? appSlug(tool.id) : 'built-in/'+slugify(tool.label)
export const allBuiltIns = PRODUCT_GROUPS.flatMap(group=>builtIns[group])
export const appAliases: Partial<Record<ProductId, string>> = {
  staff: 'people invitations roles seats staff collaborators businesses leadership permissions roster',
  events: 'host tickets RSVP check in door', circles: 'private groups community wall moderation',
  drive: 'campaigns automation email design sender style segments sequences drips',
  insight: 'reviews reach analytics reputation', spot: 'reviews reputation profile', program:'practices timer', learn:'practices courses',
  cards: 'membership cards personal QR code virtual physical badge NFC programmable tap contact vCard cardholder card reader Crew',
  messages: 'messaging email threaded chat AI summaries shared inbox sales flow CRM contacts leads deals pipeline follow-ups playbooks automation sequences capture links handoffs',
  sales: 'sales CRM contacts pipeline', time: 'team calendar team planner calendar & projects scheduling tasks today projects calendar feeds subscribe',
  door: 'door team regulars attendance scanner stamp cards rewards',
  shop: 'shop ecommerce storefront', web: 'sites website builder', market: 'housing rentals roommates',
  audio: 'listen meditations', hunt: 'local pass scavenger', match: 'introductions', chart: 'one sky astrology human design',
  maps: 'mind map flowchart systems mapping', qr: 'dynamic QR codes NFC redirects', device: 'unicorn writer hardware',
}
const BUILT_IN = {
  chat: ['Messages', 'Talk with people and groups.'],
  academy: ['Academy', 'Browse training, programs and your next lesson.'],
  matrix: ['Energy Matrix', 'Open your personal birth chart and Human Design bodygraph.'],
  team: ['Frequency team', 'Manage the information you share with colleagues.'],
  home: ['Space home', 'Open your dashboard, setup and settings.'],
  money: ['Money', 'Review offers, payments and payout readiness.'],
  billing: ['Plan & billing', 'Manage your Frequency subscription and verification.'],
  publishing: ['Publishing', 'Organize the content your Space offers.'],
  orders: ['Purchase library', 'Review past orders and purchases.'],
} as const
export type DestinationId = ProductId | keyof typeof BUILT_IN
export type Destination = {
  id: DestinationId
  name: string
  summary: string
  section: ProductGroup | 'Included'
  href: string
  links?: { label: string; href: string; keywords?: string }[]
}

function card(id: DestinationId, href: string, context?: string): Destination {
  if (Object.hasOwn(BUILT_IN, id)) {
    const [name, summary] = BUILT_IN[id as keyof typeof BUILT_IN]
    return { id, name, summary, href, section: 'Included' }
  }
  const [name, section, summary] = PRODUCTS[id as ProductId]
  return { id, name, href, section: isFeature(id as ProductId) ? 'Included' : section, summary: context ?? summary }
}

export function myApps(access: { charts: boolean; team: boolean; trails: boolean; /** Trails can be played (LIVE-4806), even when making one is still off. */ playTrails?: boolean }) {
  const tools: Destination[] = [
    card('events', '/events'), card('circles', '/circles'), card('market', '/market'),
    card('cards', '/apps/membership-card'),
    { ...card('maps', '/apps/mindmap-studio'), section: 'Included', name: 'My maps', summary: 'Open and edit your saved maps.' },
    card('spot', '/settings/profile/spotlight'),
    card('learn', '/journeys', 'Browse Journeys and continue a course.'),
  ]
  if (access.charts) tools.push(card('chart', '/apps/onesky', 'Explore your full chart and save a private report across four traditions.'))
  // Your trails links on to the find page, so a member who can make one still starts there.
  if (access.trails || access.playTrails) tools.push(card('hunt', access.trails ? '/hunts/edit' : '/play'))
  tools.push(card('chat', '/messages'), card('academy', '/academy'), card('orders', '/orders'), card('listen', '/apps/listen'))
  if (access.charts) tools.push(card('matrix', '/profile/chart'))
  if (access.team) tools.push(card('team', '/team'))
  return tools
}

// Inputs come from the resolved menu. Each shortcut must have its own visible source.
// Granting a sibling (e.g. Inbox) never grants another workspace (e.g. Sales Flow).
type LaunchModule = { id: string; deepLink?: (slug: string) => string }
type LaunchAccess = {
  partners: boolean; chapters: boolean; reports?: boolean
  /** Visitors can open the public Network page now (loadSpaceApps decides). */
  networkPage?: boolean
  owner?: boolean; nonprofit?: boolean; manageMenu?: boolean; spaceId?: string; cards?: boolean; profile?: boolean; concierge?: boolean
}
export function spaceApps(slug: string, modules: LaunchModule[], access: LaunchAccess) {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) return []
  const base = '/spaces/' + slug
  const visible = new Map<string,string>()
  for (const mod of modules) {
    const href = mod.deepLink?.(slug)
    if (href?.startsWith(base+'/') && !href.includes('..') && !/[\\%]/.test(href)) {
      visible.set(mod.id,href)
    }
  }
  type Item = NonNullable<Destination['links']>[number]
  const opt = (label:string, href?:string, keywords?:string): Item[] =>
    href ? [{label,href,keywords}] : []
  const tool = (key:string, label:string, path?:string, keywords?:string) => {
    const link=visible.get('space.'+key)
    return opt(label, link && (path ? base+path : link),keywords)
  }
  const entries: Destination[] = []
  function add(id:DestinationId, items:Item[], summary?:string) {
    if (!items.length) return
    const entry = card(id,items[0].href,summary)
    if (entry.section !== 'Included' && entry.section !== 'Network') entry.section = 'Business'
    entry.links=items
    entries.push(entry)
  }
  const today=tool('calendar','Today','/settings/today')
  const publish=tool('content','Content')
  const wall=tool('wall','Community wall',undefined,'moderation discussion')
  const reviews=tool('reviews','Reviews',undefined,'reputation feedback')
  const practices=tool('practices','Practices',undefined,'timer practice builder')
  const capture=tool('doors','Capture links',undefined,'lead magnet card swap')
  const automation=tool('automation','Automations',undefined,'drip sequences triggers rules')
  const scan=tool('scanners','Check in',undefined,'door team loyalty regulars rewards')
  const shared=tool('shared','Shared contacts',undefined,'shared with team handoff')
  const home=tool('basics','Dashboard','/manage')
  const memberships=tool('memberships','Memberships','/settings/offerings?tab=memberships')
  const bookings=tool('booking','Bookings','/settings/offerings?tab=bookings')
  const giving=tool('donations','Donations','/settings/offerings?tab=donations')
  const enrolled=visible.has('space.circles')
  const network=visible.has('space.chapters') && access.chapters
  const listings=access.owner && access.profile ? tool('listings','Listing invitations',undefined,'cross listing collective partners') : []
  const team=[...tool('people','Staff & roles',undefined,'seats invitations roster'),...tool('collaborators','Collaborators')]
  // The bare conversations route can open Email. Relay's explicit Inbox choice must stay in Relay.
  const inbox=tool('conversations','Inbox','/crm/conversations?view=inbox','team conversations email')
  const flow=tool('crm','Sales Flow','/crm?view=pipeline','pipeline deals')
  const leads=tool('leads','Lead capture',undefined,'source consent follow-up')
  const emails=[...tool('comms','Campaigns',undefined,'segments sender verification email'),...tool('marketing','Email designer'),...tool('emailstyle','Brand & style')]
  const calendar=tool('calendar','Calendar')
  const eventTools=tool('calendar','Manage events','/settings/calendar?desk=events','tickets RSVP')
  const appLink=access.spaceId && /^[a-zA-Z0-9_-]+$/.test(access.spaceId)
    ? '/events/new?space='+encodeURIComponent(access.spaceId) : undefined
  const basics=tool('basics','Page settings')

  // Settings and operating essentials have one compact home rather than extra app cards.
  if (home.length) add('home',[
    ...home,...today,...tool('basics','Setup','/setup'),...basics,
    ...(access.manageMenu ? tool('basics','Modules','/manage/modules') : []),
    ...tool('coach','Vera settings'),...(!enrolled?wall:[]),...(!access.partners?listings:[]),
    ...(!inbox.length&&!flow.length?[...leads,...capture,...shared,...automation]:[]),
  ])
  if (visible.has('space.offerings')||visible.has('space.payments')) add('money',[
    ...tool('offerings','Payment readiness'),...tool('payments','Payouts'),...bookings,...memberships,...giving,
  ])
  add('billing',[...tool('billing','Subscription'),...(access.nonprofit ? tool('billing','Verification','/settings/billing/verify') : [])])
  add('publishing',[...publish,...practices,...tool('loom','Loom',undefined,'media photos recordings')])

  if (team.length) add('staff',[...team,...tool('people','Leadership','/manage/leadership'),...shared],
    team.length>1 ? undefined : team[0].label==='Collaborators' ? 'Manage independent businesses working in your Space.' : 'See who works here and manage team roles.')
  if (calendar.length) add('time',[...calendar,...today,...tool('calendar','Projects','/settings/plans'),
    ...tool('calendar','Tasks','/settings/todos'),...tool('calendar','Public calendar','/settings/calendar?as=public','subscribe calendar feed'),
    ...tool('people','Manage team')],
    'See availability, events, bookings and project deadlines in one shared calendar.')
  if (eventTools.length) add('events',[...eventTools,...opt('Host an event',appLink),...tool('calendar','Public listings','/events'),...scan],
    'Host gatherings, manage your event list and welcome guests.')
  if (scan.length) add('door',[...scan,...(access.cards ? tool('scanners','Space cards','/settings/offerings?tab=checkin&view=card','NFC perks') : [])],
    'Check in guests and manage repeat visits.')
  if (enrolled) add('circles',[...tool('circles','Manage Circles'),...wall],'Manage Space Circles and community conversations.')
  if (memberships.length) add('members',[...memberships,...tool('memberships','Member roster','/settings/offerings?tab=memberships&view=members'),
    ...tool('memberships','Benefits','/settings/offerings?tab=memberships&view=benefits')])
  if (bookings.length) add('book',[...bookings,...tool('booking','Public booking page','/book','share appointment link'),...calendar],
    'Set availability and check upcoming appointments.')
  add('give',giving)
  add('shop',tool('services','Marketplace'))
  const relay=[...inbox,...flow,...tool('crm','Contacts',undefined,'CRM database'),...leads,...capture,...shared,...automation]
  if (inbox.length||flow.length) add('messages',relay,inbox.length&&flow.length ? 'Inbox and Sales Flow share one place for conversations and follow-ups.' :
    relay.map(a=>a.label).join(' · '))
  // Visitors use Concierge on the contact page. The team works its questions in Inbox, so no Inbox, no shortcut.
  if (access.concierge && inbox.length) add('guide',[
    ...tool('conversations','Visitor questions','/crm/conversations?source=concierge','concierge FAQ front desk unanswered'),
    ...tool('basics','Edit answers','/manage?section=settings#space-faq-heading','FAQ questions'),
    ...tool('conversations','See it as a visitor','/contact'),
  ],'Answer visitors from your published questions and pick up what needs a person.')
  if (emails.length) add('drive',[...emails,...automation],'Create campaigns and manage your email settings.')
  if (visible.has('space.reach')) add('qr',[...tool('reach','QR Studio'),...capture])
  if (visible.has('space.reachreceipt')) add('insight',[...tool('reachreceipt','Your reach'),...tool('reach','QR codes and scans'),...bookings,...reviews])
  if (basics.length) add('spot',[...tool('basics','Spotlight','/manage/spotlight'),...reviews],'Introduce your Space, services and events.')
  add('web',[...tool('layout','Page layout'),...basics,
    ...(access.profile ? tool('basics','Offer page','/manage/offer') : []),
    ...(network && access.owner ? tool('chapters','Client websites','/settings/websites') : [])])
  if (visible.has('space.journeys')) add('learn',[...tool('journeys','Journeys'),...practices],'Publish a course for your Space.')
  if (visible.has('space.program')) add('program',[...tool('program','Programs'),...practices])
  add('audio',tool('airwaves','Airwaves'))
  if (access.reports) add('chart',opt('Client reports',base+'/onesky'),'Prepare a client report with permission, notes and selected chart sections.')
  if (access.partners) add('partner',[...opt('Partners',base+'/partners'),...listings])
  if (network) add('network',[...tool('chapters','Locations'),
    ...(access.networkPage ? tool('chapters','Public Network page','/network','visitor view locations chapters events calendar') : [])])
  return entries
}

export function searchApps(entries: Destination[], query: string, section: string, pinned: string[]) {
  const scores = new Map<Destination,number>()
  return entries.filter(row => {
    if (section === 'Apps' && row.section === 'Included') return false
    if (section === 'Built in' && row.section !== 'Included') return false
    if (section === 'Pinned' && !pinned.includes(row.id)) return false
    if (!['All','Apps','Built in','Pinned'].includes(section) && row.section !== section) return false
    // Search actual permitted tasks only. Never suggest an inaccessible Relay workspace by alias.
    const alias=row.id==='messages'||row.links ? '' : appAliases[row.id as ProductId]
    const id = row.id as keyof typeof tasks
    const canSearchTask = Object.hasOwn(tasks,id) &&
      (id!=='messages'||row.links?.some(link=>link.label===relayWorkspaces.messages)) &&
      (id!=='events'||!!row.links?.some(link=>link.label==='Host an event')) &&
      (id!=='staff'||!!row.links?.some(link=>link.label==='Staff & roles')) &&
      (id!=='learn'||!!row.links) && (id!=='chart'||!row.links)
    const task = canSearchTask ? taskTerms(id,false) : null
    const context = [row.summary,row.section,alias,
      row.links?.map(item=>[item.label,item.keywords].join(' ')).join(' '),
      row.id==='chart'?'astrology zodiac human design numerology':null,
      row.id==='home'?'settings':null,row.id==='time'?'team calendar planning planner':null,row.id==='staff'?'team':null,row.id==='chat'?'messaging dm':null,
      row.id==='door'?'door team regulars check-in loyalty':null,
    ].filter((x):x is string=>!!x)
    const score=scoreTask(query, [row.name, ...(task ? [PRODUCTS[id][0],task.label] : [])], task?.aliases ?? [], context)
    scores.set(row,score)
    return score>0
  }).sort((a,b) =>
    (scores.get(b)! - scores.get(a)!) ||
    Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) ||
    (query.trim() ? compareTaskOrder(a.id, b.id) : 0))
}
