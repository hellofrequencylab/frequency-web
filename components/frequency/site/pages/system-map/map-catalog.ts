// Placement and example paths are editorial. Names, access, app counts, links and usage
// are derived from the same registry as the gated app library and plan builder.
import { appIds, appSlug, allBuiltIns, toolSlug, PRODUCTS, audience, type ProductId } from '@/lib/apps/products'
import { amountText, buckets, businessPrice, businessTop, collectivePrice, direct, expansions, partnerSpaces, quote, standaloneLimits, startPlan } from '@/lib/apps/plan-preview'
import { notOnSale, previewAnnual, previewNetwork } from '@/lib/apps/preview-copy'
import { appNotes } from '@/app/(marketing)/build/apps/app-notes'

const groups = {
  "circles": {
    "name": "Circles",
    "desc": "Start a group, keep the conversation going and welcome members.",
    "ids": ["circles", "members", "match", "chat", "wall", "channel", "trust"],
    "icon": "fq-circle",
    "color": "circles"
  },
  "events": {
    "name": "Events",
    "desc": "Find a gathering, book a spot and check in when you arrive.",
    "ids": ["events", "book", "door", "hunt", "pass", "loyal", "spacecards", "near", "ticket"],
    "icon": "fq-event",
    "color": "events"
  },
  "market": {
    "name": "Market",
    "desc": "Find local listings, sell through a Space and manage incoming payments.",
    "ids": ["market", "shop", "give", "housing", "money", "rewards", "wallet"],
    "icon": "shopping-bag",
    "color": "market"
  },
  "programs": {
    "name": "Programs",
    "desc": "Follow a Journey, practice together and share what you teach.",
    "ids": ["learn", "program", "audio", "listen", "academy", "practices", "quest", "studio", "journal", "mindless"],
    "icon": "fq-practice",
    "color": "programs"
  },
  "spaces": {
    "name": "Spaces",
    "desc": "Coordinate the people, schedule and public presence of a business.",
    "ids": ["staff", "time", "web", "spot", "maps", "space", "plan", "today"],
    "icon": "fq-space",
    "color": "spaces"
  },
  "personal": {
    "name": "Personal",
    "desc": "Use your own card and explore your private chart. Space reports require separate access.",
    "ids": ["cards", "chart", "personalqr", "matrix", "user"],
    "icon": "users",
    "color": "market"
  },
  "extras": {
    "name": "Outreach",
    "desc": "Share a link, answer a question and follow up on a conversation.",
    "ids": ["messages", "drive", "qr", "insight", "guide", "device", "media", "capture", "automation", "reviews"],
    "icon": "layers-3",
    "color": "programs"
  },
  "partners": {
    "name": "Network",
    "desc": "Coordinate listings and activity across independent Spaces or managed locations.",
    "ids": ["partner", "network", "invitations"],
    "icon": "handshake",
    "color": "events"
  },
  "shared": {
    "name": "Platform",
    "desc": "Explore the services that support the rest of Frequency. These are internal functions.",
    "ids": ["launch", "email", "ai", "shell", "infra", "pages", "ops", "build", "seed", "contacts"],
    "icon": "network",
    "color": "circles"
  }
}
const infrastructure: Record<string, string[]> = {
  "mindless": ["Mindless", "Start a quiet timed session right away.", "/mindless", "Mindless"],
  "journal": ["Journal", "Capture a thought and find it again privately.", "/journal", "Journal"],
  "contacts": ["Contacts", "Remember a person and how you met.", "/connections", "Contacts"],
  "quest": ["The Quest", "Build a self-care practice across different creators and track it over time.", "/crew", "The Quest"],
  "studio": ["Practice Library", "Find a practice, adapt it and do it now.", "/practices", "Practice Library"],
  "near": ["Discover", "See what is happening around you today.", "/discover", "Discover"],
  "launch": ["Launch", "Start a Space and publish one useful thing.", "/launch", "Launch"],
  "rewards": ["Rewards", "Recognize participation without fragmenting the reward system.", "/rewards", "Rewards"],
  "ticket": ["Tickets", "Reserve, retrieve and validate entry.", "/events", "Choose an Event"],
  "channel": ["Channels", "Keep a discussion or resource collection together.", "/channels", "Channels"],
  "email": ["Email delivery", "Get the right message to a person and the answer back to the right thread.", "/spaces", "Choose a Space"],
  "wallet": ["Checkout & wallet", "Collect a payment and retain proof.", "/orders", "Checkout & wallet"],
  "trust": ["Reviews & safety", "Decide whom to trust and report a problem.", "/support", "Reviews & safety"],
  "ai": ["Vera", "Help a person finish the task they are already doing.", "/help", "Ask for help"],
  "user": ["Account & identity", "Sign in once and control personal identity and privacy.", "/settings", "Account & identity"],
  "shell": ["App shell & design", "Launch the same feature from a link, sidebar or embedded block.", "/features", "Platform features"],
  "infra": ["Infrastructure", "Keep data, devices and connected services working across apps.", "/features", "Platform features"],
  "pages": ["Public content", "Explain Frequency, rank in search and lead visitors into the right app.", "/features", "Public content"],
  "ops": ["Operations", "Run staff work, budgets, access, reporting and support.", "/admin", "Operations"],
  "build": ["Build library", "Read approved internal strategy and planning material.", "/build", "Build library"],
  "seed": ["Imports & seeding", "Bring content into Frequency for review and owner claim.", "/admin/import", "Imports & seeding"]
}
const icons: Record<string, string> = {
  "events": "fq-event",
  "circles": "fq-circle",
  "market": "shopping-bag",
  "messages": "messages-square",
  "qr": "scan",
  "maps": "git-fork",
  "spot": "globe",
  "time": "calendar-days",
  "learn": "fq-practice",
  "chart": "orbit",
  "sales": "fq-contacts",
  "shop": "shopping-bag",
  "book": "calendar-days",
  "members": "users",
  "web": "globe",
  "program": "layers-3",
  "loyal": "handshake",
  "audio": "fq-practice",
  "media": "images",
  "insight": "fq-chart",
  "give": "fq-wallet",
  "drive": "messages-square",
  "hunt": "compass",
  "door": "scan",
  "partner": "handshake",
  "network": "network",
  "pass": "fq-wallet",
  "listen": "fq-practice",
  "housing": "fq-space",
  "match": "users",
  "guide": "messages-square",
  "device": "scan",
  "academy": "fq-practice",
  "matrix": "users",
  "team": "users",
  "chat": "fq-circle",
  "mindless": "fq-practice",
  "journal": "users",
  "contacts": "fq-circle",
  "quest": "fq-practice",
  "studio": "fq-practice",
  "near": "fq-event",
  "launch": "network",
  "capture": "network",
  "rewards": "shopping-bag",
  "ticket": "fq-event",
  "channel": "fq-circle",
  "email": "network",
  "automation": "network",
  "wallet": "shopping-bag",
  "trust": "fq-circle",
  "ai": "network",
  "space": "fq-space",
  "user": "network",
  "plan": "handshake",
  "shell": "network",
  "infra": "network",
  "pages": "network",
  "ops": "network",
  "build": "network",
  "seed": "network",
  "staff": "users",
  "cards": "fq-membership",
  "personalqr": "scan",
  "practices": "fq-practice",
  "wall": "fq-circle",
  "today": "calendar",
  "money": "credit-card",
  "invitations": "handshake",
  "spacecards": "fq-membership",
  "reviews": "star"
}
const references: Record<string, string[]> = {
  "events": ["events", "planning"],
  "circles": ["circles", "friendscircle"],
  "market": ["localmarket", "market"],
  "messages": ["messages", "after"],
  "qr": ["links", "qrReach"],
  "maps": ["team", "projectOwner"],
  "spot": ["site1"],
  "time": ["team", "planning"],
  "learn": ["learn"],
  "chart": ["profile", "profile1"],
  "sales": ["crm", "crm1"],
  "shop": ["shop"],
  "book": ["booking"],
  "members": ["subscriptions", "money"],
  "web": ["site"],
  "program": ["program", "house"],
  "loyal": ["hunts"],
  "audio": ["media"],
  "media": ["media"],
  "insight": ["insights", "qrReach"],
  "give": ["donate", "pay"],
  "drive": ["email"],
  "hunt": ["hunts", "partners"],
  "door": ["door", "guestlist"],
  "partner": ["partners"],
  "network": ["partners"],
  "pass": ["rewards"],
  "listen": ["digital"],
  "housing": ["housemates"],
  "match": ["friends"],
  "guide": ["vera"],
  "device": ["scan", "hunts"],
  "academy": ["trainingLab", "learn"],
  "matrix": ["profile"],
  "team": ["team", "assignTask"],
  "chat": ["messages"],
  "mindless": ["mindless"],
  "journal": ["quest"],
  "contacts": ["friends"],
  "quest": ["quest"],
  "studio": ["practice"],
  "near": ["discover"],
  "launch": ["site", "site0"],
  "capture": ["links", "captureGuest"],
  "rewards": ["rewards", "hunts"],
  "ticket": ["ticket"],
  "channel": ["channels"],
  "email": ["email"],
  "automation": ["growth"],
  "wallet": ["pay"],
  "trust": ["trust"],
  "ai": ["vera"],
  "space": ["spaces"],
  "user": ["profile"],
  "plan": ["access"],
  "shell": ["system"],
  "infra": ["foundation"],
  "pages": ["site"],
  "ops": ["operators"],
  "build": ["foundation"],
  "seed": ["importPeople"]
}
const flows = [
  ["Bring guests back", "events", "near events ticket door capture messages circles", "A guest discovers an event, checks in and chooses whether to hear from the host again. The host can invite them into a Circle."],
  ["Turn a scan into a booking", "extras", "spot qr capture book time automation messages", "A visitor scans a code and books a session. Calendar shows the appointment. Relay keeps the conversation with the booking."],
  ["Start a daily practice", "programs", "academy program learn practices quest journal rewards", "A member starts a Journey. Practices count toward the Quest, including eligible Journeys created by other people."],
  ["Publish a recording", "programs", "audio media shop market wallet listen", "A creator publishes audio and offers it in the Market. The listener can return to a saved recording."],
  ["Get to know a Circle", "circles", "user circles channel chat trust match", "Members can start a Circle, talk in a group and opt into introductions."],
  ["Follow up with a lead", "extras", "guide ai messages contacts time", "Concierge hands a question to Relay. Move from the Inbox to Sales Flow and schedule the next conversation."],
  ["Run a neighborhood hunt", "events", "partner hunt qr device pass loyal rewards insight", "Partners share a trail of QR or NFC stops and recognize repeat visits."],
  ["Open a Space", "spaces", "launch space web spot drive email insight", "Set up the Space, publish its website and invite people to take part."],
  ["Share a chart with permission", "personal", "user matrix chart", "Personal charts stay private. An authorized Space manager needs permission to prepare a client report."],
  ["Plan a program", "spaces", "maps staff time program learn", "Turn a map into a project. Team manages roles, Calendar organizes the work and Journeys carries the lessons."],
  ["Connect several Spaces", "partners", "space plan members partner network", "Independent partners can share listings. Managed locations have their own controls."],
  ["Find a home", "market", "housing market chat trust", "Housing is on hold. This shows the intended route from a listing to a private conversation."],
  ["Support a cause", "market", "give wallet money insight", "A donor contributes. The Space checks payment status and reviews results."],
  ["Keep a private journal", "personal", "mindless journal user infra", "A member records a reflection and chooses what to keep private."],
  ["Prepare a launch", "shared", "seed ops build shell pages", "Review imported content and the shared layout before opening the public pages."],
  ["Use a membership card", "personal", "cards personalqr door spacecards members", "A member shows a virtual QR or physical NFC card. Each Space manages its own check-in rules and member benefits."]
]
const toolKeys: Record<string, string> = {
  messages:'chat','personal-qr':'personalqr','energy-matrix':'matrix','space-home':'space',
  'plan-billing':'plan',automations:'automation','today-projects':'today','community-wall':'wall',
  'space-cards':'spacecards','listing-invitations':'invitations',
}
const tools = new Map(allBuiltIns.map(tool=>{
  const slug=toolSlug(tool).replace('built-in/','')
  return [tool.id ?? toolKeys[slug] ?? slug,tool] as const
}))
const prices = [businessPrice,79,businessTop,collectivePrice]
const forecast = prices.map(price=>quote({...startPlan(), price}))

export function createMapIndex(links:{library:string; pricing:string; overview:boolean}) {
  const nodes: Record<string, {
    id:string; name:string; desc:string; parent:string; children:string[]; links:string[]
    href:string; destination:string; icon:string; color:string; vision:boolean; source:string
  }> = {}
  const meta: Record<string, {kind:string; path:string; begin?:string; extra?:string; features?:string[];
    membership?:number; score?:number|null; days?:string|null; evidence?:string; next?:string; workspace?:string}> = {}
  const totals = appIds.length+' apps · '+allBuiltIns.length+' built in'
  nodes.suite = {id:'suite',name:'Frequency',parent:'foundation',desc:'Explore how people, Spaces and the tools they use work together. Choose a group or follow a workflow.',
    icon:'layers-3',color:'spaces',href:'/build/apps',destination:'App library',children:[],links:[],source:'',vision:false}
  for (const [key,group] of Object.entries(groups)) {
    const hub='hub'+key
    nodes.suite.children.push(hub)
    nodes[hub]={...nodes.suite,id:hub,name:group.name,parent:'suite',icon:group.icon,color:group.color,
      desc:group.desc,children:group.ids.map(k=>'app'+k),links:[]}
    for(const k of group.ids){
      const id='app'+k
      const app=appIds.find(item=>item===k)
      const tool=tools.get(k)
      const section=infrastructure[k]
      if(!app&&!tool&&!section) throw new Error('Missing library entry for '+k)
      const note=app ? appNotes[app] : undefined
      const name=app ? PRODUCTS[app][0] : tool?.label ?? section[0]
      const slug=app ? appSlug(app) : tool ? toolSlug(tool) : ''
      const desc=app ? PRODUCTS[app][2] : tool?.about ?? section[1]
      const related: ProductId[] = app ? (note?.related ?? []) : tool?.hosts ?? []
      nodes[id]={...nodes[hub],id,parent:hub,children:[],name,desc,icon:icons[k]||'layers-3',
        vision:note?.phase==='Launch hold'||k==='housing'||k==='device'||k==='guide',
        href:section?.[2]??'/build/apps',destination:section?.[3]??name,
        links:[...related.map(ref=>'app'+(ref==='sales'?'messages':ref)),...(references[k]??[])]}
      meta[id]={
        kind:app ? 'App · '+audience(app) : tool ? 'Built in · '+tool.home : 'Supporting function',
        path:slug ? '#'+slug : '',begin:note?.starting,extra:note?.more,features:note?.features?.split(' · '),
        membership:app ? buckets.findIndex(b=>b.apps.includes(app)) : undefined,
        score:note?.score,days:note?.days,evidence:note?.evidence,next:note?.next,
        workspace:app==='messages' ? '#frequency-relay/sales-flow' : undefined,
      }
    }
  }
  for(const id of [...appIds,...tools.keys()]) if(!nodes['app'+id]) throw new Error('Unmapped tool '+id)
  for(const node of Object.values(nodes)) {
    for(const link of node.links) if(nodes[link] && !nodes[link].links.includes(node.id)) nodes[link].links.push(node.id)
  }
  return {nodes, meta, links, totals, flow:flows, prices, collective:collectivePrice, expansions, direct,
    copy:{annual:previewAnnual, network:previewNetwork, partners:'Partner with up to '+partnerSpaces+' other Spaces, share a calendar and cross-list.',
      solo:notOnSale+'. Business includes at least as much of each.',
      codes:standaloneLimits.codes+' active codes', stations:standaloneLimits.stations+' check-in stations', rooms:standaloneLimits.rooms+' bookable rooms or staff'},
    groups:buckets.map(b=>({name:b.title,apps:b.apps,limits:b.meters.map(([key,label])=>[label,...forecast.map(q=>amountText(q.capacity[key]))])}))}
}
