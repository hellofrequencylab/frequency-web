;(() => {
  Object.assign(ICONS, {
    'fq-contacts':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.5" r="3.2"></circle><path d="M3.5 19.5c0-3.1 2.5-5.4 5.5-5.4s5.5 2.3 5.5 5.4"></path><circle cx="17" cy="9.3" r="2.3"></circle><path d="M16.2 14.3c2.6.2 4.4 2 4.4 4.9"></path></g>',
    'fq-membership':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="3.5"></rect><circle cx="8.5" cy="12" r="2.5"></circle><path d="M13.5 10.5h4M13.5 13.5h2.5"></path></g>',
    'fq-circle':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.5"></circle><circle fill="currentColor" stroke="none" cx="12" cy="4.5" r="1.9"></circle><circle fill="currentColor" stroke="none" cx="18.5" cy="15.8" r="1.9"></circle><circle fill="currentColor" stroke="none" cx="5.5" cy="15.8" r="1.9"></circle></g>',
    'fq-event':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="3.5"></rect><path d="M3.5 10h17M8 3v4M16 3v4"></path><circle fill="currentColor" stroke="none" cx="12" cy="15" r="1.7"></circle></g>',
    'fq-space':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"></path><path d="M9.5 20.5V16a2.5 2.5 0 0 1 5 0v4.5"></path></g>',
    'fq-wallet':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v2.5"></path><rect x="4" y="7.5" width="16" height="11.5" rx="2.5"></rect><circle cx="16" cy="13.25" r="1.2" fill="currentColor" stroke="none"></circle></g>',
    'fq-chart':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"></path><path d="M7 16v-4M12 16V7M17 16v-6"></path></g>',
    'fq-practice':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19c-4 0-7.5-2-8.5-5 2.5-.5 5 0 7 1.5"></path><path d="M12 19c4 0 7.5-2 8.5-5-2.5-.5-5 0-7 1.5"></path><path d="M12 19c-2-2.5-3-5-3-7.5S10.5 6.5 12 5c1.5 1.5 3 4 3 6.5s-1 5-3 7.5z"></path></g>',
    'fq-crew':
      '<g stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L12 15.9l-5 2.8 1.2-5.6L4 9.3l5.6-.6z"></path></g>',
  })

  const $ = (id) => document.getElementById(id),
    main = $('main'),
    panel = $('panel'),
    shade = $('shade')
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x])
  const ico = (n, size = 19) =>
    `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${ICONS[n]}</svg>`
  const btn = (act, icon, label, cl = 'round', inner = '') =>
    `<button data-do="${act}" class="${cl}" title="${esc(label)}" aria-label="${esc(label)}">${icon ? ico(icon) : ''}${inner}</button>`

  const base = {
    theme: 'dark',
    grid: false,
    labels: 100,
    weight: 100,
    glow: true,
    colors: {},
    pos: { map: {}, flows: {}, index: {}, narrow: {} },
  }
  const catalog = typeof APP_INDEX !== 'undefined' ? APP_INDEX : null
  // A Space's own map (Mindmap Studio). It arrives as data, has one to five areas, and is edited in the Studio.
  // own-document.ts drops everything between the "own" marks below, so none of Frequency's content travels with it.
  const own = typeof OWN_MAP !== 'undefined' ? OWN_MAP : null
  const seed = JSON.parse($('seed').textContent),
    disk = (catalog ? 'frequency-integrated-3.' : 'frequency-five.') + (seed.version || '1.1')
  let data = structuredClone(DATA),
    prefs = structuredClone(base),
    state
  try {
    if (!own) state = JSON.parse(localStorage.getItem(disk))
  } catch {}
  state = state || seed
  if (state.data) {
    data = state.data
    // Preserve edited labels, placements, deleted branches and custom nodes.
    // Add new catalog children only where the original parent still exists.
    for (const node of Object.values(DATA.nodes)) {
      const existing = data.nodes[node.id]
      if (existing) {
        existing.href = node.href
        existing.destination = node.destination
      } else if (!state.catalogRevision && !seed.version && node.parent && data.nodes[node.parent] && node.addedIn === 2) {
        data.nodes[node.id] = { ...structuredClone(node), children: [] }
        data.nodes[node.parent].children.push(node.id)
      }
    }
  }
  if (catalog && data.nodes.foundation) {
    const managed = catalog.nodes
    const previous = data.nodes.suite && !state.suiteRevision
    const oldNames = {'Calendar & Projects': 'Calendar', 'Sites':'Websites', 'Shop':'Marketplace', 'Door Team':'Check-in & Loyalty', 'Onesky':'OneSky', 'Apps':'Overview'}
    for (const row of Object.values(managed)) {
      const prior = data.nodes[row.id]
      if (prior && state.suiteRevision) continue
      const next = structuredClone(row)
      if (prior && previous) {
        // Retain manual child ordering, positions and personal additions from earlier previews.
        const custom = prior.children.filter(k=>!managed[k] && !['appsales','appteam'].includes(k))
        const order = prior.children.filter(k=>next.children.includes(k) || custom.includes(k))
        next.children = [...new Set([...order,...next.children])]
        if (oldNames[prior.name]===row.name || !row.id.startsWith('app')) next.name=row.name
        else if (prior.name!==row.name && !['appchat','appmatch','appspace','appplan','appautomation'].includes(row.id)) next.name=prior.name
      }
      next.links=next.links.filter(key=>managed[key] || data.nodes[key])
      data.nodes[row.id]=next
    }
    if(previous){
      for(const [oldKey,newKey] of [['appsales','appmessages'],['appteam','appstaff']]) {
        const old = data.nodes[oldKey]
        if(!old) continue
        for(const child of old.children) if(data.nodes[child]&&!managed[child]){
          data.nodes[child].parent=newKey
          data.nodes[newKey].children.push(child)
        }
        for(const n of Object.values(data.nodes)) n.links=[...new Set(n.links.map(k=>k===oldKey?newKey:k))].filter(k=>k!==n.id)
        delete data.nodes[oldKey]
      }
    }
    const base = data.nodes.foundation.children
    if (!base.includes('suite') && data.nodes.suite) base.push('suite')
  }
  if (state.prefs) prefs = { ...base, ...state.prefs }
  if (own?.prefs) prefs = { ...prefs, ...own.prefs }
  // Previous exports set automatic colors per tab. Keep explicit light choices.
  if (prefs.theme !== 'light') prefs.theme = 'dark'
  const exitToLibrary = document.querySelector?.('.library-back')
  if (exitToLibrary) {
    exitToLibrary.hidden = !catalog && window.top === window.self
    if (catalog) {
      exitToLibrary.href = catalog.links.library
      exitToLibrary.title = 'Back to App library'
      exitToLibrary.setAttribute('aria-label', 'Back to App library')
      exitToLibrary.querySelector('span').textContent='App library'
      document.body.classList.add('has-catalog')
    }
  }
  if (state.data && !state.layoutRevision && !seed.version) {
    const prior = /*own:{}*/{
      circles: {
        desc: 'Circles are where people keep meeting. Friends, creators and businesses can start one.',
        story: 'Friends start a local Circle.',
      },
      circlesR: { name: 'Host a group' },
      events: {
        desc: 'Local creators put gatherings on the map. Guests can come back through a Circle or stay in touch with the host.',
        story: 'The Circle hosts a gathering.',
      },
      eventsL: { name: 'Find & attend' },
      programs: {
        desc: 'Practice on your own or with a Circle. Follow a Frequency Program, adapt one, or build something new.',
        story: 'A guest tries the host’s Journey.',
      },
      programsL: { name: 'Adopt & practice' },
      market: {
        desc: 'A shared marketplace for local goods, services and digital offerings. Free posts connect neighbors. Taking payments in a shop needs Business.',
        story: 'They buy the next course.',
      },
      marketL: { name: 'Find, buy or list' },
      marketR: { name: 'List & sell' },
      spaces: {
        desc: 'The public home and working tools for a creator or business. A Space brings its events, programs, listings and groups back to the community.',
        story: 'The Space invites them back.',
      },
      spacesL: { name: 'Visit & join' },
    }/*:own*/
    for (const [id, row] of Object.entries(prior))
      for (const [field, v] of Object.entries(row)) if (data.nodes[id]?.[field] === v) data.nodes[id][field] = DATA.nodes[id][field]
  }
  prefs.pos.narrow ??= {}
  /** Each side's steps, in the order they were given, behind an area's plus button. */
  function ownRoutes() {
    return Object.fromEntries(DATA.rootIds.map((id) => [id, ['L', 'R']
      .filter((side) => DATA.nodes[id + side].children.length)
      .map((side) => [DATA.nodes[id + side].name, DATA.nodes[id + side].children])]))
  }
  let view = own?.view || seed.view || 'map',
    scope = seed.scope || '',
    open = new Set(seed.open || []),
    previous,
    toastTimer,
    touched = false,
    night = false,
    zoom = 1,
    dx = 0,
    dy = 0,
    vw,
    vh,
    compact = false,
    focusMode = false,
    bounds,
    art,
    scale = 1,
    shape = {},
    edges = [],
    historyBack = [],
    historyNext = [],
    walk = -1,
    lastTap = '',
    tapTime = 0
  const routes = own ? ownRoutes() : /*own:{}*/{
    events: [
      ['From RSVP to a Circle', ['geo', 'rsvp', 'scan', 'optin', 'crm1', 'come', 'circle0']],
      ['From the calendar to the door', ['sched', 'planning3', 'discover', 'rsvp2', 'guestlist', 'door0']],
      ['A local scavenger hunt', ['partners0', 'hunts0', 'hunts2', 'hunts3', 'rewards']],
    ],
    market: [
      ['A shop sale', ['access1', 'shop', 'inventory', 'localmarket', 'buy', 'orders']],
      ['A free listing', ['freepost', 'classi', 'dm', 'neighbor']],
      ['Digital offerings', ['author', 'marketcourse', 'digital', 'digitalcourse']],
    ],
    circles: [
      ['Friends meet again', ['start', 'friendscircle', 'place', 'recurring', 'updates']],
      ['A private community', ['biz', 'private', 'joinspace', 'offers', 'with']],
      ['A shared practice', ['house', 'starter', 'circle0', 'group', 'gather']],
    ],
    programs: [
      ['The Quest', ['quest', 'journeys', 'practice', 'practice3', 'challenge', 'rewards']],
      ['Make it local', ['house', 'blue', 'local', 'hosts0', 'recurring']],
      ['A creator Journey', ['author', 'rankreview', 'eligible', 'quest', 'ranks']],
      ['Selling a Journey', ['author', 'paid', 'selljourney', 'pay1', 'course']],
      ['Free practice', ['createpractice', 'author', 'sharefree', 'free', 'practice3']],
    ],
    spaces: [
      ['Running a Space', ['crm', 'team', 'sched', 'site2', 'catalog', 'products', 'insights']],
      ['An invitation back', ['sched', 'site1', 'visible', 'rsvp', 'optin', 'crm0', 'email']],
      ['A service booking', ['site0', 'booking0', 'booking1', 'appointment', 'booking3', 'crm1']],
    ],
  }/*:own*/
  for (let id in DATA.nodes) if (DATA.nodes[id].verb && data.nodes[id]) data.nodes[id].verb ??= DATA.nodes[id].verb
  const actionLabel = (id) => get(id).verb || label(id)
  for (let id in DATA.nodes) if (DATA.nodes[id].caption && data.nodes[id]) data.nodes[id].caption ??= DATA.nodes[id].caption
  let level = seed.level ?? 1,
    more = new Set(seed.more || []),
    routeIndex = seed.routeIndex || {},
    multi = false
  const routeFor = (id) => {
    let a = routes[id][(routeIndex[id] || 0) % routes[id].length]
    return [a[0], a[1].filter((k) => !!get(k))]
  }
  const exchangeOrder = own ? DATA.rootIds : ['events', 'market', 'circles', 'programs', 'spaces']
  const lastArea = exchangeOrder.length - 1,
    middle = lastArea / 2
  const sideIcon = (sign) => own?.icons[sign < 0 ? 0 : 1] || (sign < 0 ? 'users' : 'pen-tool')
  const get = (id) => data.nodes[id],
    roots = () => data.rootIds,
    all = () => Object.values(data.nodes)
  const ancestors = (id) => {
    let r = []
    while (id) {
      r.unshift(id)
      id = get(id)?.parent
    }
    return r
  }
  const label = (id) => get(id)?.name || '',
    title = (id) => esc(label(id)),
    root = (id) => ancestors(id)[0],
    count = (id) => get(id).children.reduce((s, k) => s + count(k) + 1, 0)
  let artColors = {},
    areaColors = {}
  const hue = (id) =>
    (get(id)?.color && (prefs.colors[get(id).color] || areaColors[get(id).color])) ||
    prefs.colors[root(id)] ||
    areaColors[root(id)] ||
    get(root(id))?.col ||
    (root(id) === 'right' ? areaColors.spaces : areaColors.circles)
  const has = (id) => get(id)?.children.length > 0
  const isMobile = () => main.clientWidth < 720 && main.clientHeight > main.clientWidth * 0.86
  let trail = seed.trail || '',
    steps = [],
    outline = false,
    camCache = {},
    mapMode = seed.mapMode || 'auto'
  const narrowTree = () => view === 'index' && !orbit && (mapMode === 'list' || (mapMode === 'auto' && main.clientWidth < 835))
  const posKey = () => {
    const key = lit ? networkPos() : narrowTree() ? 'narrow' : view
    prefs.pos[key] ??= {}
    return key
  }
  const primary = (id) => roots().includes(id) || ['left', 'right'].includes(id)
  const snapshot = () => JSON.stringify({ prefs, data, layoutRevision: 2, catalogRevision: 2, suiteRevision: 1 }),
    save = () => {
      if (own) return
      try {
        localStorage.setItem(disk, snapshot())
      } catch {
        if (!touched) msg('Export an editable copy to keep your changes.')
        touched = true
      }
    }
  function mark(before = snapshot()) {
    historyBack.push(before)
    if (historyBack.length > 40) historyBack.shift()
    historyNext = []
  }
  function undo(next = false) {
    let from = next ? historyNext : historyBack,
      to = next ? historyBack : historyNext
    if (!from.length) return
    // Import opens a new Orbit. Restore the matching camera on undo/redo
    // so the user sees the removed or restored group immediately.
    const prior = from.pop()
    to.push(prior.camera ? { camera: storeView(), content: snapshot() } : snapshot())
    const state = JSON.parse(prior.content ?? prior)
    prefs = state.prefs
    data = state.data
    save()
    if (prior.camera) restore(prior.camera)
    else render(true)
    msg(next ? 'Redone' : 'Undone')
  }
  const mix = (a, b, t) =>
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  function msg(s) {
    $('status').hidden = false
    $('status').textContent = s
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => ($('status').hidden = true), 2600)
  }
  function theme() {
    night = prefs.theme !== 'light'
    document.body.dataset.theme = night ? 'stage' : 'commons'
    // Resolve the same palette for SVG exports as for HTML. Keep the defaults
    // for renderers without CSS custom property support.
    const css = window.getComputedStyle?.(document.body)
    const token = (name, fallback) => {
      const v = css?.getPropertyValue('--' + name).trim()
      return /^#[a-f0-9]{6}$/i.test(v || '') ? v : fallback
    }
    artColors = {
      ink: token('text-strong', night ? '#F6F0FF' : '#34312E'),
      bg: token('bg-canvas', night ? '#0A0612' : '#FAF4EA'),
      surface: token('surface-card', night ? '#140B22' : '#FFFEFC'),
      sub: token('text-body', night ? '#D9CFEA' : '#4D4945'),
    }
    areaColors = night
      ? { circles: '#89F1C0', events: '#FF9BD8', programs: '#B8A2FF', market: token('x-sun-neon', '#FFC46B'), spaces: '#8FE9FF' }
      : {
          circles: token('seaglass-deep', '#2F7F74'),
          events: token('x-magenta-deep', '#B0287F'),
          programs: token('x-violet-deep', '#5B3FD0'),
          market: token('x-sun-deep', '#9A6200'),
          spaces: token('x-aqua-deep', '#17788A'),
        }
    if (own) {
      const { events, market, circles, programs, spaces } = areaColors
      const set = own.colors ? (night ? own.colors.dark : own.colors.light) : [events, market, circles, programs, spaces]
      DATA.rootIds.forEach((id, i) => (areaColors[id] = set[i]))
    }
    document.body.classList.toggle('night', night)
    document.body.classList.toggle('flat', !prefs.glow)
    document.body.dataset.view = view
    document.documentElement.style.setProperty('--label', prefs.labels / 100)
    document.documentElement.style.setProperty('--weight', prefs.weight / 100)
  }
  const {meta: itemMeta, groups: usageGroups, flow: journeysMap} = catalog || {meta:{},groups:[],flow:[]}
  const inApps = () => !!catalog && !!orbit && !lit && ancestors(orbit).includes('suite')
  const originalArea = (id) => exchangeOrder.find(a=>id==='hub'+a)
  const linkToGroup = id=>get(id)?'<button class="system-pill" data-do="orbit:'+id+'">'+ico(get(id).icon||'orbit',16)+title(id)+'</button>':''
  const namedItem = id=>get(id)?'<button class="system-pill" data-do="find:'+id+'">'+title(id)+'</button>':''
  const amountText = n=>'$'+n.toLocaleString('en-US')
  /*own:const catalogMore=()=>'',nothing=()=>{},showRoutes=nothing,showJourney=nothing,capacityPanel=nothing,refreshCapacity=nothing;*/function catalogMore(id) {
    if (!catalog || !ancestors(id).includes('suite')) return ''
    const a=itemMeta[id], area=originalArea(id)
    const related=journeysMap.map(([name,,sequence],i)=>[i,name,sequence.split(' ').map(k=>'app'+k).filter(get)]).filter(([,,ids])=>ids.includes(id))
    const limit=usageGroups[a?.membership]
    const links = [
      area && nav('light:'+area,'network','Connections'),
      limit ? nav('capacity:'+a.membership,'fq-chart','Included usage') : nav('capacity','fq-chart','Plans'),
      nav('routes','route','Workflows'),
    ].filter(Boolean).join('')
    const detail = a?.begin ? '<details class="sy-details"><summary>Access and features</summary><p>'+esc(a.begin)+'</p><p>'+esc(a.extra || '')+'</p><p>'+esc((a.features||[]).join(' · '))+'</p></details>' : ''
    const work = a?.workspace ? '<div class="sy-work"><a target="_top" href="'+catalog.links.library+a.path+'">Inbox</a><a target="_top" href="'+catalog.links.library+a.workspace+'">Sales Flow</a></div>' : ''
    const development = a?.next ? '<details class="sy-details"><summary>Development review</summary>'+(a.score!=null?'<p>'+Number(a.score)+'% estimated · '+esc(a.days || '')+' days remaining</p>':'')+'<p>'+esc(a.evidence||'')+'</p><p>'+esc(a.next)+'</p></details>' : ''
    return (a?'<div class="kicker">'+esc(a.kind)+'</div>':'')+work+
      '<div class="sy-actions">'+links+'</div>'+detail+development+
      (related.length?'<h3>Connected workflows</h3>'+related.map(([i,name,ids])=>entry('journey:'+i,name,ids.map(label).join(' → '),'route')).join(''):'')
  }
  function showRoutes(){
    show('reader','Workflows','<p class="lead">Follow an idea across the platform. These examples show the intended handoffs, including proposed features.</p>'+
       journeysMap.map(([name,key,path],i)=>{
         const steps=path.split(' ').map(x=>'app'+x).filter(get)
         return entry('journey:'+i,name,steps.map(label).join(' → '),null,hue('hub'+key))
       }).join('')+linkToGroup('suite'))
  }
  function showJourney(i) {
    const [name,key,path,summary]=journeysMap[i]
    const steps=path.split(' ').map(x=>'app'+x).filter(get)
    show('reader',name,nav('routes','chevron-left','All workflows')+'<p class="lead">'+esc(summary)+'</p>'+
      '<div class="kicker">Proposed workflow · '+steps.length+' steps</div><div class="system-route">'+steps.map((id,index)=>'<button data-do="find:'+id+'" style="--routeC:'+hue(id)+'"><span>'+(index+1)+'</span><div><strong>'+title(id)+'</strong><small>'+esc(get(id).desc)+'</small></div>'+ico('chevron-right',16)+'</button>').join('')+'</div>'+
      '<div class="sy-actions">'+linkToGroup('hub'+key)+nav('capacity','fq-chart','Plans & capacity')+'</div>')
  }
  let amountIndex=2, yearly=false, openUsage=-1
  function planContent(){
    const rates=catalog.prices,rate=rates[amountIndex]
    return '<div class="system-budget"><div class="kicker">Proposed Space plan</div><div class="system-period">'+
       '<button data-do="cadence:mo" aria-pressed="'+!yearly+'">Monthly</button><button data-do="cadence:yr" aria-pressed="'+yearly+'">Yearly</button></div>'+
       '<strong>'+amountText(rate*(yearly?10:1))+' <small>/ '+(yearly?'year':'month')+'</small></strong><p>'+(yearly?'One year upfront · '+(rate*10/12).toLocaleString('en-US',{style:'currency',currency:'USD'})+'/mo equivalent · Save '+amountText(rate*2):catalog.copy.annual)+'</p>'+
       '<div class="sy-prices">'+rates.map((v,i)=>'<button data-do="rate:'+i+'" aria-pressed="'+(amountIndex===i)+'">'+amountText(v*(yearly?10:1))+'</button>').join('')+'</div>'+
       '<p><b>'+(rate===catalog.collective?'Collective':'Business')+'</b> · '+(rate===catalog.collective?esc(catalog.copy.partners):'Every tool in one Space: site, contacts, bookings, events and shop.')+'</p></div>'+
       '<a class="source" href="'+catalog.links.pricing+'" target="_top">Open plan builder '+ico('arrow-up-right',16)+'</a><h3>Included usage · Balanced</h3><p class="sy-note">These are sample budgets. Open the plan builder to adjust your budget and usage. Monthly limits reset each month under both payment options.</p>'+
       usageGroups.map(({name,apps,limits},i)=>'<details class="sy-meter" data-meter="'+i+'" '+(openUsage===i?'open':'')+'><summary>'+esc(name)+'</summary>'+limits.map(a=>'<div><span>'+esc(a[0])+'</span><b>'+esc(a[amountIndex+1])+'</b></div>').join('')+'<div class="sy-actions">'+apps.map(k=>namedItem('app'+k)).join('')+'</div></details>').join('')+
       '<h3>Business add-ons</h3>'+Object.entries(catalog.expansions).map(([k,n])=>['app'+k,n]).map(([id,n])=>entry('find:'+id,label(id),amountText(n*(yearly?10:1))+(yearly?' upfront for 12 months':' per month'),get(id)?.icon||'orbit')).join('')+
       '<h3>Standalone apps</h3><p>'+esc(catalog.copy.solo)+'</p>'+
       [['appqr',catalog.direct.qr,catalog.copy.codes],['appevents',catalog.direct.events,catalog.copy.stations],['appbook',catalog.direct.book,catalog.copy.rooms]].map(([id,n,what])=>entry('find:'+id,label(id),amountText(n*(yearly?10:1))+(yearly?'/yr':'/mo')+' · '+what,get(id)?.icon||'orbit')).join('')+
       '<h3>Outside the slider</h3><p>'+esc(catalog.copy.network)+' Taxes, hardware, processing fees and custom services are excluded. This map cannot change a subscription.</p>'+linkToGroup('hubpartners')
  }
  function capacityPanel(id) {
    openUsage=id==null?-1:+id
    show('reader','Plans & capacity','<div id="syBudget">'+planContent()+'</div>')
    if(openUsage>=0)panel.querySelector('.sy-meter[open]')?.scrollIntoView?.({block:'nearest'})
  }
  function refreshCapacity(cmd,choice){
    const active=Array.from(panel.querySelectorAll('.sy-meter[open]')).map(x=>x.dataset.meter)
    if(cmd==='cadence'){yearly=choice==='yr'; }
    else amountIndex=Number(choice)
    openUsage=-1
    $('syBudget').innerHTML=planContent()
    for(let k of active){const meter=panel.querySelector('[data-meter="'+k+'"]');if(meter)meter.open=true}
    panel.querySelector('[data-do="'+cmd+':'+choice+'"]')?.focus?.({preventScroll:true})
  }/*:own*/

  function headerUI() {
    $('modes').innerHTML = [
      ...(catalog && get('suite') ? [['apps', 'layers-3', 'Overview']] : []),
      ['map', 'waypoints', 'Exchange'],
      ['flows', 'orbit', 'Cycle'],
      ['around', 'focus', 'Orbit'],
      ['index', 'git-fork', 'Tree'],
    ]
      .map(
        ([id, ic, txt]) =>
          `<button data-do="${id === 'apps' ? 'orbit:suite' : id === 'around' ? 'orbit:' + (inApps()?'circles':orbitTarget()) : 'view:' + id}" aria-pressed="${(inApps() ? 'apps' : orbit ? 'around' : view) === id}">${ico(ic, 17)}${txt}</button>`,
      )
      .join('')
    const mode = night ? 'Light' : 'Dark'
    $('tools').innerHTML =
      btn('search', 'search', 'Search functions (/)', 'finder', '<span>Search</span><kbd>/</kbd>') +
      btn(
        'switchTheme',
        night ? 'sun' : 'moon',
        'Switch to ' + mode.toLowerCase() + ' view',
        'theme-switch',
        '<span>' + mode + '</span>',
      ) +
      btn('style', 'sliders-horizontal', 'Adjust design') +
      btn('export', 'download', 'Export', 'round darkbutton')
  }
  const measure = document.createElement('canvas').getContext('2d')
  function fitText(raw, w, size, font = 'Hanken', weight = 600) {
    measure.font = weight + ' ' + size + 'px ' + font
    return Math.min(size, Math.floor(((size * w) / Math.max(1, measure.measureText(raw).width)) * 10) / 10)
  }
  const num = (n) => Math.round(n * 10) / 10

  const pairs = /*own:[]*/[
    [
      'circles',
      'events',
      'A Circle brings its members together at a local event.',
      'Guests join the Circle to stay in touch.',
      'recurring',
      'return',
      'circle0',
    ],
    [
      'circles',
      'market',
      'Members find supplies for their next meetup.',
      'Local sellers help the group get what it needs.',
      'gather',
      'goods',
      'dm',
    ],
    [
      'circles',
      'programs',
      'Members follow the same Journey and practice together.',
      'A house Program can start a new Circle.',
      'with',
      'house',
      'starter',
    ],
    [
      'circles',
      'spaces',
      'A Circle keeps a Space’s members connected.',
      'A Space can host a private Circle.',
      'biz',
      'subscriptions',
      'private',
    ],
    [
      'events',
      'market',
      'Guests look for supplies for the class.',
      'A shopper finds a workshop by the seller.',
      'classes',
      'localmarket',
      'visible',
    ],
    [
      'events',
      'programs',
      'Guests try the host’s Journey after class.',
      'A group turns a Practice into a live meetup.',
      'follow',
      'learn',
      'practice',
    ],
    [
      'events',
      'spaces',
      'Registrations become contacts in the Space.',
      'Hosts publish events and invite guests back.',
      'source',
      'crm',
      'optin',
      'come',
    ],
    [
      'market',
      'programs',
      'Shoppers could discover paid Journeys.',
      'Creators could list courses in the Market.',
      'digitalcourse',
      'marketcourse',
      'selljourney',
    ],
    [
      'market',
      'spaces',
      'Shop orders go to the seller’s Space.',
      'A Business Space lists goods and takes payments.',
      'orders',
      'products',
      'pay1',
    ],
    [
      'programs',
      'spaces',
      'A creator can sell a Journey through a Space.',
      'Spaces publish Programs for their members.',
      'selljourney',
      'catalog',
      'joinspace',
    ],
  ]/*:own*/
  const relation = (a, b) => pairs.find(([x, y]) => (x === a && y === b) || (x === b && y === a))
  function pairInfo(a, b) {
    const [x, y, fwd, rev, ...items] = relation(a, b),
      q = prefs.relations || {},
      ab = q[x + '-' + y] || fwd,
      ba = q[y + '-' + x] || rev
    return {
      a,
      b,
      out: a === x ? ab : ba,
      back: a === x ? ba : ab,
      items: items.filter(get),
      proposed: x === 'market' && y === 'programs',
    }
  }
  let lit = seed.lit || '',
    priorCamera = seed.priorCamera || null
  const networkPos = () => (lit ? 'links-' + lit + (main.clientWidth < 816 ? 'M' : 'D') : '')
  const linkViewName = () => (orbit ? 'Orbit' : { map: 'Exchange', flows: 'Cycle', index: 'Tree' }[view])
  function linkPanel(a, b, edit = false) {
    const { out, back, items, proposed } = pairInfo(a, b)
    const line = (src, target, phrase) =>
      `<div class="flowDetail"><div><i style="background:${hue(src)}"></i>${title(src)}${ico('chevron-right', 16)}<i style="background:${hue(target)}"></i>${title(target)}</div>${edit ? `<textarea required aria-label="From ${title(src)} to ${title(target)}" id="pair-${src}" maxlength="100">${esc(phrase)}</textarea>` : `<p>${esc(phrase)}</p>`}</div>`
    show(
      'pairModal',
      edit ? 'Edit connection' : 'How they connect',
      `${proposed ? '<div class="kicker">Proposed idea</div>' : ''}
 <form id="pairForm">${line(a, b, out)}${line(b, a, back)}
 ${edit ? '<button type="submit" class="primary">Save connection</button>' : ''}</form>
 ${
   edit
     ? ''
     : `<div class="inline">${nav('rewrite:' + a + '-' + b, 'pencil', 'Edit connection')}</div><h3>Explore the steps</h3>
 ${items.map((id) => entry('find:' + id, label(id), label(root(id)), null, hue(id))).join('')}
 <h3>Show all connections for</h3><div class="inline">${[a, b].map((id) => `<button data-do="light:${id}">${title(id)}</button>`).join('')}</div>`
 }`,
    )
    if (edit)
      $('pairForm').onsubmit = (e) => {
        e.preventDefault()
        const f = $('pair-' + a).value.trim(),
          r = $('pair-' + b).value.trim()
        if (!f || !r) return
        mark()
        prefs.relations ??= {}
        prefs.relations[a + '-' + b] = f
        prefs.relations[b + '-' + a] = r
        save()
        closePanel()
        render(true)
      }
  }
  function light(id) {
    if (own) return openOrbit(id)
    if (!id || (id !== 'all' && !roots().includes(id))) return
    closePanel()
    focusMode = false
    if (!lit) priorCamera = { zoom, dx, dy, width: main.clientWidth, height: main.clientHeight }
    lit = id
    render()
    pulse()
  }
  function unlight() {
    if (!lit) return
    lit = ''
    if (priorCamera && priorCamera.width === main.clientWidth && priorCamera.height === main.clientHeight) {
      ;({ zoom, dx, dy } = priorCamera)
      render(true)
    } else render()
    priorCamera = null
  }
  function pulse() {
    if (!lit || !art || !art.querySelectorAll || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    for (const el of art.querySelectorAll('.flare')) {
      el.animate?.(
        [
          { strokeDashoffset: 1, opacity: 0 },
          { opacity: 1, offset: 0.12 },
          { opacity: 0.9, offset: 0.7 },
          { strokeDashoffset: -0.18, opacity: 0 },
        ],
        { duration: 820, easing: 'cubic-bezier(.22,.55,.3,1)' },
      )
    }
    for (const el of art.querySelectorAll('.ray')) {
      el.animate?.([{ opacity: 0.24 }, { opacity: 1 }], { duration: 340 })
    }
  }
  // Orbit keeps its ordering separate from freeform tree offsets.
  let cycleSpin = null,
    orbit = seed.orbit || '',
    ringDrag = null,
    ringFrame = null,
    ringAnimating = null
  if (!seed.view && !seed.version && get('spacesR')) {
    const overview = catalog?.links.overview && get('suite')
    view = overview ? 'index' : 'flows'
    scope = overview ? 'spaces' : ''
    orbit = trail = overview ? 'suite' : ''
    open = new Set(orbit ? [orbit] : [])
  }
  const radial = () => view === 'index' && !lit && !!orbit && !!get(orbit)
  const TAU = 2 * Math.PI
  const angleGap = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
  const startAngle = (n) => (n === 2 ? Math.PI * 0.5 : n === 4 ? Math.PI * 0.25 : 0)
  const orbitIcons = {
    site: 'globe',
    crm: 'fq-contacts',
    team: 'clipboard-list',
    publish: 'calendar-days',
    growth: 'fq-chart',
    money: 'fq-wallet',
    partners: 'handshake',
    media: 'images',
    foundation: 'layers-3',
    house: 'fq-space',
    quest: 'compass',
    practice: 'fq-practice',
    friends: 'users',
    messages: 'messages-square',
    events: 'fq-event',
    market: 'shopping-bag',
    circles: 'fq-circle',
    spaces: 'fq-space',
    programs: 'fq-practice',
    spacesR: 'briefcase-business',
    spacesL: 'fq-space',
  }
  function beforeOrder(id) {
    const kids = get(id).children,
      n = kids.length
    const manual = prefs.pos.index || {},
      mobile = prefs.pos.narrow || {}
    const moved = kids.filter((k) => manual[k]?.some(Boolean) || mobile[k]?.some(Boolean))
    if (!moved.length) return [...kids]
    const slots = Array(n).fill(null)
    for (const k of moved) {
      const index = kids.indexOf(k),
        d = manual[k] || mobile[k],
        left = ancestors(k)[1]?.endsWith('L')
      const x = d[0] + (manual[k] ? (left ? -286 : 286) : 10)
      const y = d[1] + (manual[k] ? (index - (n - 1) / 2) * 72 : (index + 1) * 68)
      let angle = Math.atan2(x / 1.7, -y),
        best = 0,
        dist = Infinity
      for (let j = 0; j < n; j++)
        if (!slots[j]) {
          let dd = Math.abs(angleGap(angle, startAngle(n) + (j * TAU) / n))
          if (dd < dist) {
            best = j
            dist = dd
          }
        }
      slots[best] = k
    }
    const rest = kids.filter((k) => !moved.includes(k))
    return slots.map((k) => k || rest.shift())
  }
  function ringOrder(id) {
    const preferred = ringDrag?.parent === id ? ringDrag.draft : prefs.rings?.[id]
    const kids = get(id)?.children || []
    if (!preferred) return beforeOrder(id)
    return [...new Set([...preferred.filter((k) => kids.includes(k)), ...kids])]
  }
  function ringLayout(center, small) {
    const result = {},
      levels = [],
      weights = {},
      vis = {}
    const collect = (id, depth) => {
      const kids = (vis[id] = depth === 0 || open.has(id) ? ringOrder(id) : [])
      const units = kids.reduce((s, k) => s + collect(k, depth + 1), 0)
      weights[id] = units > 1 ? 1 + 0.55 * (units - 1) : 1
      return weights[id]
    }
    collect(center, 0)
    const area = roots().includes(center)
    const rh = small ? 54 : 97
    result[center] = { id: center, x: 0, y: 0, w: rh * 2, h: rh * 2, depth: 0, angle: 0, rad: rh, parent: null, ox: 0, oy: 0 }
    function plan(parent, depth, start, sweep) {
      const ids = vis[parent],
        total = ids.reduce((s, k) => s + weights[k], 0)
      let theta = start
      if (depth === 1 && ids.length) theta = startAngle(ids.length) - (sweep * weights[ids[0]]) / total / 2
      for (const id of ids) {
        const arc = area && depth === 1 ? Math.PI : (sweep * weights[id]) / total,
          mid = area && depth === 1 ? -Math.PI * 0.5 + ids.indexOf(id) * Math.PI - (small ? 0.03 : 0.21) : theta + arc / 2
        const w = small ? (depth === 1 ? 138 : 136) : depth === 1 ? 246 : 218,
          h = small ? 64 : depth === 1 ? 75 : 60
        const pt = { id, parent, depth, angle: mid, w, h, ox: 0, oy: 0, sweep: arc }
        result[id] = pt
        ;(levels[depth] ??= []).push(pt)
        const spread = Math.min(arc, depth === 1 ? Math.PI * (area ? 0.95 : 0.82) : Math.PI * 0.62)
        plan(id, depth + 1, (area && depth === 1 ? mid + (small ? 0.03 : 0.21) : mid) - spread / 2, spread)
        theta += arc
      }
    }
    plan(center, 1, 0, TAU)
    const placed = [result[center]]
    const bufferX = small ? 12 : 27,
      bufferY = small ? 13 : 23
    let lastRadius = 0
    const fx = small ? 43 : 131,
      fy = small ? 98 : 75
    for (let depth = 1; depth < levels.length; depth++) {
      const nodes = levels[depth]
      let r = depth === 1 ? (area ? (small ? 3.31 : 2.08) : small ? 3.28 : 3.48) : lastRadius + (small ? 2.4 : 2.24)
      nodes.forEach((p) => {
        const sine = Math.sin(p.angle)
        p.ux = fx * (small ? Math.sign(sine) * Math.pow(Math.abs(sine), 0.475) : sine)
        p.uy = -fy * Math.cos(p.angle)
      })
      for (let i = 0; i < nodes.length; i++)
        for (let j = 0; j < i; j++) {
          const a = nodes[i],
            b = nodes[j]
          const mx = ((a.w + b.w) / 2 + bufferX) / Math.max(1e-6, Math.abs(a.ux - b.ux))
          const my = ((a.h + b.h) / 2 + bufferY) / Math.max(1e-6, Math.abs(a.uy - b.uy))
          r = Math.max(r, Math.min(mx, my))
        }
      // Keep every new ring outside earlier labels, including after a re-order.
      for (let run = 0; run < placed.length + 2; run++) {
        let want = r
        for (const a of nodes)
          for (const b of placed) {
            const x = a.ux * r,
              y = a.uy * r
            const mx = (a.w + b.w) / 2 + bufferX,
              my = (a.h + b.h) / 2 + bufferY
            if (Math.abs(x - b.x) < mx - 0.01 && Math.abs(y - b.y) < my - 0.01) {
              const px = Math.abs(a.ux) < 1e-6 ? Infinity : (b.x + Math.sign(a.ux) * mx) / a.ux
              const py = Math.abs(a.uy) < 1e-6 ? Infinity : (b.y + Math.sign(a.uy) * my) / a.uy
              want = Math.max(want, Math.min(px, py) + 0.001)
            }
          }
        if (want <= r + 0.00001) break
        r = want
      }
      nodes.forEach((p) => {
        p.x = r * p.ux
        p.y = r * p.uy
        p.rx = r * fx
        p.ry = r * fy
        placed.push(p)
      })
      lastRadius = r
    }
    if (area && small && levels.length === 3 && levels[1].length === 2 && levels[1].every((p) => vis[p.id].length <= 9)) {
      levels[1].forEach((p, i) => {
        const s = i === 0 ? -1 : 1,
          items = vis[p.id]
        Object.assign(p, { x: -s * 3, y: s * 112, w: 123, h: 59, angle: i * Math.PI, rx: 142, ry: 112, mini: true })
        items.forEach((id, j) => {
          const t = items.length > 1 ? s * ((j / (items.length - 1)) * 2 - 1) : 0
          const v = result[id],
            x = s * (157 - t * t * 86),
            y = t * 299
          Object.assign(v, { x, y, w: 122, h: 59, angle: Math.atan2(x / 157, -y / 299), rx: 157, ry: 299, mini: true })
        })
      })
    }
    return result
  }
  function stopOrbitMotion() {
    if (ringFrame != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(ringFrame)
    ringFrame = null
    ringAnimating = null
  }
  function rotateIntoPlace(from, refit = false) {
    stopOrbitMotion()
    if (!radial()) return
    const u = scale,
      currentPos = at(orbit)
    draw()
    if (refit) frame()
    else focusOn(orbit, u, currentPos)
    if (typeof requestAnimationFrame !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    function paint(now) {
      if (!radial() || ringDrag) {
        stopOrbitMotion()
        return
      }
      const fraction = Math.max(0, Math.min(1, (now - start) / 265))
      ringAnimating = fraction < 1 ? { from, t: 1 - (1 - fraction) ** 3 } : null
      draw()
      if (fraction < 1) ringFrame = requestAnimationFrame(paint)
      else ringFrame = null
    }
    paint(start)
  }
  function startRingDrag(id) {
    stopOrbitMotion()
    if (id === orbit) return
    const node = shape[id],
      parent = node.parent,
      original = ringOrder(parent)
    ringDrag = { id, parent, original, draft: original.slice(), base: shape, rect: { ...bounds }, x: node.x, y: node.y, moved: false }
  }
  function moveInRing(x, y) {
    const s = ringDrag
    if (!s) return
    const current = s.base[s.id]
    s.moved = true
    s.x = current.x + x
    s.y = current.y + y
    let target = 0,
      distance = Infinity
    for (let i = 0; i < s.original.length; i++) {
      const pt = s.base[s.original[i]]
      const d = Math.hypot((pt.x - s.x) / pt.rx, (pt.y - s.y) / pt.ry)
      if (d < distance) {
        distance = d
        target = i
      }
    }
    const list = s.original.slice(),
      n = list.length,
      source = list.indexOf(s.id)
    let delta = target - source
    if (s.parent === orbit && Math.abs(delta) > n / 2) delta -= Math.sign(delta) * n
    const dir = Math.sign(delta)
    for (let j = 0; j < Math.abs(delta); j++) list[(source + dir * j + n) % n] = list[(source + dir * (j + 1) + n) % n]
    list[target] = s.id
    s.draft = list
    draw()
  }
  function endRingDrag(before, commit) {
    const drag = ringDrag,
      prev = shape
    ringDrag = null
    if (!drag?.moved) return
    if (commit && drag.draft.some((k, i) => k !== drag.original[i])) {
      mark(before)
      prefs.rings ??= {}
      prefs.rings[drag.parent] = drag.draft.slice()
      save()
    }
    toolbar()
    rotateIntoPlace(prev)
  }

  function readArrangement(fileText) {
    const found = fileText.match(/<script\s+id=["']seed["'][^>]*>([\s\S]*?)<\/script\s*>/i)
    if (!found) throw Error('No saved map found')
    const seedData = JSON.parse(found[1])
    const spin = seedData?.prefs?.cycleTurn
    let valid = Number.isFinite(spin) ? 1 : 0,
      staging = { index: {}, narrow: {} },
      rings = {}
    const hasOwn = (obj, id) => Object.prototype.hasOwnProperty.call(obj || {}, id)
    for (const node of all()) {
      const id = node.id
      for (const k of ['index', 'narrow']) {
        const pos = seedData?.prefs?.pos?.[k]
        if (!hasOwn(pos, id)) continue
        let v = pos[id]
        if (Array.isArray(v) && v.length === 2 && v.every((num) => Number.isFinite(num) && Math.abs(num) <= 500000)) {
          staging[k][id] = v
          valid++
        }
      }
      const arr = seedData?.prefs?.rings?.[id]
      if (Array.isArray(arr) && node.children.length) {
        const keys = arr.filter((k) => node.children.includes(k))
        if (keys.length) {
          rings[id] = [...new Set(keys)]
          valid++
        }
      }
    }
    if (!valid) throw Error('No saved positions in this copy')
    mark()
    if (Number.isFinite(spin)) prefs.cycleTurn = spin
    prefs.pos.index = staging.index
    prefs.pos.narrow = staging.narrow
    prefs.rings = rings
    save()
    closePanel()
    render()
    msg('Layout loaded. Undo restores your previous layout.')
  }
  function pickLayout() {
    const choose = document.createElement('input')
    choose.type = 'file'
    choose.accept = '.html,.htm'
    choose.onchange = async () => {
      if (!choose.files[0]) return
      try {
        readArrangement(await choose.files[0].text())
      } catch {
        msg('Choose an editable copy exported after moving the nodes.')
      }
    }
    choose.click()
  }

  function draw() {
    const board = $('board')
    if (!board || board.clientWidth < 10) return
    compact = isMobile()
    const { ink, bg, surface, sub } = artColors
    const line = prefs.weight / 100,
      ls = prefs.labels / 100
    let wires = '',
      nodes = ''
    shape = {}
    edges = []
    const dot = (x, y, r, c, attrs = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${attrs}/>`
    const action = (doit, label, inner, cls = '') =>
      `<g class="node ${cls}" tabindex="0" role="button" aria-label="${esc(label)}" data-do="${doit}">${inner}<title>${esc(label)}</title></g>`
    const path = (d, c, sw, opacity = 1) =>
      `<path d="${d}" fill="none" stroke="${c}" stroke-width="${num(sw * line)}" stroke-linecap="round" opacity="${opacity}"/>`
    const word = (s, x, y, size, align = 'start', col = ink, font = 'Hanken', wt = 600) =>
      `<text x="${x}" y="${y}" fill="${col}" font-family="${font}, sans-serif" text-anchor="${align}" font-weight="${wt}" font-size="${size}" dy=".34em" letter-spacing="${font === 'Unbounded' ? '-.035em' : '-.012em'}">${esc(s)}</text>`
    const glyph = (icon, x, y, size, col) =>
      `<g color="${col}" transform="translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})">${ICONS[icon]}</g>`
    const defs = `<defs>
 <radialGradient id="pearl" cx="34%" cy="24%" r="80%"><stop stop-color="#fff"/><stop offset=".29" stop-color="#F4E8FF"/><stop offset=".61" stop-color="#E6CDF4"/><stop offset=".84" stop-color="#B3C6FF"/><stop offset="1" stop-color="#8FE9FF"/></radialGradient>
 <radialGradient id="haze"><stop stop-color="#A3D4FF" stop-opacity=".58"/><stop offset="1" stop-color="#8FE9FF" stop-opacity="0"/></radialGradient>
 <linearGradient id="frost" x1=".1" x2=".7" y1="0" y2="1"><stop stop-color="white" stop-opacity=".95"/><stop offset=".55" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#fff" stop-opacity=".6"/></linearGradient>
 <linearGradient id="spine" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#5A9FD0"/><stop offset="1" stop-color="#3C9C8C"/></linearGradient>
 <linearGradient id="spectrum" x1="0" y1=".2" x2="1" y2=".8">
 <stop stop-color="#FF9BD8"/><stop offset=".26" stop-color="#B8A2FF"/><stop offset=".48" stop-color="#8FE9FF"/><stop offset=".7" stop-color="#C9FFB8"/><stop offset=".85" stop-color="#FFE7A3"/><stop offset="1" stop-color="#FF9BD8"/></linearGradient>
 <filter id="shadow" x="-30%" y="-70%" width="160%" height="250%"><feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="${night ? '#000000' : '#345775'}" flood-opacity="${night ? 0.27 : 0.1}"/></filter>
 <filter id="orbShadow" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="8" stdDeviation="11" flood-color="${night ? '#B8A2FF' : '#7769AC'}" flood-opacity="${night ? 0.47 : 0.21}"/></filter>
 </defs>`

    outline = !lit && narrowTree()
    const deep = view === 'index' && !lit,
      cycle = view === 'flows' && !lit
    function locate(id, x, y, w, h, pr) {
      let pos = prefs.pos[posKey()],
        pp = pr && shape[pr],
        ox = (pos[id]?.[0] || 0) + (pp?.ox || 0),
        oy = (pos[id]?.[1] || 0) + (pp?.oy || 0)
      return (shape[id] = { x: x + ox, y: y + oy, w, h, ox, oy })
    }
    const onPath = new Set(trail ? ancestors(trail) : [])
    const tint = (id) => (night && prefs.colors[root(id)] ? mix(hue(id), '#F6F0FF', 0.36) : hue(id))
    const textcol = (id) => (night ? mix(tint(id), ink, 0.14) : mix(hue(id), ink, 0.31))
    function jumpLink(id) {
      const p = shape[id]
      if (!p) return ''
      const target = destination(id)
      if (!target.url) return ''
      const hint = esc('Open ' + target.label + ' in a new tab')
      const disk = p.w / p.h < 1.6
      const x = p.x + p.w * (disk ? 0.33 : 0.4)
      const y = p.y - p.h * (disk ? 0.33 : 0.46)
      return `<a class="node-jump" href="${esc(target.url)}" target="${target.library?'_top':'_blank'}" rel="noopener noreferrer" aria-label="${hint}" transform="translate(${x} ${y})"><title>${hint}</title><circle r="14" fill="${surface}" stroke="${tint(id)}" stroke-width="1.6"/><path d="M-5 5 5 -5M-4 -5H5V4" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></a>`
    }
    const wrapNode = (id, content, style = '') =>
      `<g data-id="${id}" data-path="${ancestors(id).join(' ')}" style="--c:${tint(id)}">${action('node:' + id, label(id) + (roots().includes(id) && !own ? (lit === id ? ' · Return to the map' : ' · Show four connections') : get(id).desc ? ' · ' + get(id).desc : ''), content, style)}${jumpLink(id)}</g>`
    function dotNode(id, x, y, size = 19) {
      return dot(x, y, size, mix(hue(id), surface, night ? 0.78 : 0.83)) + glyph(get(id).icon, x, y, size * 1.28, textcol(id))
    }
    function lines(t, w, size, wt = 580, font = 'Hanken', max = 2) {
      const fits = (s) => fitText(s, w, size, font, wt)
      const f = fits(t)
      if (f >= size * 0.88 || max === 1) return [[t], f]
      const pieces = t.split(' ')
      if (pieces.length === 1 && t.length > 17)
        pieces.splice(0, 1, t.slice(0, Math.ceil(t.length / 2)), t.slice(Math.ceil(t.length / 2)))
      let best = [],
        bestW = 0,
        diff = Infinity
      for (let i = 1; i < pieces.length; i++) {
        let a = pieces.slice(0, i).join(' '),
          b = pieces.slice(i).join(' '),
          s = Math.min(fits(a), fits(b)),
          d = Math.abs(a.length - b.length)
        if (s > bestW || (s === bestW && d < diff)) {
          best = [a, b]
          bestW = s
          diff = d
        }
      }
      return best.length ? [best, bestW] : [[t], f]
    }
    function lineText(t, x, y, w, size, wt = 580, col = ink, font = 'Hanken', align = 'middle', spacing = 1.08) {
      const [words, sz] = lines(t, w, size, wt, font)
      return words.map((s, i) => word(s, x, y + (i - (words.length - 1) / 2) * sz * spacing, sz, align, col, font, wt)).join('')
    }
    function mainNode(id, small = false) {
      const { x, y, w, h } = shape[id],
        c = tint(id),
        rr = small ? 14 : 22,
        z = small ? 14 : 24,
        l = x - w / 2,
        r = x + w / 2,
        active = deep && trail === id
      const showPlus = !deep && routes[id].length > 0
      let content = `<rect class="tile" x="${l}" y="${y - h / 2}" width="${w}" height="${h}" rx="${rr}" stroke="${active ? c : mix(c, surface, night ? 0.36 : 0.58)}" fill="${surface}" stroke-width="${active ? 2.8 : 1.6}" filter="url(#shadow)"/>`
      content +=
        dotNode(id, l + (small ? 21 : 37), y, z) +
        lineText(
          label(id),
          l + (small ? 42 : 74),
          y,
          w - (small ? 65 : 118),
          (small ? 15 : deep ? 20 : 22.5) * ls,
          570,
          ink,
          'Unbounded',
          'start',
          1.16,
        )
      const px = r - (small ? 14 : 25)
      const control = showPlus ? 'row:' + id : 'read:' + id
      const tip = showPlus ? (more.has(id) ? 'Collapse ' : 'Expand ') + label(id) + ' examples' : 'Read about ' + label(id)
      const indicator =
        dot(px, y, small ? 14 : 22, 'transparent') +
        (showPlus ? dot(px, y, small ? 10 : 14, mix(c, surface, night ? 0.81 : 0.9)) : '') +
        glyph(showPlus ? (more.has(id) ? 'minus' : 'plus') : 'info', px, y, small ? 13 : 18, textcol(id))
      return wrapNode(id, content, 'branch') + action(control, tip, indicator, 'indicator')
    }
    function arrow(x, y, rad, c, w = 7) {
      return `<path d="M${-w} ${-w * 0.72} L0 0 ${-w} ${w * 0.72}" transform="translate(${num(x)} ${num(y)}) rotate(${num((rad * 180) / Math.PI)})" fill="none" stroke="${c}" stroke-width="${2 * line}" stroke-linecap="round" stroke-linejoin="round"/>`
    }
    function boundsOf(margin = 26) {
      const pts = Object.values(shape)
      const minX = Math.min(...pts.map((p) => p.x - p.w / 2)) - margin,
        minY = Math.min(...pts.map((p) => p.y - p.h / 2)) - margin
      const maxX = Math.max(...pts.map((p) => p.x + p.w / 2)) + margin,
        maxY = Math.max(...pts.map((p) => p.y + p.h / 2)) + margin
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
    }
    multi = !lit && view === 'map' && (level > 0 || more.size > 0)
    if (radial()) {
      outline = false
      multi = false
      const small = board.clientWidth < 700 && board.clientHeight > board.clientWidth * 0.88
      const planned = ringLayout(orbit, small)
      shape = Object.fromEntries(Object.entries(planned).map(([k, v]) => [k, { ...v }]))
      const hub = shape[orbit],
        r = hub.rad,
        c = tint(orbit)
      bounds = ringDrag?.rect || boundsOf(small ? 10 : 24)
      vw = bounds.w
      vh = bounds.h
      if (ringAnimating) {
        const { from, t } = ringAnimating
        for (const p of Object.values(shape))
          if (p.parent) {
            const a = from[p.id] || from[p.parent] || hub
            const distance = Math.hypot(a.x - p.x, a.y - p.y)
            if (!p.mini && distance > 0 && from[p.id] && from[p.id]?.rx && p.depth === 1 && distance < p.rx * 1.65) {
              const theta = a.angle + angleGap(p.angle, a.angle) * t
              const s = Math.sin(theta)
              const xx = (small ? Math.sign(s) * Math.pow(Math.abs(s), 0.475) : s) * (a.rx + (p.rx - a.rx) * t)
              const yy = -Math.cos(theta) * (a.ry + (p.ry - a.ry) * t)
              const ax = (small ? Math.sign(Math.sin(a.angle)) * Math.abs(Math.sin(a.angle)) ** 0.475 : Math.sin(a.angle)) * a.rx
              p.x = xx + (a.x - ax) * (1 - t)
              p.y = yy + (a.y + Math.cos(a.angle) * a.ry) * (1 - t)
            } else {
              p.x = a.x + (p.x - a.x) * t
              p.y = a.y + (p.y - a.y) * t
            }
          }
      }
      if (ringDrag?.moved) {
        const s = ringDrag,
          p = planned[s.id]
        const x = s.x - p.x,
          y = s.y - p.y
        for (const k of Object.keys(shape))
          if (ancestors(k).includes(s.id)) {
            shape[k].x += x
            shape[k].y += y
          }
        wires += `<rect x="${p.x - p.w / 2}" y="${p.y - p.h / 2}" width="${p.w}" height="${p.h}" rx="21" fill="${c}" fill-opacity=".12" stroke="${c}" stroke-width="2.5" stroke-dasharray="7 5"/>`
      }
      const points = Object.values(shape).filter((p) => p.parent)
      const first = points.find((p) => p.depth === 1)
      if (first && !small) {
        wires += `<ellipse cx="0" cy="0" rx="${first.rx}" ry="${first.ry}" fill="none" stroke="${c}" opacity="${night ? 0.28 : 0.31}" stroke-width="1.4" stroke-dasharray="3 7"/>`
      }
      const second = points.find((p) => p.depth === 2)
      if (second && !small && roots().includes(orbit))
        wires += `<ellipse cx="0" cy="0" rx="${second.rx}" ry="${second.ry}" fill="none" stroke="${c}" opacity=".36" stroke-width="1.7" stroke-dasharray="3 6"/>`
      if (prefs.glow) wires += dot(0, 0, r * 1.92, 'url(#haze)', 'opacity=".43"')
      wires += dot(0, 0, r + 5, 'none', `stroke="url(#spectrum)" stroke-width="2.5" opacity=".84"`)
      const target = ringDrag?.moved ? ringDrag.id : ''
      let floating = ''
      for (let p of points) {
        const parent = shape[p.parent],
          x = p.x,
          y = p.y,
          id = p.id,
          level = p.depth
        const c = get(id)?.color ? hue(id) : tint(orbit), tc = get(id)?.color ? hue(id) : textcol(orbit)
        const angle = Math.atan2(y - parent.y, x - parent.x)
        const dist = Math.hypot(x - parent.x, y - parent.y)
        const bend = Math.min(small ? 17 : 36, dist * 0.16)
        const spin = level === 1 ? 1 : Math.sign(Math.sin(angle - Math.atan2(parent.y, parent.x)))
        const a = angle + (level === 1 ? 0.2 : -0.12) * spin
        const start = level === 1 ? r + 10 : 0
        const sx = parent.x + start * Math.cos(a),
          sy = parent.y + start * Math.sin(a)
        const vx = x - sx,
          vy = y - sy
        const px = sx + vx * 0.37 - bend * Math.sin(angle) * spin,
          py = sy + vy * 0.37 + bend * Math.cos(angle) * spin
        const qx = sx + vx * 0.73,
          qy = sy + vy * 0.73
        const d =
          p.mini && level === 2
            ? `M${parent.x} ${parent.y} C${Math.sign(x) * 98} ${parent.y} ${Math.sign(x) * 95} ${y} ${x} ${y}`
            : `M${sx} ${sy} C${px} ${py} ${qx} ${qy} ${x} ${y}`
        const active = target === id || onPath.has(id)
        const linkColor = night ? c : mix(c, '#277B90', 0.08)
        const thick = (level === 1 ? 2.85 : 1.95) + (active ? 0.9 : 0)
        wires +=
          `<g data-edge="${id}">` +
          path(d, linkColor, thick * 0.78, active ? 0.96 : level === 1 ? 0.65 : 0.48) +
          (level === 1 ? dot(sx, sy, small ? 3.8 : 4.9, c, `stroke="${surface}" stroke-width="1.7"`) : '') +
          '</g>'
        edges.push([p.parent, id])
        const child = get(id),
          n = child.children.length
        const top = level === 1,
          l = x - p.w / 2,
          sy0 = y - p.h / 2
        const exp = n > 0 && open.has(id)
        const inked = active || exp,
          fill = inked ? mix(c, surface, night ? 0.82 : 0.91) : top ? surface : mix(c, surface, night ? 0.95 : 0.97)
        let box = `<rect class="tile" x="${l}" y="${sy0}" rx="${top ? (small ? 15 : 22) : 14}" width="${p.w}" height="${p.h}" fill="${fill}" stroke="${inked ? c : 'none'}" stroke-width="${inked ? 2.4 : 1.45}" ${top ? 'filter="url(#shadow)"' : ''} ${child.vision ? 'stroke-dasharray="5 4"' : ''}/>`
        const role = top && roots().includes(orbit)
        const symbol = role ? sideIcon(id.endsWith('L') ? -1 : 1) : (!own && orbitIcons[id]) || child.icon || 'git-branch'
        if (!small && top) box += (orbit==='suite' ? '' : dot(l + 32, y, 18, mix(c, surface, night ? 0.76 : 0.87))) + glyph(symbol, l + 32, y, 23, tc)
        const tw = p.w - (top && !small ? 65 : 13) - (n ? (small ? 29 : 42) : 13)
        if (role && !small)
          box += word(label(id.endsWith('L') ? 'left' : 'right').toUpperCase(), l + 61, y - 19, 12, 'start', tc, 'Hanken', 760)
        box += lineText(
          child.name,
          top && !small ? l + 61 : x - (n ? (small ? 11 : 14) : 0),
          y + (role && !small ? 8 : 0),
          tw,
          Math.min(small ? 16 : 21, (small ? 15.3 : top ? 18.7 : roots().includes(orbit) ? 20.6 : 17.8) * ls),
          top ? 680 : 610,
          ink,
          'Hanken',
          top && !small ? 'start' : 'middle',
          1.12,
        )
        if (n) {
          const xx = x + p.w / 2 - (small ? 17 : 23)
          box +=
            (orbit==='suite' ? '' : dot(xx, y, small ? 11 : 13, mix(c, surface, night ? 0.68 : 0.82))) +
            glyph(orbit==='suite' ? 'chevron-right' : role ? 'orbit' : exp ? 'minus' : 'plus', xx, y, small ? 14 : 17, tc)
        }
        const tile = wrapNode(id, box, 'radial-item')
        if (id === target) floating = tile
        else nodes += tile
      }
      const core = (!own && orbitIcons[orbit]) || get(orbit).icon || (own && /^a\d[LR]$/.test(orbit) ? sideIcon(orbit.endsWith('L') ? -1 : 1) : 'orbit')
      let disk = `<defs><radialGradient id="ringColor" cx=".34" cy=".22" r=".88"><stop stop-color="#FFFFFF"/><stop offset=".49" stop-color="${mix(hue(orbit), '#E1F4FF', 0.78)}"/><stop offset=".84" stop-color="${mix(hue(orbit), '#91E9FF', 0.63)}"/><stop offset="1" stop-color="#A3E8D4"/></radialGradient></defs>`
      disk += dot(0, 0, r, 'url(#ringColor)', 'class="halo" stroke="url(#frost)" stroke-width="2.4" filter="url(#orbShadow)"')
      const cap = label(orbit),
        fsize = (small ? 14 : 21) * ls
      disk += glyph(core, 0, -r * 0.5, r * 0.33, '#14394C')
      disk += lineText(cap, 0, r * 0.02, r * 1.61, fsize, 580, '#132F42', 'Unbounded', 'middle', 1.18)
      const nc = get(orbit).children.length
      const summary = orbit === 'suite' ? catalog.totals : roots().includes(orbit) && !own ? '4 links ↗' : orbit === 'whole' ? nc + (nc === 1 ? ' part' : ' parts') : own && roots().includes(orbit) ? 'Two sides' : nc + (nc === 1 ? ' branch' : ' branches')
      const lines = small && orbit === 'suite' ? summary.split(' · ') : [summary]
      lines.forEach((text, i) => {
        const y = lines.length === 1 ? 0.56 : 0.36 + i * 0.23
        disk += word(text, 0, r * y, small ? 10.8 : 14.6, 'middle', '#284B60', 'Hanken', 640)
      })
      nodes += wrapNode(orbit, disk, 'pole ring-center') + floating
    } else if (lit) {
      const tiny = board.clientWidth < 816,
        allLinks = lit === 'all'
      vw = tiny ? 404 : 1240
      vh = tiny ? 596 : 632
      const cx = vw / 2,
        cy = vh / 2,
        rad = tiny ? 69 : 108
      const corners = exchangeOrder.filter((k) => k !== lit)
      const copy = (t, x, y, max, base, cap = 3, weight = 500, color = sub) => {
        let size = base
        let rows = []
        for (let i = 0; i < 22; i++) {
          rows = []
          let now = ''
          for (let token of t.split(/\s+/)) {
            const next = now ? now + ' ' + token : token
            if (now && fitText(next, max, size, 'Hanken', weight) < size - 0.11) {
              rows.push(now)
              now = token
            } else now = next
          }
          if (now) rows.push(now)
          if (rows.length <= cap || size < base * 0.6) break
          size -= 0.55
        }
        return rows
          .map((t, i) => word(t, x, y + i * size * 1.2, fitText(t, max, size, 'Hanken', weight), 'start', color, 'Hanken', weight))
          .join('')
      }
      const curved = (a, b, start, p, q, end, outer = false) => {
        const f = pairInfo(a, b),
          aCol = tint(a),
          bCol = tint(b),
          id = 'ray-' + a + '-' + b
        const d = 'M' + start.join(' ') + ' C' + p.join(' ') + ' ' + q.join(' ') + ' ' + end.join(' ')
        const t =
          tiny && allLinks && !outer
            ? ({ 'circles-market': 0.67, 'spaces-circles': 0.33, 'events-spaces': 0.73, 'market-programs': 0.27 }[a + '-' + b] ?? 0.5)
            : 0.5
        const u = 1 - t
        const point = (i) => u ** 3 * start[i] + 3 * u * u * t * p[i] + 3 * u * t * t * q[i] + t ** 3 * end[i]
        const mx = point(0),
          my = point(1)
        const k = tiny ? 2.9 : allLinks ? 3.35 : 4.5
        const gradient = `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${start[0]}" y1="${start[1]}" x2="${end[0]}" y2="${end[1]}"><stop stop-color="${aCol}"/><stop offset="1" stop-color="${bCol}"/></linearGradient></defs>`
        const col = 'url(#' + id + ')'
        let s = gradient
        if (prefs.glow) s += path(d, col, k * 5.6, night ? 0.08 : 0.055) + path(d, col, k * 2.8, night ? 0.15 : 0.117)
        s += `<path class="ray" fill="none" d="${d}" stroke="${col}" stroke-width="${k * line}" stroke-linecap="round" ${f.proposed ? 'stroke-dasharray="6 8"' : ''}/>`
        s += `<path class="flare" fill="none" d="${d}" stroke="#fff" stroke-linecap="round" stroke-width="${k * 0.73}" opacity="0" pathLength="1" stroke-dasharray=".19 .81"/>`
        s += `<path d="${d}" stroke="transparent" stroke-width="${tiny ? 19 : 26}" fill="none"/>`
        const r = tiny ? (allLinks ? 12 : 14) : allLinks ? 16 : 21
        const symbol = allLinks ? 'link-2' : 'arrow-right-left'
        s +=
          dot(mx, my, Math.max(r + 5, 21), 'transparent') +
          dot(mx, my, r, surface, `class="pin" stroke="${col}" stroke-width="1.9" filter="url(#shadow)"`) +
          glyph(symbol, mx, my, r * 1.08, night ? ink : '#223747')
        wires +=
          `<g data-pair="${a}-${b}">` +
          action('pair:' + a + '-' + b, label(a) + ' ↔ ' + label(b) + ' · ' + f.out + ' ' + f.back, s, 'linkTap') +
          '</g>'
        edges.push([a, b])
      }
      if (!allLinks) {
        const hub = locate(lit, cx, cy, rad * 2, rad * 2)
        const hr = rad + 10,
          hc = tint(lit)
        corners.forEach((id, i) => {
          const sx = i % 2 ? 1 : -1,
            sy = i < 2 ? -1 : 1
          const w = tiny ? 182 : 350,
            h = tiny ? 164 : 174
          const n = locate(id, cx + sx * (tiny ? 97 : 408), cy + sy * (tiny ? 205 : 186), w, h)
          const { x, y } = n,
            c = tint(id),
            tc = textcol(id),
            rel = pairInfo(lit, id)
          const start = [hub.x + sx * hr * (tiny ? 0.56 : 0.84), hub.y + sy * hr * (tiny ? 0.83 : 0.54)]
          const end = [x - sx * (tiny ? 0 : w / 2), y - sy * (tiny ? h / 2 : 0)]
          const bend = tiny ? 43 : 96
          const p = [start[0] + sx * bend * (tiny ? 0.57 : 1), start[1] + sy * bend * (tiny ? 0.87 : 0.62)]
          const q = tiny ? [end[0], end[1] - sy * 41] : [end[0] - sx * 95, end[1]]
          curved(lit, id, start, p, q, end)
          const l = x - w / 2,
            t = y - h / 2
          let parts = prefs.glow ? dot(x, y, w * 0.68, 'url(#haze)', 'opacity=".21" pointer-events="none"') : ''
          parts += `<rect x="${l - 4}" y="${t - 4}" width="${w + 8}" height="${h + 8}" rx="${tiny ? 24 : 31}" fill="${c}" opacity=".103"/>`
          parts += `<rect class="tile" x="${l}" y="${t}" width="${w}" height="${h}" rx="${tiny ? 20 : 27}" fill="${surface}" stroke="${c}" stroke-width="1.8" filter="url(#shadow)" ${rel.proposed ? 'stroke-dasharray="6 6"' : ''}/>`
          parts += dotNode(id, l + (tiny ? 26 : 45), t + (tiny ? 30 : 44), tiny ? 16 : 23)
          parts += lineText(
            label(id),
            l + (tiny ? 50 : 82),
            t + (tiny ? 30 : 44),
            w - (tiny ? 62 : 115),
            (tiny ? 15 : 23) * ls,
            570,
            ink,
            'Unbounded',
            'start',
          )
          parts += copy(
            rel.out,
            l + (tiny ? 14 : 26),
            t + (tiny ? 68 : 92),
            w - (tiny ? 27 : 49),
            (tiny ? 15.3 : 21) * ls,
            tiny ? 4 : 3,
            515,
            sub,
          )
          const tip = tiny ? 11 : 15
          if (rel.proposed) parts += word('Idea', l + w - (tiny ? 14 : 22), t + h - (tiny ? 14 : 20), 12, 'end', tc, 'Hanken', 680)
          parts += glyph('arrow-up-right', l + w - (tiny ? 16 : 24), t + (tiny ? 13 : 24), tip, tc)
          nodes += `<g data-to="${id}">` + wrapNode(id, parts, 'allied') + '</g>'
        })
        const x = hub.x,
          y = hub.y
        let h = prefs.glow ? dot(x, y, rad * 1.9, 'url(#haze)', 'pointer-events="none"') : ''
        const pearl = 'hubFill'
        h += `<defs><radialGradient id="${pearl}" cx="36%" cy="19%" r="88%"><stop stop-color="#fff"/><stop offset=".46" stop-color="${mix(hue(lit), '#eff9ff', 0.79)}"/><stop offset=".8" stop-color="${mix(hue(lit), '#c8efff', 0.64)}"/><stop offset="1" stop-color="${mix(hue(lit), '#b5f8f7', 0.4)}"/></radialGradient></defs>`
        h += dot(x, y, rad + 22, 'none', `stroke="${hc}" opacity=".25" stroke-width="1.6" stroke-dasharray="2 5"`)
        h += dot(x, y, rad + 10, 'none', `stroke="${hc}" opacity=".72" stroke-width="1.8"`)
        h += dot(x, y, rad, 'url(#hubFill)', 'class="halo" stroke="url(#frost)" stroke-width="2.7" filter="url(#orbShadow)"')
        h += glyph(get(lit).icon, x, y - rad * 0.405, rad * 0.42, '#143548')
        h += lineText(label(lit), x, y + rad * 0.075, rad * 1.78, rad * 0.263 * ls, 580, '#122B3B', 'Unbounded')
        h += word('4 connections', x, y + rad * 0.44, rad * 0.16, 'middle', '#1E4358', 'Hanken', 630)
        nodes += wrapNode(lit, h, 'pole central')
      } else {
        const order = ['circles', 'events', 'market', 'spaces', 'programs']
        const positions = tiny
          ? [
              [202, 52],
              [318, 209],
              [308, 522],
              [96, 522],
              [86, 209],
            ]
          : [
              [620, 60],
              [1082, 245],
              [900, 553],
              [340, 553],
              [158, 245],
            ]
        const w = tiny ? 145 : 252,
          h = tiny ? 76 : 99
        for (let i = 0; i < 5; i++) {
          const id = order[i],
            c = tint(id),
            [xx, yy] = positions[i]
          const { x, y } = locate(id, xx, yy, w, h)
          let s = `<rect class="tile" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="21" fill="${surface}" stroke="${c}" stroke-width="2" filter="url(#shadow)"/>`
          s += dotNode(id, x, y - (tiny ? 15 : 19), tiny ? 15 : 19)
          s += lineText(label(id), x, y + (tiny ? 17 : 22), w - 23, (tiny ? 15 : 21) * ls, 560, ink, 'Unbounded')
          nodes += wrapNode(id, s, 'allied')
        }
        for (let i = 0; i < 5; i++)
          for (let j = 1; j <= 2; j++) {
            const aid = order[i],
              bid = order[(i + j) % 5],
              a = shape[aid],
              b = shape[bid]
            const vx = b.x - a.x,
              vy = b.y - a.y,
              ln = Math.hypot(vx, vy) || 1
            const curve = j === 1 ? (tiny ? 43 : 72) : 0
            const ox = (vy * curve) / ln,
              oy = (-vx * curve) / ln
            curved(
              aid,
              bid,
              [a.x, a.y],
              [a.x + 0.33 * vx + ox, a.y + 0.33 * vy + oy],
              [a.x + 0.67 * vx + ox, a.y + 0.67 * vy + oy],
              [b.x, b.y],
              j === 1,
            )
          }
      }
    } else if (multi) {
      const mobile = compact || board.clientWidth < 825
      const wide = more.size > 0 || mobile
      vw = mobile ? 420 : wide ? 1200 : 1430
      const center = vw / 2,
        port = mobile ? 107 : wide ? 380 : 578
      const captioned = !own || exchangeOrder.some((id) => get(id + 'L').caption || get(id + 'R').caption)
      const rowH = !captioned ? (mobile ? 142 : wide ? 128 : 124) : mobile ? 207 : wide ? 154 : 146
      const startY = mobile ? 176 : wide ? 220 : 70
      const hh = (id) => (!more.has(id) ? 0 : mobile ? 99 + routeFor(id)[1].length * 60 : 167)
      const extra = exchangeOrder.reduce((len, id) => len + hh(id), 0)
      vh = startY + rowH * lastArea + (mobile ? 145 : 90) + extra
      for (let sign of [-1, 1]) {
        const id = sign === -1 ? 'left' : 'right',
          rr = wide ? (mobile ? 32 : 39) : 68
        const { x, y } = locate(
          id,
          center + sign * port,
          wide ? (mobile ? 50 : 59) : vh / 2 - 9,
          wide ? (mobile ? 158 : 218) : 234,
          wide ? (mobile ? 85 : 108) : 206,
        )
        let b =
          (prefs.glow ? dot(x, y, rr * 1.78, 'url(#haze)') : '') +
          dot(x, y, rr + 16, 'none', `stroke="${tint(id)}" opacity=".21" stroke-width="1.2"`) +
          dot(x, y, rr + 8, 'none', `stroke="${tint(id)}" opacity=".52" stroke-dasharray="2 5" stroke-width="1.3"`)
        b +=
          dot(x, y, rr, 'url(#pearl)', 'stroke="url(#frost)" stroke-width="2.3" filter="url(#orbShadow)" class="halo"') +
          glyph(sideIcon(sign), x, y, rr * 0.94, '#16364B')
        b += word(
          label(id),
          x,
          y + rr + (mobile ? 29 : wide ? 28 : 46),
          fitText(label(id), mobile ? 175 : 254, (mobile ? 19 : wide ? 22 : 26.5) * ls, 'Unbounded', 550),
          'middle',
          ink,
          'Unbounded',
          550,
        )
        nodes += wrapNode(id, b, 'pole')
      }
      let rowY = startY
      exchangeOrder.forEach((id, i) => {
        const r = locate(id, center, rowY, mobile ? 182 : 272, mobile ? 55 : 80),
          c = tint(id)
        let paths = '',
          caps = ''
        for (let sign of [-1, 1]) {
          const sid = sign === -1 ? 'left' : 'right',
            s = shape[sid],
            aid = id + (sign === -1 ? 'L' : 'R')
          const aw = mobile ? 171 : wide ? 328 : 269
          const a = locate(aid, center + sign * (mobile ? 96 : wide ? 336 : 290), rowY + (mobile ? 70 : 0), aw, mobile ? 104 : 95)
          const ex = r.x + sign * (r.w / 2 + 6),
            ey = r.y
          let d = ''
          if (wide) {
            const rx = sign < 0 ? 16 : vw - 16,
              from = i === 0 ? s.y : shape[exchangeOrder[i - 1]].y
            const bend = mobile ? 21 : 38
            d =
              (i === 0 ? `M${s.x + sign * (mobile ? 35 : 46)} ${from} Q${rx} ${from} ${rx} ${from + 61}` : `M${rx} ${from}`) +
              `V${ey - bend}Q${rx} ${ey} ${rx - sign * bend} ${ey}`
            if (i < lastArea) paths += path(`M${rx} ${ey - bend}V${ey}`, c, 2, 0.74)
            if (mobile) d += `H${ex}`
            else
              d += ` C${a.x + (sign * aw) / 2} ${ey} ${a.x + (sign * aw) / 2} ${a.y} ${a.x} ${a.y} S${ex + sign * 64} ${ey} ${ex} ${ey}`
          } else {
            const angle = (i - middle) * 0.43,
              sx = s.x - sign * 85 * Math.cos(angle),
              sy = s.y + 85 * Math.sin(angle)
            const endX = a.x + sign * aw * 0.5,
              dist = Math.min(162, Math.max(30, Math.hypot(endX - sx, a.y - sy) * 0.49))
            d = `M${sx} ${sy} C${sx - sign * Math.cos(angle) * dist} ${sy + Math.sin(angle) * dist} ${endX + sign * dist * 0.62} ${a.y} ${endX} ${a.y} L${a.x} ${a.y} C${num((ex + a.x) / 2)} ${a.y} ${num((ex + a.x) / 2)} ${ey} ${ex} ${ey}`
            paths += arrow(sx, sy, Math.atan2(-Math.sin(angle), sign * Math.cos(angle)), c, 6.5)
          }
          paths += path(d, c, mobile ? 2 : 2.6, 0.91) + arrow(ex, ey, sign > 0 ? Math.PI : 0, c, mobile ? 5.8 : 7.5)
          let txt = lineText(label(aid), a.x, a.y - (mobile ? 16 : 23), aw - 6, (mobile ? 17.7 : 22.8) * ls, 680, ink)
          const cap = get(aid).caption || ''
          if (mobile) {
            let rows = [],
              part = ''
            for (const str of cap.split(' ')) {
              const test = (part + ' ' + str).trim()
              if (part && fitText(test, aw - 9, 15.3 * ls, 'Hanken', 480) < 14.7 * ls) {
                rows.push(part)
                part = str
              } else part = test
            }
            if (part) rows.push(part)
            if (rows.length > 4) rows = [...rows.slice(0, 3), rows.slice(3).join(' ')]
            rows.forEach(
              (t, j) =>
                (txt += word(t, a.x, a.y + 13 + j * 18, fitText(t, aw - 7, 15.4 * ls, 'Hanken', 480), 'middle', sub, 'Hanken', 480)),
            )
          } else txt += lineText(cap, a.x, a.y + 31, Math.min(aw - 4, 262), 18.6 * ls, 480, sub, 'Hanken', 'middle', 1.21)
          caps += wrapNode(
            aid,
            `<rect x="${a.x - aw / 2 - 3}" y="${a.y - 48}" width="${aw + 6}" height="112" rx="14" fill="${c}" fill-opacity="0" class="hoverhit"/>` +
              txt,
          )
          edges.push([sid, aid], [aid, id])
        }
        if (more.has(id)) {
          const [pathTitle, ids] = routeFor(id),
            pi = routeIndex[id] || 0,
            pcount = routes[id].length,
            tc = textcol(id)
          const top = rowY + (mobile ? 163 : 78),
            left = mobile ? 32 : 62,
            right = vw - left,
            bw = right - left,
            bh = hh(id) - (mobile ? 17 : 19)
          const bg2 = mix(c, surface, night ? 0.93 : 0.94)
          let section = path(`M${r.x} ${r.y + r.h / 2} V${top}`, c, 2, 0.59)
          section += `<rect x="${left}" y="${top}" width="${bw}" height="${bh}" rx="20" stroke="${mix(c, surface, 0.7)}" fill="${bg2}"/>`
          const cy = top + (mobile ? 31 : 33),
            lx = left + 16
          section += action(
            'pathprev:' + id,
            'Previous example',
            dot(lx + 8, cy, 15, surface) + glyph('chevron-left', lx + 8, cy, 18, tc),
          )
          section += action(
            'pathnext:' + id,
            'Next example',
            dot(lx + 47, cy, 15, surface) + glyph('chevron-right', lx + 47, cy, 18, tc),
          )
          section += word(pi + 1 + ' / ' + pcount, lx + 73, cy, 15, 'start', tc, 'Hanken', 660)
          section += lineText(pathTitle, lx + 122, cy, mobile ? 163 : 540, mobile ? 17 : 19, 680, ink, 'Hanken', 'start')
          section += action(
            'locate:' + id,
            'Open ' + label(id) + ' in the tree',
            mobile
              ? dot(right - 23, cy, 16, surface) + glyph('git-fork', right - 23, cy, 18, tc)
              : `<rect x="${right - 132}" y="${cy - 18}" rx="18" width="113" height="36" fill="${surface}"/>` +
                  glyph('git-fork', right - 110, cy, 17, tc) +
                  word('Full tree', right - 94, cy, 16, 'start', tc, 'Hanken', 660),
          )
          const gap = mobile ? 0 : 27,
            ww = mobile ? bw - 58 : Math.min(215, (bw - 40 - gap * (ids.length - 1)) / ids.length)
          const baseX = mobile ? center + 9 : center - ((ww + gap) * (ids.length - 1)) / 2
          if (!ids.length) section += word('This example has no remaining steps.', center, cy + 40, 15, 'middle', sub)
          ids.forEach((key, j) => {
            const xx = baseX + (mobile ? 0 : j * (ww + gap)),
              yy = top + (mobile ? 88 + j * 60 : 97),
              h = mobile ? 46 : 66
            const cc = tint(key),
              edge = mix(cc, surface, 0.45)
            if (j && mobile) section += path(`M${left + 19} ${yy - 60}V${yy}`, cc, 2, 0.63)
            if (mobile) section += dot(left + 19, yy, 4.5, cc)
            if (j && !mobile)
              section +=
                path(`M${xx - ww / 2 - gap + 4} ${yy}H${xx - ww / 2 - 5}`, tc, 1.7, 0.83) + arrow(xx - ww / 2 - 6, yy, 0, tc, 5)
            let block = `<rect class="tile" x="${xx - ww / 2}" y="${yy - h / 2}" width="${ww}" height="${h}" rx="12" fill="${surface}" stroke="${edge}" stroke-width="1.3" ${get(key).vision ? 'stroke-dasharray="5 4"' : ''}/>`
            if (mobile)
              block +=
                dot(xx - ww / 2 + 18, yy, 5, cc) +
                lineText(actionLabel(key), xx - ww / 2 + 33, yy, ww - 58, 17, 590, ink, 'Hanken', 'start') +
                glyph('chevron-right', xx + ww / 2 - 16, yy, 16, tc)
            else
              block +=
                word(
                  label(root(key)),
                  xx,
                  yy - 20,
                  fitText(label(root(key)), ww - 16, 13.4, 'Hanken', 650),
                  'middle',
                  textcol(key),
                  'Hanken',
                  650,
                ) + lineText(actionLabel(key), xx, yy + 8, ww - 13, 16.2, 640, ink)
            section += action('read:' + key, label(key) + ' · ' + get(key).desc, block)
          })
          caps += section
        }
        wires += `<g data-grp="${i}">${paths}</g>`
        nodes += `<g data-grp="${i}">${caps}${mainNode(id, mobile)}</g>`
        rowY += rowH + hh(id)
      })
    } else if (view === 'map') {
      vw = compact ? 430 : 1260
      vh = compact ? 238 + 86 * lastArea : 126 + 120 * lastArea
      if (own && !compact) vh = Math.max(vh, 340)
      const firstRow = compact ? 192 : (vh - 120 * lastArea) / 2
      for (let sign of [-1, 1]) {
        const id = sign === -1 ? 'left' : 'right'
        const { x, y } = locate(
          id,
          vw / 2 + sign * (compact ? 113 : 493),
          compact ? 62 : vh / 2,
          compact ? 168 : 242,
          compact ? 92 : 210,
        )
        const rr = compact ? 34 : 67
        let b =
          (prefs.glow ? dot(x, y, rr * 1.76, 'url(#haze)') : '') +
          dot(x, y, rr + 17, 'none', `stroke="${tint(id)}" opacity=".17" stroke-width="1.4"`) +
          dot(x, y, rr + 8, 'none', `stroke="${tint(id)}" opacity=".49" stroke-dasharray="2 5" stroke-width="1.2"`)
        b += dot(x, y, rr, 'url(#pearl)', 'stroke="url(#frost)" stroke-width="2.4" filter="url(#orbShadow)" class="halo"')
        b += glyph(sideIcon(sign), x, y, rr * 0.91, '#16364B')
        b += word(
          label(id),
          x,
          y + (compact ? 63 : 113),
          fitText(label(id), compact ? 177 : 251, (compact ? 18.5 : 26.5) * ls, 'Unbounded', 550),
          'middle',
          ink,
          'Unbounded',
          550,
        )
        nodes += wrapNode(id, b, 'pole')
      }
      exchangeOrder.forEach((id, i) => {
        const mainY = firstRow + (compact ? 86 : 120) * i
        const r = locate(id, vw / 2, mainY, compact ? 142 : 264, compact ? 52 : 78)
        const c = tint(id)
        let paths = '',
          caps = ''
        for (let sign of [-1, 1]) {
          const sid = sign === -1 ? 'left' : 'right',
            s = shape[sid],
            aid = id + (sign === -1 ? 'L' : 'R')
          let a = locate(aid, vw / 2 + sign * (compact ? 138 : 255), mainY, compact ? 114 : 211, compact ? 47 : 52)
          const ex = r.x + sign * (r.w / 2 + 5),
            ey = r.y
          const angle = (i - middle) * 0.43
          const sx = s.x - sign * 82 * Math.cos(angle),
            sy = s.y + 82 * Math.sin(angle)
          const railX = s.x + sign * 90
          const endX = a.x + sign * (compact ? 52 : 102)
          let d
          if (compact) {
            const from = i === 0 ? s.y : shape[exchangeOrder[i - 1] + (sign < 0 ? 'L' : 'R')].y
            d =
              (i === 0 ? `M${s.x + sign * 37} ${from} Q${railX} ${from} ${railX} ${from + 45} ` : `M${railX} ${from} `) +
              `V${a.y - 16} Q${railX} ${a.y} ${endX} ${a.y}`
            if (i < lastArea) d += `M${railX} ${a.y - 14}V${a.y}M${endX} ${a.y}`
          } else {
            const dist = Math.max(24, Math.hypot(endX - sx, a.y - sy) * 0.48)
            d = `M${sx} ${sy} C${sx - sign * Math.cos(angle) * dist} ${sy + Math.sin(angle) * dist} ${endX + sign * dist * 0.57} ${a.y} ${endX} ${a.y}`
          }
          d += ` L${a.x} ${a.y} C${num((ex + a.x) / 2)} ${a.y} ${num((ex + a.x) / 2)} ${ey} ${ex} ${ey}`
          paths += path(d, c, compact ? 2 : 2.6, 0.92) + arrow(ex, ey, sign > 0 ? Math.PI : 0, c, compact ? 5 : 7)
          if (!compact) paths += arrow(sx, sy, Math.atan2(-Math.sin(angle), sign * Math.cos(angle)), c, 6.5)
          const aw = compact ? 108 : 202
          const fs = (compact ? 15 : 21) * ls
          caps += wrapNode(
            aid,
            `<rect x="${a.x - aw / 2 - 3}" y="${a.y - 44}" width="${aw + 6}" height="50" rx="14" fill="${c}" fill-opacity="0" class="hoverhit"/>` +
              lineText(label(aid), a.x, a.y - (compact ? 22 : 21), aw, fs, 620, ink),
          )
          edges.push([sid, aid], [aid, id])
        }
        wires += `<g data-grp="${i}">${paths}</g>`
        nodes += `<g data-grp="${i}">${caps}${mainNode(id, compact)}</g>`
      })
    } else if (cycle) {
      vw = 940
      vh = 890
      const cx = 470,
        cy = 475,
        rad = 326,
        T = roots().length,
        r = 110
      const offset = cycleSpin?.turn ?? prefs.cycleTurn ?? 0
      const pos = (a, rr = rad) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]
      for (let j of [1.15, 1.24, 2.78, 3.16])
        wires += dot(
          cx,
          cy,
          r * j,
          'none',
          `stroke="${areaColors.programs}" stroke-opacity="${j === 1.15 ? 0.39 : 0.21}" stroke-dasharray="${j === 1.15 ? 'none' : '2 7'}" stroke-width="1.45"`,
        )
      if (prefs.glow) wires += dot(cx, cy, 259, 'url(#haze)', night ? 'opacity=".29"' : 'opacity=".42"')
      // Five contours echo the five areas. Only the current on the outer
      // path moves, keeping every label and hit target still.
      if (prefs.glow) {
        const contours = []
        for (let band = 0; band < 9; band++) {
          const samples = []
          for (let j = 0; j <= 180; j++) {
            const theta = (j * TAU) / 180
            const radius = 158 + 5.8 * band + (18 + band * 0.7) * Math.sin(theta * T + band * 0.22 - offset * T)
            const [x, y] = pos(theta, radius)
            samples.push((j ? 'L' : 'M') + num(x) + ' ' + num(y))
          }
          contours.push(
            path(
              samples.join('') + 'Z',
              night ? 'url(#spectrum)' : areaColors.programs,
              band === 0 ? 1.7 : 1.05,
              night ? 0.27 : 0.16,
            ),
          )
        }
        wires += '<g pointer-events="none" class="breathing">' + contours.join('') + '</g>'
        wires += dot(cx, cy, r + 7, 'none', 'stroke="url(#spectrum)" stroke-width="2.7" opacity=".77"')
      }
      const front = walk < 0 ? null : roots()[walk]
      let jewel = dot(cx, cy, r, 'url(#pearl)', 'stroke="url(#frost)" stroke-width="3" filter="url(#orbShadow)" class="halo"')
      if (!front)
        jewel +=
          (own
            ? lineText(own.name, cx, cy - 15, 184, 25, 600, '#102D46', 'Unbounded')
            : `<image href="${$('logo').src}" x="${cx - 89}" y="${cy - 33}" width="178" height="37"/>`) +
          word(own ? 'Walk through' : 'Explore all five', cx - 10, cy + 35, 19, 'middle', '#193951', 'Hanken', 640) +
          glyph('chevron-right', cx + 66, cy + 35, 18, '#193951')
      else
        jewel +=
          word(walk + 1 + ' / ' + T, cx, cy - 58, 20, 'middle', '#31475C', 'Hanken', 700) +
          lineText(label(front), cx, cy - 13, 185, 24, 600, '#102D46', 'Unbounded') +
          word(walk === lastArea ? 'Finish' : 'Next', cx - 8, cy + 41, 21, 'middle', '#16364B', 'Hanken', 650) +
          glyph('chevron-right', cx + 38, cy + 41, 19, '#16364B')
      nodes += action('play', front ? 'Next step' : own ? 'Walk through ' + own.name : 'Walk through all five areas', jewel, 'cycle-core')
      for (let i = 0; i < T; i++) {
        const id = roots()[i],
          a = -Math.PI / 2 + (i * TAU) / T + offset,
          [x, y] = pos(a),
          b = a + TAU / T,
          next = roots()[(i + 1) % T]
        const c = tint(id),
          tc = textcol(id),
          active = walk === i,
          showAll = walk < 0,
          sz = compact ? 113 : 108,
          orb = sz + 19
        shape[id] = { id, x, y, w: 2 * (orb + 25), h: 2 * (orb + 25), ox: 0, oy: 0 }
        const [ex, ey] = pos(b),
          [mx, my] = pos((a + b) / 2)
        const ang = (a + b) / 2 + Math.PI / 2
        const d = `M${x} ${y} A${rad} ${rad} 0 0 1 ${ex} ${ey}`
        const gid = 'cyclePath' + i
        wires += `<defs><linearGradient gradientUnits="userSpaceOnUse" x1="${x}" y1="${y}" x2="${ex}" y2="${ey}" id="${gid}"><stop stop-color="${c}"/><stop offset="1" stop-color="${tint(next)}"/></linearGradient></defs>`
        let wire = path(d, c, active ? 21 : 13, active ? 0.22 : 0.08) + path(d, 'url(#' + gid + ')', active ? 5 : 3.7, 0.9)
        if (prefs.glow)
          wire += `<path d="${d}" pathLength="200" class="circulating" fill="none" stroke-linecap="round" stroke="${night ? ink : c}" stroke-opacity=".82" stroke-width="4.4" stroke-dasharray="1.2 98.8"/>`
        wire +=
          `<path stroke="transparent" stroke-width="42" fill="none" d="${d}"/>` +
          dot(mx, my, compact ? 26 : 20, bg, `class="tile" stroke="${c}" stroke-width="2"`) +
          arrow(mx + 5 * Math.cos(ang), my + 5 * Math.sin(ang), ang, c, compact ? 11 : 9)
        if (T > 1) wires += action((own ? 'read:' + next : 'pair:' + id + '-' + next), label(id) + ' to ' + label(next), wire, 'cycle-path')
        edges.push([id, next])
        const fill = mix(c, surface, night ? 0.89 : 0.948)
        let body = dot(
          x,
          y,
          orb,
          mix(c, bg, night ? 0.95 : 0.97),
          `stroke="${c}" stroke-opacity=".44" stroke-dasharray="3 5" stroke-width="1.8"`,
        )
        body += `<defs><radialGradient id="lens${i}" cx=".35" cy=".21" r=".95"><stop stop-color="${surface}"/><stop offset=".68" stop-color="${fill}"/><stop offset="1" stop-color="${mix(c, surface, night ? 0.73 : 0.85)}"/></radialGradient></defs>`
        body += dot(
          x,
          y,
          sz,
          'url(#lens' + i + ')',
          `class="tile" stroke="${c}" stroke-width="${active ? 4 : 2}" filter="url(#shadow)"`,
        )
        body += dot(x, y, sz - 5, 'none', `stroke="${c}" stroke-opacity=".2" stroke-width="1.2"`)
        body +=
          dot(x, y - sz, 18, surface, `stroke="${c}" stroke-width="1.8"`) +
          word('0' + (i + 1), x, y - sz, 16, 'middle', tc, 'Hanken', 710)
        body +=
          dot(x, y - (compact ? 37 : 60), compact ? 32 : 23, mix(c, surface, night ? 0.72 : 0.8)) +
          glyph(own ? get(id).icon : orbitIcons[id], x, y - (compact ? 37 : 60), compact ? 38 : 28, tc)
        body += lineText(label(id), x, y + (compact ? 20 : -13), sz * 1.75, (compact ? 33 : 24.5) * ls, 590, ink, 'Unbounded')
        if (!compact) body += lineText(get(id).story, x, y + 35, 177, 19.6 * ls, 570, sub, 'Hanken', 'middle', 1.16)
        body += glyph('arrow-up-right', x, y + (compact ? 71 : 80), compact ? 29 : 18, tc)
        let petals = ''
        for (const sign of [-1, 1]) {
          const sid = id + (sign < 0 ? 'L' : 'R'),
            ax = x + sign * 0.79 * orb,
            ay = y + 0.613 * orb
          const caption = label(sign < 0 ? 'left' : 'right') + ' · ' + label(sid)
          petals += action(
            'orbit:' + sid,
            caption,
            dot(ax, ay, compact ? 33 : 25, surface, `class="tile" stroke="${c}" stroke-width="2"`) +
              glyph(sideIcon(sign), ax, ay, compact ? 34 : 24, tc),
            'cycle-role',
          )
        }
        nodes += '<g opacity="' + (active || showAll ? 1 : 0.79) + '">' + wrapNode(id, body, 'cycle-area') + petals + '</g>'
      }
      vw = 940
      vh = 886
    } else {
      const sides = (id) =>
        [id + 'L', id + 'R'].filter(
          (k) =>
            get(k) && (!scope || scope === id || (scope === 'left' && k.endsWith('L')) || (scope === 'right' && k.endsWith('R'))),
        )
      const showing = roots().filter((k) => !scope || scope === k || ['left', 'right'].includes(scope))
      outline = narrowTree()
      const units = (id) => (open.has(id) && has(id) ? get(id).children.reduce((sum, k) => sum + units(k), 0) : 1)
      let totalH = 0
      const du = 72
      const link = (id, d, sw) => {
        const a = onPath.has(id),
          c = tint(id)
        return `<g data-edge="${id}">` + path(d, c, a ? sw + 1.6 : sw, a ? 1 : 0.66) + '</g>'
      }
      function branch(id, sign, level, parent, box) {
        const n = get(id),
          { x, y, w, h } = box,
          c = tint(id),
          picked = trail === id,
          expanded = open.has(id),
          first = level === 1
        const inked = picked || (onPath.has(id) && first)
        const fill = mix(c, surface, night ? (inked ? 0.73 : first ? 0.84 : 0.98) : inked ? 0.76 : first ? 0.855 : 0.99)
        const edge = mix(c, surface, inked ? 0 : first ? 0.27 : 0.51)
        let text = `<rect class="tile" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${first ? 17 : 14}" stroke="${edge}" stroke-width="${picked ? 2.6 : 1.4}" fill="${fill}" ${n.vision ? 'stroke-dasharray="5 4"' : ''}/>`
        let s = first ? 18.5 : 18,
          wt = first ? 690 : has(id) ? 620 : 535
        const drawLabel = (xx, yy, ww, align) => lineText(n.name, xx, yy, ww, Math.min(21, s * ls), wt, ink, 'Hanken', align)
        if (outline) {
          if (first)
            text += word(label(id.endsWith('L') ? 'left' : 'right'), x - w / 2 + 18, y - 16, 13, 'start', textcol(id), 'Hanken', 660)
          text += drawLabel(x - w / 2 + 18, first ? y + 9 : y, w - (has(id) ? 65 : 35), 'start')
        } else text += drawLabel(x - (has(id) ? sign * 15 : 0), y, w - (has(id) ? 54 : 25), 'middle')
        if (has(id)) {
          const cx = x + sign * (w / 2 - 22)
          text += dot(cx, y, 13.5, mix(c, surface, night ? 0.66 : 0.82)) + glyph(expanded ? 'minus' : 'plus', cx, y, 17, textcol(id))
        }
        nodes += wrapNode(id, text)
        edges.push([parent, id])
      }
      function plant(id, sign, level, top, parent) {
        const n = get(id),
          first = level === 1,
          w = first ? 217 : 230,
          h = first ? 58 : 56
        const baseX = sign * (288 + (level - 1) * 286),
          baseY = top + (units(id) * du) / 2
        const box = locate(id, baseX, baseY, w, h, parent),
          { x, y } = box,
          ex = x - (sign * w) / 2
        const parentBox = shape[parent],
          sx = parentBox.x + (sign * parentBox.w) / 2,
          sy = parentBox.y
        const bend = (ex - sx) * 0.5
        wires += link(id, `M${sx} ${sy} C${sx + bend} ${sy} ${ex - bend} ${y} ${ex} ${y}`, first ? 2.8 : 2.05)
        branch(id, sign, level, parent, box)
        if (open.has(id)) {
          let t = top
          for (let k of n.children) {
            plant(k, sign, level + 1, t, id)
            t += units(k) * du
          }
        }
      }
      function stack(id, level, parent) {
        const p = shape[parent],
          height = level === 1 ? 72 : 56
        const shift = Math.min(level, 8) * 19,
          w = fullW - shift
        const box = locate(id, shift + w / 2, totalH + height / 2, w, height, parent)
        const sx = p.x - p.w / 2 + 9,
          sy = p.y + p.h / 2,
          ex = box.x - w / 2
        wires += link(id, `M${sx} ${sy} V${box.y - 10} Q${sx} ${box.y} ${ex} ${box.y}`, 2)
        branch(id, 1, level, parent, box)
        totalH += height + 12
        if (open.has(id)) get(id).children.forEach((k) => stack(k, level + 1, id))
      }
      const fullW = Math.max(330, Math.min(600, board.clientWidth - 42))
      let last = null
      for (let id of showing) {
        const pairs = sides(id)
        if (outline) {
          locate(id, fullW / 2, totalH + 33, fullW, 66)
          nodes += mainNode(id)
          totalH += 80
          pairs.forEach((k) => stack(k, 1, id))
          totalH += 21
        } else {
          const high = Math.max(1.29, ...pairs.map(units)) * du,
            y = totalH + high / 2
          const b = locate(id, 0, y, 250, 72)
          if (last)
            wires += `<path d="M${last.x} ${last.y}L${b.x} ${b.y}" fill="none" stroke="${sub}" opacity=".26" stroke-dasharray="4 6" stroke-width="2"/>`
          last = b
          for (let side of pairs) plant(side, side.endsWith('L') ? -1 : 1, 1, y - (units(side) * du) / 2, id)
          nodes += mainNode(id)
          totalH += high + 17
        }
      }
      const ext = boundsOf(outline ? 7 : 19)
      if (!outline) {
        const startY = ext.y - 23
        for (let [id, sign] of [
          ['left', -1],
          ['right', 1],
        ])
          if (!['left', 'right'].includes(scope) || scope === id) {
            const f = fitText(label(id), 221, 18.4, 'Unbounded', 550)
            nodes += word(label(id), sign * 288, startY, f, 'middle', ink, 'Unbounded', 550)
          }
      }
      const hTop = outline ? 0 : 51
      bounds = { x: ext.x, y: ext.y - hTop, w: ext.w, h: ext.h + hTop }
      vw = bounds.w
      vh = bounds.h
    }
    if (!deep) {
      const ext = boundsOf(18)
      const x = Math.min(ext.x, 0),
        y = Math.min(ext.y, 0)
      bounds = { x, y, w: Math.max(ext.x + ext.w, vw) - x, h: Math.max(ext.y + ext.h, vh) - y }
    }
    if (!deep) {
      vw = bounds.w
      vh = bounds.h
    }
    if (!art || art.parentNode !== board) {
      board.innerHTML = '<svg class="mapart" xmlns="http://www.w3.org/2000/svg" aria-label="' + esc(own ? own.name : 'Frequency system map') + '"></svg>'
      art = board.firstChild
    }
    art.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${vw} ${vh}`)
    art.setAttribute('width', vw)
    art.setAttribute('height', vh)
    art.innerHTML = defs + wires + nodes
    board.classList.toggle('outline', outline)
    board.classList.toggle('dots', prefs.grid)
    board.classList.toggle('network-view', !!lit)
    board.classList.toggle('orbital', radial())
    art.setAttribute(
      'aria-label',
      radial()
        ? label(orbit) + ' circular mind map'
        : lit
          ? lit === 'all'
            ? 'Ten connections between five areas'
            : label(lit) + ' and its four connections'
          : own ? own.name : 'Frequency system map',
    )
    transform()
  }

  const nav = (id, icon, name, cls = '') => btn(id, icon, name, cls, `<span class="full">${name}</span>`)
  function storeView() {
    return { view, scope, orbit, zoom, dx, dy, walk, lit, priorCamera, trail, mapMode, level, more: [...more], open: [...open] }
  }
  function remember() {
    steps.push(storeView())
    if (steps.length > 32) steps.shift()
  }
  function restore(s) {
    closePanel()
    focusMode = false
    ;({ view, scope, orbit, zoom, dx, dy, walk, lit, priorCamera, trail, mapMode, level } = s)
    if (!get(trail)) trail = ''
    more = new Set(s.more)
    open = new Set(s.open.filter(get))
    render(true)
  }
  function trailUI() {
    const path = ancestors(trail).filter(get)
    if (!path.length) return ''
    return (
      '<div class="crumbline">' +
      path
        .map(
          (id) =>
            `<button title="${title(id)}" data-do="${id === trail ? 'read' : 'jump'}:${id}"><span>${esc(label(id))}</span>${id === trail ? ico('info', 15) : ''}</button>`,
        )
        .join(ico('chevron-right', 13)) +
      visit(trail, true) +
      '</div>'
    )
  }
  function orbitPick() {
    if (inApps()) return '<select id="orbitScope" aria-label="Overview group">'+['suite',...get('suite').children.filter(has)].map(k=>'<option value="'+k+'" '+(k===orbit?'selected':'')+'>'+title(k)+'</option>').join('')+'</select>'
    const variants = exchangeOrder.map((id) => {
      const options = [id, ...get(id).children.filter(has)]
      return (
        '<optgroup label="' +
        title(id) +
        '">' +
        options
          .map(
            (k) =>
              '<option value="' +
              k +
              '" ' +
              (k === orbit ? 'selected' : '') +
              '>' +
              (k === id ? title(id) : '↳ ' + title(k)) +
              '</option>',
          )
          .join('') +
        '</optgroup>'
      )
    })
    if (orbit && ancestors(orbit).length > 2) variants.unshift('<option selected value="' + orbit + '">' + title(orbit) + '</option>')
    if (own) variants.unshift('<option value="whole" ' + (orbit === 'whole' ? 'selected' : '') + '>' + title('whole') + '</option>')
    return '<select id="orbitScope" aria-label="Center the map on">' + variants.join('') + '</select>'
  }
  function orbitDefault(id) {
    return new Set(roots().includes(id) ? [id, ...ringOrder(id)] : [id])
  }
  function openOrbit(id, expanded = []) {
    if (!get(id)) return
    if (!has(id) && get(id).parent) id = get(id).parent
    if (!has(id)) return
    closePanel()
    stopOrbitMotion()
    remember()
    if (view !== 'index' && !lit) camCache[view] = storeView()
    view = 'index'
    orbit = id
    scope = root(id)
    focusMode = false
    lit = ''
    priorCamera = null
    trail = orbit
    walk = -1
    open = orbitDefault(id)
    for (const key of expanded) if (has(key)) open.add(key)
    render()
  }
  function orbitTarget() {
    if (lit && lit !== 'all') return lit
    if (orbit) return orbit
    if (view === 'flows' && walk >= 0) return roots()[walk]
    if (trail && get(trail) && !primary(trail)) return has(trail) ? trail : get(trail).parent
    if (roots().includes(scope) && view === 'index') return scope
    return own ? 'whole' : 'circles'
  }
  function radialNode(id) {
    if (id === orbit) {
      if (roots().includes(id)) light(id)
      readNode(id)
      return
    }
    if ((orbit==='suite' || orbit === 'whole' || roots().includes(orbit)) && (get(id).parent === orbit || shape[id]?.mini) && has(id)) {
      openOrbit(id)
      return
    }
    trail = id
    if (!has(id)) {
      toolbar()
      draw()
      readNode(id)
      return
    }
    remember()
    const old = shape,
      expanding = !open.has(id)
    if (expanding) open.add(id)
    else open.delete(id)
    toolbar()
    rotateIntoPlace(old, true)
    if (expanding && scale < 0.76) {
      const hw = $('board').clientWidth,
        hh = $('board').clientHeight
      const bb = [id, ...get(id).children].map((k) => shape[k]).filter(Boolean)
      const left = Math.min(...bb.map((p) => p.x - p.w / 2)),
        right = Math.max(...bb.map((p) => p.x + p.w / 2))
      const up = Math.min(...bb.map((p) => p.y - p.h / 2)),
        down = Math.max(...bb.map((p) => p.y + p.h / 2))
      const X = (left + right) * 0.5,
        Y = (up + down) * 0.5
      const target = Math.max(scale, Math.min(1, (hw - 44) / (right - left), (hh - 146) / (down - up)))
      if (target > scale * 1.1) focusOn(id, target, [(shape[id].x - X) * target, (shape[id].y - Y) * target])
    }
  }
  function toolbar() {
    let tree = view === 'index',
      cycle = view === 'flows',
      id = roots()[walk]
    const dropdown = `<select id="scope" aria-label="Focus on an area">${['', 'left', 'right', ...roots()].map((v) => `<option value="${v}" ${scope === v ? 'selected' : ''}>${v ? title(v) : 'All areas'}</option>`).join('')}</select>`
    const back = inApps() ? (orbit==='suite' ? '' : btn('orbit:suite','chevron-left','All groups')) : btn('back', 'chevron-left', 'Back one step')
    const layerTabs =
      '<div class="navgroup layers" aria-label="Exchange detail">' +
      ['Overview', 'Actions', own ? 'Steps' : 'Connections']
        .map((s, i) => `<button data-do="level:${i}" aria-pressed="${(more.size === exchangeOrder.length ? 2 : level) === i}">${s}</button>`)
        .join('') +
      '</div>'
    const left = radial()
      ? `<div class="navgroup orbit-pick">${back}${orbitPick()}</div>`
      : tree
        ? `<div class="navgroup">${back}${dropdown}</div>`
        : cycle
          ? `<div class="navgroup">${btn('prev', 'chevron-left', 'Previous step')}<button data-do="play">${walk === -1 ? 'Walk through' : 'Step ' + (walk + 1) + ' of ' + exchangeOrder.length}</button>${btn('next', 'chevron-right', 'Next step')}</div>`
          : layerTabs
    const controls = focusMode
      ? nav('capture', 'file-text', 'Map your notes')
      : lit
      ? ''
      : radial()
        ? `${nav('orbit:' + root(orbit), 'orbit', label(root(orbit)), orbit === root(orbit) ? 'hideOrbit' : '')}${nav('light:' + root(orbit), 'network', 'Links')}${nav('expand', 'expand', 'Expand all')}${nav('collapse', 'shrink', 'Collapse')}<i></i>`
        : tree
          ? `${nav('orbit:' + orbitTarget(), 'orbit', 'Orbit')}${btn('layout', narrowTree() ? 'git-fork' : 'list-tree', narrowTree() ? 'Show branching map' : 'Show list')}<i></i>${nav('expand', 'expand', 'Expand all')}${nav('collapse', 'shrink', 'Collapse')}<i></i>`
          : `${nav('light:all', 'network', 'All links', 'netAll')}<i></i>`
    const syTools = inApps() && !focusMode ? nav('routes','route','Workflows') + nav('capacity','fq-chart','Plans') + '<i></i>' : controls
    const right = `<div class="navgroup app-tools">${syTools}${nav('edit', 'pencil', 'Edit', focusMode ? 'active' : '')}${btn('arrange', 'rotate-ccw', 'Reset layout')}</div>`
    const netNav = lit
      ? `<div class="navgroup networkTools">${nav('unlight', 'chevron-left', linkViewName())}<i></i>${nav('light:all', 'network', 'All links', lit === 'all' ? 'active' : '')}${lit === 'all' ? '' : nav('read:' + lit, 'info', 'Details') + nav('orbit:' + lit, 'orbit', 'Orbit')}</div>`
      : ''
    $('bar').innerHTML = (lit ? netNav : left) + right
    $('bar').style.justifyContent = left ? 'space-between' : 'flex-end'
    const countText = inApps() && orbit==='suite' ? 'All areas' : radial()
      ? count(orbit) + 1 + ' nodes'
      : lit
        ? lit === 'all'
          ? '10 connections'
          : '4 connections'
        : tree
          ? `${scope && roots().includes(scope) ? count(scope) + 1 : all().length} nodes`
          : all().length + ' nodes'
    const help = inApps() && !focusMode ? (orbit==='suite' ? 'Choose a group to explore or drag to reorder' : 'Select a tool for features, access and workflows') : focusMode
      ? 'Select a node to edit or add a branch'
      : radial()
        ? roots().includes(orbit)
          ? 'Select a role to center it  ·  Drag around the ring to reorder'
          : 'Drag around the center to reorder  ·  Click to expand'
        : lit
          ? lit === 'all'
            ? 'Select an area to light its links  ·  Select a line to read it'
            : 'Choose a new center  ·  Select a line to see both directions'
          : cycle
            ? walk < 0
              ? 'Select an area or a role to explore  ·  Drag to rotate'
              : get(id).story
            : tree
              ? own ? 'Click to expand  ·  Drag to move' : 'Click to expand  ·  Drag to move  ·  Double-click to edit'
              : more.size
                ? 'Use the arrows to switch examples  ·  Select a step for details'
                : own ? 'Select an area to look inside  ·  Use + for its steps' : 'Select an area to light its links  ·  Use + for examples'
    $('foot').innerHTML =
      `<div class="inline" style="gap:5px">${btn('browse', 'list-tree', 'Browse all sections', 'metabutton', `<span>Browse · ${countText}</span>`)}<div class="navgroup" ${!historyBack.length && !historyNext.length ? 'hidden' : ''}>${btn('undo', 'undo-2', 'Undo')}${btn('redo', 'redo-2', 'Redo')}</div></div><div class="hint">${!lit && tree && trail && get(trail) && !focusMode && (!radial() || trail !== orbit) ? trailUI() : ico(focusMode ? 'pencil' : cycle ? 'orbit' : 'mouse-pointer-2', 16) + esc(help)}</div>
 <div class="zoomset">${btn('zoom:-1', 'minus', 'Zoom out')}<button class="pct" data-do="fit" title="Fit the full map">100%</button>${btn('zoom:1', 'plus', 'Zoom in')}<i></i>${btn('fit', 'scan', 'Fit map (0)')}</div>`
    const prevBtn = $('foot').querySelector('[data-do=undo]'),
      nextBtn = $('foot').querySelector('[data-do=redo]')
    prevBtn.disabled = !historyBack.length
    nextBtn.disabled = !historyNext.length
    if ($('orbitScope')) $('orbitScope').onchange = (e) => openOrbit(e.target.value)
    if ($('scope')) $('scope').onchange = (e) => toTree(e.target.value)
  }
  function render(keep = false) {
    stopOrbitMotion()
    ringDrag = null
    if (orbit && !get(orbit)) orbit = ''
    main.classList.toggle('ringed', radial())
    main.classList.toggle('suite-active', inApps())
    theme()
    headerUI()
    main.innerHTML = `<div id="bar" class="toolrow"></div><section id="board" aria-label="Interactive mind map"></section><div class="bottom" id="foot"></div>`
    if (!keep) {
      zoom = 1
      dx = 0
      dy = 0
    }
    if (view === 'flows' && !lit) {
      const legend = document.createElement('aside')
      legend.className = 'story-key'
      legend.innerHTML =
        '<p>' +
        ico(sideIcon(-1), 19) +
        '<strong>' +
        title('left') +
        '</strong></p><p>' +
        ico(sideIcon(1), 19) +
        '<strong>' +
        title('right') +
        '</strong></p>'
      main.appendChild?.(legend)
    }
    toolbar()
    bindBoard()
    draw()
    if (!keep) frame()
  }
  function frame() {
    const board = $('board')
    if (!art || !board.clientWidth) return
    zoom = 1
    dx = dy = 0
    transform()
    const w = board.clientWidth,
      h = board.clientHeight
    if (radial()) return
    // A Space's map opens whole. Frequency's own opens at a reading size and scrolls.
    if (own && multi && !more.size && !isMobile()) return
    if (!lit && (outline || multi || (view === 'index' && scale < 0.72))) {
      const ideal = outline ? Math.min(1.16, (w - 26) / vw) : multi ? Math.min((w - 26) / vw, more.size ? 1.08 : 0.8) : 0.83
      if (scale < ideal || outline) {
        zoom = ideal / (scale / zoom)
        dy = Math.max(0, (vh * ideal - h) / 2 + (w < 710 ? 62 : 78))
        transform()
        if (view === 'index' && !outline && shape[trail]) focusOn(trail, ideal)
      }
    }
  }
  function toTree(id = '', find = false) {
    // The whole map has no branch of its own in the tree.
    if (own && id === 'whole') id = ''
    if (view !== 'index') camCache[view] = storeView()
    remember()
    lit = ''
    priorCamera = null
    orbit = ''
    view = 'index'
    walk = -1
    focusMode = false
    scope = id ? root(id) : ''
    open = new Set()
    trail = roots().includes(scope) ? id : ''
    if (roots().includes(scope)) {
      open.add(scope + 'L')
      open.add(scope + 'R')
      if (id !== scope) for (let k of ancestors(id).slice(1, -1)) open.add(k)
    } else if (!scope && !isMobile()) {
      for (const id of own ? roots() : ['programs']) open.add(id + 'L').add(id + 'R')
    }
    closePanel()
    render()
    if ((find || id !== scope) && id !== scope) focusOn(id, outline ? Math.min(scale, 1) : 1.04)
  }
  function jump(id) {
    if (!shape[id]) return toTree(id, true)
    remember()
    trail = id
    toolbar()
    draw()
    focusOn(id, outline ? scale : 1)
  }
  function at(id) {
    const n = shape[id]
    return n ? [(n.x - bounds.x - vw / 2) * scale + dx, (n.y - bounds.y - vh / 2) * scale + dy] : [0, 0]
  }
  function glide(id, old) {
    if (!art?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const a = at(id),
      d = old[1] - a[1]
    if (Math.abs(d) < 4 || Math.abs(d) > 300) return
    art.animate([{ translate: '0 ' + d + 'px' }, { translate: '0 0' }], { duration: 235, easing: 'cubic-bezier(.2,.65,.3,1)' })
  }
  function flipRow(id) {
    const prev = at(id),
      b = $('board'),
      h = b.clientHeight,
      w = b.clientWidth
    remember()
    if (more.has(id)) more.delete(id)
    else more.add(id)
    if ((level === 2 && more.size !== 5) || (level === 0 && more.size)) level = 1
    if (more.size === exchangeOrder.length) level = 2
    toolbar()
    draw()
    frame()
    if (more.size) {
      const mobile = compact || w < 825,
        desired = Math.min((w - 24) / vw, 1.19)
      const y = more.has(id) ? Math.min(prev[1], h / 2 - (mobile ? 520 : 294) * desired - 75) : prev[1]
      focusOn(id, desired, [0, Math.max(-h / 2 + (mobile ? 105 : 130), y)])
    }
    glide(id, prev)
  }
  function transform() {
    const board = $('board')
    if (!board || !art) return
    const width = board.clientWidth,
      height = board.clientHeight
    let safeW = width - (compact ? 16 : 47),
      safeH = height - (compact ? 111 : 132)
    if (radial()) {
      safeW = width - (width < 700 ? 8 : 38)
      safeH = height - (width < 700 ? 103 : 135)
    }
    if (!lit && !multi && !compact && view === 'map' && width > 860 && width / height < 2.5) safeH = height - 93
    const fit = Math.min(safeW / vw, safeH / vh, compact ? 1.3 : 1.48)
    scale = zoom * Math.max(0.012, fit)
    const reading = outline || multi
    main.classList.toggle('scrolling', vh * scale > height - (width <= 710 ? 100 : 121))
    const xlim = reading ? Math.max(0, (vw * scale - width) / 2 + 14) : (width + vw * scale) * 0.51,
      ylim = reading ? Math.max(0, (vh * scale - height) / 2 + (width <= 710 ? 65 : 79)) : (height + vh * scale) * 0.5
    dx = Math.min(xlim, Math.max(-xlim, dx))
    dy = Math.min(ylim, Math.max(-ylim, dy))
    art.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(${scale})`
    main.querySelector('.pct').textContent = Math.round((outline || multi || view === 'index' ? scale : zoom) * 100) + '%'
  }
  function focusOn(id, target, where) {
    if (!shape[id]) return
    zoom = target / (scale / zoom)
    let a = shape[id]
    dx = (where?.[0] || 0) - (a.x - bounds.x - vw / 2) * target
    dy = (where?.[1] || 0) - (a.y - bounds.y - vh / 2) * target
    transform()
  }
  function magnify(amount, x = 0, y = 0) {
    const old = zoom
    zoom = Math.max(0.4, Math.min(Math.max(4, 3.4 / (scale / zoom)), zoom * amount))
    dx = x + ((dx - x) * zoom) / old
    dy = y + ((dy - y) * zoom) / old
    transform()
  }
  function toggle(id) {
    const old = at(id),
      unit = scale
    remember()
    if (open.has(id)) open.delete(id)
    else open.add(id)
    trail = id
    toolbar()
    draw()
    const w = $('board').clientWidth,
      h = $('board').clientHeight
    if (outline) {
      focusOn(id, unit, [old[0], Math.max(-h / 2 + 110, Math.min(h / 2 - 200, old[1]))])
    } else {
      const fit = scale / zoom
      if (fit > 0.81 && unit < 1.35 && Math.abs(dx) < w * 0.24) {
        zoom = 1
        dx = dy = 0
        transform()
      } else {
        const sign = ancestors(id)[1]?.endsWith('L') ? -1 : 1
        const target = Math.max(0.9, Math.min(unit, 1.35))
        if (open.has(id)) {
          old[0] = sign * Math.min(sign * old[0], w / 2 - 432 * target)
          old[1] = Math.max(-(h / 2 - 105), Math.min(h / 2 - 105, old[1]))
          const limit = Math.max(0, h / 2 - 86 - get(id).children.length * 36 * target)
          old[1] = Math.max(-limit, Math.min(limit, old[1]))
        }
        focusOn(id, target, old)
      }
    }
    glide(id, old)
  }
  function nodeClick(id) {
    if (focusMode) {
      editor(id)
      return
    }
    if (radial()) {
      radialNode(id)
      return
    }
    if (roots().includes(id)) {
      if (lit === id) unlight()
      else {
        light(id)
        if (view === 'flows') readNode(id)
      }
      return
    }
    if (roots().includes(get(id)?.parent) && has(id) && view !== 'index') {
      openOrbit(id)
      return
    }
    if (view !== 'index') {
      toTree(id)
      return
    }
    if (primary(id) || !has(id)) {
      trail = id
      draw()
      toolbar()
      transform()
      readNode(id)
      return
    }
    toggle(id)
  }
  let clickTimer
  function bindBoard() {
    const a = $('board'),
      fingers = new Map()
    let moved = false,
      span = 0,
      current = null,
      before,
      origin,
      oldXY,
      unit,
      anchor
    a.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        if (
          !lit &&
          !radial() &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          (outline || multi || (view === 'index' && vh * scale > a.clientHeight))
        ) {
          dy -= e.deltaY
          dx -= e.deltaX
          transform()
          return
        }
        const rect = a.getBoundingClientRect()
        magnify(
          Math.exp(-e.deltaY * (e.ctrlKey ? 0.009 : 0.0019)),
          e.clientX - rect.left - rect.width / 2,
          e.clientY - rect.top - rect.height / 2,
        )
      },
      { passive: false },
    )
    a.onpointerdown = (e) => {
      if (e.button !== 0 || e.target.closest('a[href]')) return
      const id = e.target.closest('[data-id]')?.dataset.id
      fingers.set(e.pointerId, [e.clientX, e.clientY])
      moved = fingers.size > 1
      span = 0
      current = fingers.size === 1 ? id : null
      origin = [e.clientX, e.clientY]
      if (radial() && fingers.size === 1 && current) startRingDrag(current)
      if (!lit && view === 'flows' && current && fingers.size === 1) {
        const pt = shape[current]
        cycleSpin = { base: prefs.cycleTurn || 0, turn: prefs.cycleTurn || 0, x: pt.x - 470, y: pt.y - 475 }
      } else cycleSpin = null
      if (fingers.size > 1 && ringDrag) {
        ringDrag = null
        draw()
      }
      if (current) {
        oldXY = prefs.pos[posKey()][id] || [0, 0]
        unit = scale
        before = snapshot()
        anchor = [(shape[id].x - bounds.x - vw / 2) * scale + dx, (shape[id].y - bounds.y - vh / 2) * scale + dy]
      }
      if (current) a.setPointerCapture(e.pointerId)
    }
    a.onpointermove = (e) => {
      if (!fingers.has(e.pointerId)) return
      const [x, y] = fingers.get(e.pointerId)
      if (!moved && Math.hypot(e.clientX - x, e.clientY - y) < 5) return
      clearTimeout(clickTimer)
      moved = true
      a.classList.add('drag')
      a.setPointerCapture(e.pointerId)
      fingers.set(e.pointerId, [e.clientX, e.clientY])
      if (fingers.size === 2) {
        let [p, q] = fingers.values(),
          dist = Math.hypot(p[0] - q[0], p[1] - q[1])
        if (span) magnify(dist / span)
        span = dist
      } else if (current) {
        const ddx = e.clientX - origin[0],
          ddy = e.clientY - origin[1]
        if (radial()) {
          if (current === orbit) {
            dx += e.clientX - x
            dy += e.clientY - y
            transform()
          } else moveInRing(ddx / unit, ddy / unit)
          return
        }
        if (cycleSpin) {
          const { base, x, y } = cycleSpin
          cycleSpin.turn = base + angleGap(Math.atan2(y + ddy / unit, x + ddx / unit), Math.atan2(y, x))
          draw()
          return
        }
        prefs.pos[posKey()][current] = [Math.round(oldXY[0] + ddx / unit), Math.round(oldXY[1] + ddy / unit)]
        draw()
        focusOn(current, unit, [anchor[0] + ddx, anchor[1] + ddy])
      } else {
        dx += e.clientX - x
        dy += e.clientY - y
        transform()
      }
    }
    a.onpointerup = a.onpointercancel = (e) => {
      const id = current
      current = null
      fingers.delete(e.pointerId)
      if (fingers.size) return
      a.classList.remove('drag')
      if (cycleSpin) {
        const temp = cycleSpin
        cycleSpin = null
        if (moved || e.type === 'pointercancel') {
          if (e.type === 'pointerup') {
            mark(before)
            prefs.cycleTurn = temp.turn
            save()
          }
          toolbar()
          draw()
          return
        }
      }
      if (radial() && id) {
        if (moved || e.type === 'pointercancel') {
          endRingDrag(before, e.type === 'pointerup')
          return
        }
        ringDrag = null
      }
      if (id && moved) {
        mark(before)
        save()
        toolbar()
        transform()
      } else if (id && e.type === 'pointerup') {
        let now = Date.now()
        clearTimeout(clickTimer)
        if (focusMode || (id === lastTap && now - tapTime < 310)) {
          editor(id)
          lastTap = ''
        } else {
          lastTap = id
          tapTime = now
          clickTimer = setTimeout(() => {
            lastTap = ''
            nodeClick(id)
          }, 235)
        }
      }
    }
    a.addEventListener(
      'click',
      (e) => {
        if (e.detail && (moved || e.target.closest('[data-id]'))) e.stopPropagation()
      },
      true,
    )
    function hover(g, id) {
      if (!lit && view === 'index' && a.querySelectorAll) {
        const path = id ? ancestors(id) : []
        for (let el of a.querySelectorAll('[data-edge]')) el.classList.toggle('trace', path.includes(el.dataset.edge))
        for (let el of a.querySelectorAll('[data-id]')) el.classList.toggle('trace', path.includes(el.dataset.id))
      }
      a.querySelectorAll('[data-grp]').forEach((k) => k.classList.toggle('muted', g != null && k.dataset.grp !== g))
    }
    function keylight(id, link) {
      if (!lit) return
      for (let g of a.querySelectorAll('[data-pair]')) {
        const k = g.dataset.pair
        const hit = link ? k === link : id ? k.split('-').includes(id) : false
        g.classList.toggle('raised', hit)
        g.classList.toggle('recessed', !!(link || id) && !hit)
      }
    }
    a.onpointerover = (e) => {
      if (e.pointerType !== 'touch' && !fingers.size) {
        const id = e.target.closest('[data-id]')?.dataset.id
        if (lit) keylight(id, e.target.closest('[data-pair]')?.dataset.pair)
        else hover(e.target.closest('[data-grp]')?.dataset.grp, id)
      }
    }
    a.onpointerleave = () => {
      if (lit) keylight()
      else hover(null)
    }
  }

  function show(type, caption, html) {
    if (panel.hidden) previous = document.activeElement
    shade.hidden = false
    panel.hidden = false
    panel.className = type
    panel.setAttribute('aria-label', caption)
    panel.innerHTML =
      type === 'search' ? html : `<div class="head"><h2>${esc(caption)}</h2>${btn('close', 'x', 'Close')}</div>` + html
    panel.scrollTop = 0
    panel.querySelector('input,button')?.focus({ preventScroll: true })
  }
  function closePanel() {
    panel.hidden = shade.hidden = true
    panel.innerHTML = ''
    if (previous?.isConnected) previous.focus({ preventScroll: true })
  }
  shade.onclick = closePanel
  const entry = (act, name, desc, ic, col) =>
    `<button class="entry" data-do="${act}">${ic ? ico(ic, 21) : `<i class="dot" style="background:${col || 'var(--ring)'}"></i>`}<span>${esc(name)}${desc ? `<small>${esc(desc)}</small>` : ''}</span>${ico('chevron-right', 16)}</button>`
  const refUrl = (s) =>
    s.startsWith('#')
      ? 'https://github.com/hellofrequencylab/frequency-web/blob/777aafad0d192f7be71261ee091951c724b44316/' + s.slice(1)
      : 'https://frequencylocal.com/help/' + s
  function about() {
    /*own:*/show(
      'about',
      'Frequency',
      `<div class="kicker">One network, two roles</div><p>Join a Circle on Tuesday. Host your own on Saturday. The same person can be a member and a creator.</p>
 ${diagram('circles')}
 <p>Circles bring people together. Events give them a time to meet. Programs give them something to practice. The Market connects buyers and sellers. Spaces let creators manage the work and invite people back.</p>
 <h3>Orbit</h3><p class="small">Drag a branch around the center. Neighbors shift to make room. Release to snap it into the gap. Click to reveal a branch, or double-click to edit. Tree keeps your freeform layout.</p>
 <h3>Explore the map</h3>
 ${entry('home', 'Exchange', 'Explore both sides of all five areas.', 'waypoints')}${entry('view:flows', 'Cycle', 'One possible trip through all five.', 'orbit')}${entry('view:index', 'Tree', 'Expand a branch or see the full structure.', 'git-fork')}${entry('orbit:spacesR', label('spacesR'), 'Arrange branches around a central node.', 'orbit')}
 <hr><p class="small">Select any of the five areas to light up its four connections. Select a line to read both directions. All links shows all ten pairs. Click the center or press Escape to return. Use + to open a row of examples. Use the arrows beside the example to see other paths. Select a step to read more. Drag the background to pan. Scroll long maps, pinch to zoom or use the zoom controls. Double-click a label or use Edit to rename it, add a child or move it to another parent.</p>
 <p class="small">Dotted borders and dashed links mark proposed ideas. A Space may need the right plan, permissions or rollout access. The map includes both existing features and ideas from the sketch.</p>
 <h3>Source notes</h3><p class="small">Daniel’s sketch and brief, Frequency Local’s help guides, the Space tool catalog and the house Program registry. Repository snapshot of December 18, 2026.</p>
 ${[
   ['#lib/programs/house-programs.ts', 'House Programs'],
   ['#lib/admin/modules/space-modules.ts', 'Space tools'],
   ['sharing/build-a-journey', 'Journey eligibility'],
   ['spaces/plans-and-pricing', 'Membership and selling'],
 ]
   .map(
     ([s, t]) =>
       `<a class="source" target="_blank" rel="noopener noreferrer" href="${refUrl(s)}">${esc(t)} ${ico('external-link', 14)}</a>`,
   )
   .join('')}
 <p class="small">Edits stay in this browser when local storage is available. Export a copy to keep or share your version.</p>`,
    )
    /*:own*/
  }
  function search() {
    show(
      'search',
      'Search the map',
      `<div class="searchbox">${ico('search', 22)}<input type="text" id="query" aria-label="Search the map" placeholder="Search the map" autocomplete="off">${btn('close', 'x', 'Close search')}</div><hr><div id="results"></div>`,
    )
    let pos = 0
    const q = $('query')
    function results() {
      const txt = q.value.trim().toLowerCase(),
        words = txt.split(/\s+/)
      const matches = txt
        ? all()
            .filter((n) => words.every((w) => (n.name + ' ' + n.desc + ' ' + (itemMeta[n.id]?.features||[]).join(' ')).toLowerCase().includes(w)))
            .sort((a, b) => Number(b.name.toLowerCase().includes(txt)) - Number(a.name.toLowerCase().includes(txt)))
        : roots().map(get)
      $('results').innerHTML =
        `<div class="kicker">${txt ? matches.length + ' matches' : 'Feature areas'}</div>` +
        matches
          .map((n) => entry('find:' + n.id, n.name, ancestors(n.id).slice(0, -1).map(label).join('  /  ') || n.desc, null, hue(n.id)))
          .join('') +
        (!matches.length ? '<p>Try a broader term, like Circle or booking.</p>' : '')
      pos = 0
      highlight()
    }
    function highlight() {
      let rows = panel.querySelectorAll('.entry')
      rows.forEach((r, i) => r.classList.toggle('sel', pos === i))
      rows[pos]?.scrollIntoView({ block: 'nearest' })
    }
    q.oninput = results
    q.onkeydown = (e) => {
      let rows = panel.querySelectorAll('.entry')
      if (e.key === 'Enter') rows[pos]?.click()
      if (['ArrowDown', 'ArrowUp'].includes(e.key) && rows.length) {
        e.preventDefault()
        pos = (pos + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
        highlight()
      }
    }
    results()
    q.focus()
  }
  const areaLinks = /*own:{}*/{
    events: [
      'discover/events',
      'Find nearby events',
      'getting-started/how-to-rsvp',
      'How to RSVP',
      'spaces/plan-your-calendar',
      'Plan your calendar',
    ],
    market: ['market', 'Browse the Market', 'connecting/marketplace', 'Using the marketplace', 'spaces/get-paid', 'Getting paid'],
    circles: [
      'discover/circles',
      'Find a Circle',
      'getting-started/what-is-a-circle',
      'What is a Circle?',
      'leading/circle-roles',
      'Circle roles',
    ],
    programs: [
      'discover/journeys',
      'Discover Journeys',
      'the-quest/your-journey',
      'The Quest',
      'sharing/build-a-journey',
      'Build a Journey',
    ],
    spaces: [
      'discover/spaces',
      'Discover Spaces',
      'spaces/your-website',
      'Create a website',
      'spaces/plans-and-pricing',
      'Plans and pricing',
    ],
  }/*:own*/
  // Keep all links on Frequency, including when a map is restored from local storage.
  function destination(id) {
    if (own) return { url: get(id)?.url || '', label: 'Open link' }
    if (catalog && (itemMeta[id]?.path || id==='suite' || id.startsWith('hub') && get(id)?.parent==='suite')) {
      return {url: catalog.links.library + (itemMeta[id]?.path || ''), label:itemMeta[id]?.path ? 'View in App library' : 'App library', library:true}
    }
    for (const key of ancestors(id).reverse()) {
      const n = get(key)
      if (/^\/[a-z0-9][a-z0-9/-]*$/i.test(n?.href)) {
        return { url: 'https://frequencylocal.com' + n.href, label: n.destination || label(key) }
      }
    }
    return { url: 'https://frequencylocal.com/discover', label: 'Discover' }
  }
  function visit(id, compact = false) {
    const d = destination(id)
    if (!d.url) return ''
    if (d.library) return `<a class="${compact ? 'quick-link' : 'source area-source'}" target="_top" href="${esc(d.url)}" aria-label="View ${title(id)} in App library">${compact ? '' : d.label}${ico('arrow-up-right', 17)}</a>`
    const text = esc('Open ' + d.label + ' in a new tab')
    return `<a class="${compact ? 'quick-link' : 'source area-source'}" target="_blank" rel="noopener noreferrer" href="${esc(d.url)}" aria-label="${text}" title="${text}">${compact ? '' : esc(d.label)}${ico('arrow-up-right', 17)}</a>`
  }
  function branchList(ids, depth = 0) {
    return ids
      .map((id) => {
        const node = get(id)
        const total = count(id)
        const nested = total > 0
        const control = nested ? 'branch:' : 'read:'
        const more = nested ? `<small>${total}</small>` : ''
        const details = nested ? btn('read:' + id, 'info', 'About ' + label(id), 'quick-link') : ''
        const children = nested
          ? `<div class="sub-list" ${depth > 0 ? '' : 'hidden'}>${branchList(node.children, depth - 1)}</div>`
          : ''
        return `<div class="branch-item" data-branch="${id}"><div class="branch-row">
        <button class="branch-name" data-do="${control + id}" ${nested ? 'aria-expanded="' + (depth > 0) + '"' : ''}>
        ${nested ? ico('chevron-right', 16) : '<i class="dot"></i>'}<span>${title(id)}${node.vision ? ' · Proposed' : ''}</span>${more}</button>
        ${details}${visit(id, true)}</div>${children}</div>`
      })
      .join('')
  }
  function browserList(ids, depth = 0) {
    return `<div class="directory">${ids.map((id) => `<section style="--branch:${hue(id)}">${branchList([id], depth)}</section>`).join('')}</div>`
  }
  function browse() {
    show(
      'reader',
      'Browse the map',
      `<p>Expand a branch to see what’s inside. Use the arrow to open its page or guide in a new tab.</p>
    ${nav('capture', 'file-text', 'Map your notes')}
    ${inApps()?browserList(['suite'])+'<h3>Core areas</h3>':''}${browserList(exchangeOrder)}<h3>People</h3>${browserList(['left', 'right'])}
    <div class="inline">${nav('about', 'info', 'About the map')}${nav('search', 'search', 'Search')}</div>`,
    )
  }
  function readArea(id) {
    const n = get(id),
      links = areaLinks[id]
    const external = (path, text) =>
      '<a class="source area-source" target="_blank" rel="noopener noreferrer" href="https://frequencylocal.com/' +
      path +
      '">' +
      esc(text) +
      ico('external-link', 15) +
      '</a>'
    const aside = (k, side) =>
      entry('orbit:' + k, label(side) + ' · ' + label(k), get(k).desc, side === 'left' ? 'users' : 'pen-tool')
    show(
      'reader',
      n.name,
      `
 <p class="lead">${esc(n.desc)}</p>
 <div class="inline"><button class="primary" data-do="orbit:${id}">${ico('orbit', 17)} Explore ${title(id)}</button>${nav('editnode:' + id, 'pencil', 'Edit')}${nav('capture:' + id, 'file-text', 'Map your notes')}</div>
 ${external(links[0], links[1])}
 ${get('hub'+id)?entry('orbit:hub'+id,'Apps & functions',label('hub'+id)+' · '+get('hub'+id).children.length+' entries','layers-3'):''}
 <h3>Inside ${title(id)} · ${count(id)}</h3>
 ${browserList(n.children, 1)}
 <h3>Explore in Orbit</h3>
 ${aside(id + 'L', 'left')}${aside(id + 'R', 'right')}
 <div class="row"><h3>Four connections</h3>${nav('light:' + id, 'network', 'Show all')}</div>
 ${exchangeOrder
   .filter((k) => k !== id)
   .map((k) => {
     const q = pairInfo(id, k)
     return entry('pair:' + id + '-' + k, label(k), (q.proposed ? 'Proposed · ' : '') + q.out, null, hue(k))
   })
   .join('')}
 <h3>Follow an example</h3>${routes[id].map(([name, path], i) => entry('example:' + id + '-' + i, name, path.length + ' steps', 'route')).join('')}
 <h3>Frequency guides</h3>${external('help/' + links[2], links[3])}${external('help/' + links[4], links[5])}
 <div class="inline">${nav('locate:' + id, 'git-fork', 'View in Tree')}${nav('view:flows', 'orbit', 'Cycle')}</div>`,
    )
  }
  function readNode(id) {
    if (roots().includes(id) && !own) return readArea(id)
    const n = get(id)
    if (!n) return
    const chain = ancestors(id)
    const crumbs = chain
      .slice(0, -1)
      .map((k) => `<button data-do="find:${k}"><span>${title(k)}</span></button>`)
      .join(ico('chevron-right', 13))
    const source = chain
      .slice()
      .reverse()
      .map((k) => get(k).source)
      .find(Boolean)
    let pathways = []
    for (let area of exchangeOrder)
      for (let [idx, p] of routes[area].entries())
        if (p[1].includes(id)) pathways.push(entry('example:' + area + '-' + idx, p[0], label(area), 'route'))
    show(
      'reader',
      n.name,
      `
 ${crumbs ? '<div class="breadcrumbs">' + crumbs + '</div>' : ''}
 ${n.vision ? '<div class="kicker">Proposed idea</div>' : ''}
 <p class="lead">${esc(n.desc || n.caption || '').replaceAll('\n', '<br>')}</p>
 ${catalogMore(id)}
 ${visit(id)}
 ${diagram(id)}
 <div class="inline">${nav('locate:' + id, 'git-fork', 'View in tree')}${nav('editnode:' + id, 'pencil', 'Edit')}${n.parent ? nav('capture:' + id, 'file-text', 'Map your notes') : ''}</div>
 ${has(id) ? nav('orbit:' + id, 'orbit', 'Center in Orbit') : ''}
 ${n.children.length ? '<h3>Explore</h3>' + browserList(n.children) : ''}
 ${
   n.links.filter(get).length
     ? '<h3>Connects to</h3>' +
       n.links
         .filter(get)
         .map((k) => entry('find:' + k, label(k), label(root(k)), null, hue(k)))
         .join('')
     : ''
 }
 ${pathways.length ? '<h3>Follow the connection</h3>' + pathways.join('') : ''}
 ${source && !source.startsWith('#') && refUrl(source) !== destination(id).url ? `<a class="source" target="_blank" rel="noopener noreferrer" href="${refUrl(source)}">${source.startsWith('#') ? 'Repository reference' : 'Related guide'}${ico('external-link', 15)}</a>` : ''}`,
    )
  }
  // Convert pasted text to a flat, ordered list of parent indexes. Preview and
  // commit use the same parser. No graph mutation until the user accepts it.
  function parseNotes(raw, split) {
    if (raw.length > 30000) return { error: 'Paste up to 30,000 characters at a time.' }
    const nodes = [], headings = [], parents = []
    const lines = raw.replace(/\r\n?/g, '\n').split('\n')
    for (const line of lines) {
      if (!line.trim()) continue
      const heading = line.trim().match(/^(#{1,6})\s+(.+)$/)
      const indent = line.match(/^\s*/)[0].replace(/\t/g, '    ').length
      const item = heading ? heading[2] : line.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/, '')
      if (heading) {
        parents.length = 0
        while (headings.length && headings.at(-1).level >= heading[1].length) headings.pop()
      } else {
        while (parents.length && parents.at(-1).indent >= indent) parents.pop()
      }
      const parent = parents.at(-1)?.index ?? headings.at(-1)?.index ?? -1
      const depth = parent < 0 ? 0 : nodes[parent].depth + 1
      if (depth >= 10) return { error: 'Keep your outline within ten levels or split it into two branches.' }
      const pieces = split && !heading ? item.split(/(?<=[.!?])\s+/u) : [item]
      for (const piece of pieces) {
        if (nodes.length >= 120) return { error: 'Split these notes into groups of up to 120 ideas.' }
        if (piece.length > 1700) return { error: 'One idea exceeds 1,700 characters. Split that line before adding it.' }
        // Keep the full text on long labels and avoid cutting surrogate pairs.
        const short = piece.slice(0, 59).replace(/[\uD800-\uDBFF]$/, '').trimEnd()
        const name = piece.length > 60 ? short + '…' : piece
        const index = nodes.length
        nodes.push({ parent, depth, name, desc: piece.length > 60 ? piece : '' })
        if (heading) headings.push({ level: heading[1].length, index })
      }
      if (!heading) parents.push({ indent, index: nodes.length - 1 })
    }
    return { nodes }
  }
  function capture(id) {
    const target = get(id)?.parent ? id : null
    const choices = roots().includes(id) ? get(id).children : exchangeOrder.flatMap((key) => get(key).children)
    const options = choices.map((k) => `<option value="${k}">${title(root(k))} / ${title(k)}</option>`).join('')
    show('editor', 'Map your notes', `
      <form id="notesForm">
        ${target ? '<div class="treepath">' + ancestors(id).map(title).join(' / ') + '</div>' :
          '<label class="field" for="notesParent">Add under</label><select id="notesParent" required><option value="">Choose a branch</option>' + options + '</select>'}
        <label class="field" for="notesTitle">Center of your map</label>
        <input id="notesTitle" type="text" maxlength="60" required placeholder="Neighborhood gathering">
        <label class="field" for="notesText">Paste your notes</label>
        <textarea id="notesText" rows="6" required aria-describedby="notesHelp" placeholder="Venue&#10;  Confirm capacity&#10;  Reserve tables&#10;Invitations&#10;  Ask local hosts"></textarea>
        <p class="small" id="notesHelp">Add one idea per line. Indent related ideas or use Markdown headings and lists.</p>
        <label class="row">Split sentences into separate ideas<input id="notesSplit" type="checkbox"></label>
        <h3 id="notesCount" aria-live="polite">Preview</h3>
        <div id="notesPreview"></div>
        <p class="small">Adds proposed ideas to this browser’s copy. Anyone using this browser profile may see them. You can undo the whole import in one step.</p>
        <button type="submit" id="notesApply" class="primary" disabled>${ico('orbit', 17)} Add and open in Orbit</button>
      </form>`)
    const titleInput = $('notesTitle'), notes = $('notesText'), form = $('notesForm')
    function preview() {
      const parent = target || $('notesParent').value
      const name = titleInput.value.trim()
      const { nodes, error } = parseNotes(notes.value, $('notesSplit').checked)
      const total = nodes?.length || 0
      $('notesCount').textContent = error || (total ? `Preview · ${total} ${total === 1 ? 'idea' : 'ideas'}` : 'Preview')
      $('notesPreview').innerHTML = total ? '<strong>' + esc(name || 'New branch') + '</strong>' +
        nodes.map((node) => `<div style="padding-inline-start:${(node.depth + 1) * 12}px">${ico('corner-down-right', 14)} ${esc(node.desc || node.name)}</div>`).join('') : ''
      const ready = !!(name && name.length <= 60 && total && get(parent)?.parent)
      $('notesApply').disabled = !ready
      return ready ? { parent, name, nodes } : null
    }
    form.oninput = preview
    form.onsubmit = (event) => {
      event.preventDefault()
      const draft = preview()
      if (!draft) return
      const ids = []
      const prefix = 'n' + Date.now().toString(36) + '_'
      let serial = 0
      function addNode(parent, name, desc) {
        let key
        do key = prefix + serial++
        while (get(key))
        data.nodes[key] = { id: key, name, desc, parent, vision: true, source: '', links: [], children: [] }
        get(parent).children.push(key)
        return key
      }
      mark({ camera: storeView(), content: snapshot() })
      const center = addNode(draft.parent, draft.name, '')
      for (const node of draft.nodes) {
        ids.push(addNode(node.parent < 0 ? center : ids[node.parent], node.name, node.desc))
      }
      openOrbit(center, ids.length <= 24 ? ids : [])
      msg('Added ' + draft.name + '. Undo removes this group.')
      save()
    }
    titleInput.focus()
  }
  function editor(id, add = false) {
    if (own) return readNode(id)
    const n = get(id)
    if (!n) return
    const chain = ancestors(id),
      locked = chain.length <= 2
    const source = chain
      .slice()
      .reverse()
      .map((i) => get(i).source)
      .find(Boolean)
    const color = hue(id)
    const parentOptions = () =>
      all()
        .filter((a) => a.parent && !ancestors(a.id).includes(id))
        .map(
          (a) =>
            `<option value="${a.id}" ${n.parent === a.id ? 'selected' : ''}>${esc(ancestors(a.id).map(label).join(' / '))}</option>`,
        )
        .join('')
    const inner = `<div class="treepath">${chain.map(title).join(' &nbsp; / &nbsp; ')}</div>
 ${!add ? diagram(id) : ''}
 <form id="editForm"><label class="field" for="name">Label</label><input id="name" type="text" maxlength="60" required value="${add ? '' : title(id)}" placeholder="New branch">
 <label for="note" class="field">Description</label><textarea id="note" rows="3" maxlength="1700" placeholder="What happens here?">${add ? '' : esc(n.desc)}</textarea>
 ${!add && n.caption != null ? `<label for="caption" class="field">Exchange caption</label><input id="caption" type="text" maxlength="62" value="${esc(n.caption)}">` : ''}
 ${!add && n.verb != null ? `<label for="verb" class="field">Connection step</label><input id="verb" type="text" maxlength="40" value="${esc(n.verb)}">` : ''}
 ${!add && n.story ? `<label for="story" class="field">Cycle caption</label><input id="story" type="text" maxlength="58" value="${esc(n.story)}">` : ''}
 ${add && roots().includes(id) ? `<label class="field" for="side">Add under</label><select id="side"><option value="${id}L">${title('left')} / ${title(id + 'L')}</option><option value="${id}R">${title('right')} / ${title(id + 'R')}</option></select>` : ''}
 ${!add && !locked ? `<label class="field" for="parent">Move under</label><select id="parent">${parentOptions()}</select>` : ''}
 ${add || !locked ? `<label class="row" style="margin-top:13px">Proposed idea<input type="checkbox" id="vision" ${!add && n.vision ? 'checked' : ''}></label>` : ''}
 <button type="submit" class="primary">${ico('check', 17)}${add ? 'Add branch' : 'Save changes'}</button></form>`
    show(
      'editor',
      add ? 'Add a branch' : n.vision ? 'Proposed idea' : 'Edit node',
      inner +
        (add
          ? ''
          : `
 <div class="inline" style="margin-top:6px">${!['left', 'right'].includes(id) ? nav('add:' + id, 'plus', 'Add branch') : ''}${nav('locate:' + id, 'git-fork', 'View in tree')}</div>
 ${!['left', 'right'].includes(id) ? nav('capture:' + id, 'file-text', 'Map your notes') : ''}
 ${has(id) ? nav('orbit:' + id, 'orbit', 'Center in Orbit') : ''}
 ${n.children.length ? '<h3>Branches</h3>' + n.children.map((k) => entry('editnode:' + k, label(k), null, null, color)).join('') : ''}
 ${
   n.links.filter(get).length
     ? '<h3>Connects to</h3>' +
       n.links
         .filter(get)
         .map((k) => entry('find:' + k, label(k), label(root(k)), null, hue(k)))
         .join('')
     : ''
 }
 ${source ? `<a class="source" target="_blank" rel="noopener noreferrer" href="${refUrl(source)}">${source.startsWith('#') ? 'Repository reference' : 'Related guide'}${ico('external-link', 15)}</a>` : ''}
 ${locked ? '' : `<hr><button class="remove" data-do="remove:${id}">${ico('trash-2', 16)}Remove branch</button>`}`),
    )
    if (add) $('name').focus()
    $('editForm').onsubmit = (e) => {
      e.preventDefault()
      const name = $('name').value.trim()
      if (!name) {
        $('name').focus()
        return
      }
      const parent = $('parent')?.value || n.parent,
        move = !add && parent !== n.parent
      const target = add ? 'n' + Date.now().toString(36) : id
      mark()
      if (add) {
        const branch = roots().includes(id) ? $('side').value : id
        get(branch).children.push(target)
        data.nodes[target] = { id: target, parent: branch, links: [], children: [], source: '' }
      }
      if (move) {
        get(n.parent).children = get(n.parent).children.filter((k) => k !== id)
        get(parent).children.push(id)
        n.parent = parent
        delete prefs.pos.index[id]
        delete prefs.pos.narrow[id]
      }
      Object.assign(get(target), { name, desc: $('note').value.trim(), vision: !!$('vision')?.checked })
      if (!add && n.caption != null && $('caption')) n.caption = $('caption').value.trim()
      if (!add && n.verb != null && $('verb')) n.verb = $('verb').value.trim()
      if ($('story')) n.story = $('story').value.trim() || n.story
      save()
      closePanel()
      focusMode = false
      if ((add || move) && radial() && ancestors(target).includes(orbit)) {
        ancestors(target)
          .slice(0, -1)
          .forEach((k) => open.add(k))
        trail = target
        render()
      } else if (add || move) toTree(target, true)
      else render(true)
      msg(add ? 'Branch added' : move ? 'Branch moved' : 'Changes saved')
    }
  }
  function remove(id, two) {
    if (ancestors(id).length <= 2) return
    if (!two) {
      let n = count(id)
      show(
        'confirm',
        'Remove branch?',
        `<p>Remove ${title(id)}${n ? ' and ' + n + ' nested nodes' : ''} from your copy?</p><div class="inline">${nav('editnode:' + id, 'undo-2', 'Keep')}${nav('confirm:' + id, 'trash-2', 'Remove', 'remove')}</div>`,
      )
      return
    }
    mark()
    let list = all()
        .filter((a) => ancestors(a.id).includes(id))
        .map((a) => a.id),
      p = get(get(id).parent)
    p.children = p.children.filter((k) => k !== id)
    list.forEach((k) => {
      delete data.nodes[k]
      open.delete(k)
      delete prefs.pos.index[k]
      delete prefs.pos.narrow[k]
    })
    for (let n of all()) n.links = n.links.filter(get)
    if (!get(trail)) trail = p.id
    save()
    closePanel()
    render()
    msg('Removed. You can undo this change.')
  }
  function design() {
    show(
      'style',
      'Map design',
      `<div class="kicker">Appearance</div><div class="inline">${[
        ['dark', 'moon', 'Dark'],
        ['light', 'sun', 'Light'],
      ]
        .map(([id, ic, t]) => nav('theme:' + id, ic, t, prefs.theme === id ? 'active' : ''))
        .join('')}</div>
 <p class="small">Dark uses Stage. Light uses Commons. Your choice applies to every view.</p>
 ${[
   ['labels', 'Label size', 82, 118],
   ['weight', 'Line weight', 50, 180],
 ]
   .map(
     ([k, t, min, max]) =>
       `<label for="${k}" class="row">${t}<span id="${k}Out">${prefs[k]}%</span></label><input type="range" min="${min}" max="${max}" value="${prefs[k]}" id="${k}">`,
   )
   .join('')}
 ${[
   ['grid', 'Dot grid'],
   ['glow', 'Ambient glow'],
 ]
   .map(([k, t]) => `<label class="row">${t}<input type="checkbox" id="${k}" ${prefs[k] ? 'checked' : ''}></label>`)
   .join('')}
 <h3>Branch colors</h3>${roots()
   .map((id) => `<label class="row">${title(id)}<input type="color" id="col-${id}" value="${hue(id)}"></label>`)
   .join('')}<hr><button data-do="styleReset">${ico('rotate-ccw', 16)}Reset design</button>`,
    )
    let before = snapshot()
    for (let input of panel.querySelectorAll('input')) {
      input.oninput = () => {
        const k = input.id
        if (input.type === 'color') prefs.colors[k.slice(4)] = input.value
        else if (input.type === 'checkbox') prefs[k] = input.checked
        else {
          prefs[k] = +input.value
          $(k + 'Out').textContent = input.value + '%'
        }
        theme()
        draw()
      }
      input.onchange = () => {
        mark(before)
        save()
        before = snapshot()
        toolbar()
        transform()
      }
    }
  }

  function diagram(id) {
    /*own:*/const path = (list) =>
      `<div class="ig-path" style="--fq-n:${list.length}">${list.map((x) => `<div class="on"><h4>${x}</h4></div>`).join('')}</div>`
    if (['circles', 'left', 'right', 'circle'].includes(id))
      return `<div class="ig-weave" style="--fq-w:288px;aspect-ratio:2.05"><div class="c" style="--fq-x:31%;--fq-y:50%;--fq-r:49%;--fq-c:#3c9c8c"><span>Member</span></div><div class="c" style="--fq-x:69%;--fq-y:50%;--fq-r:49%;--fq-c:#5A9FD0"><span>Creator</span></div><i class="big" style="--fq-x:50%;--fq-y:50%"></i></div>`
    if (['events', 'discover', 'geo'].includes(id))
      return `<div class="ig-radius" style="--fq-s:126px" aria-label="Local discovery"><span class="r"></span><i class="me"></i><i style="left:30%;top:26%"></i><i style="left:76%;top:38%"></i><i style="left:62%;top:78%"></i></div>`
    if (['programs', 'quest', 'journeys'].includes(id)) return path(['Journey', 'Practice', 'Challenge', 'Reward'])
    if (['market', 'shop'].includes(id)) return path(['List', 'Discover', 'Buy'])
    if (['after', 'crm'].includes(id)) return path(['Register', 'Attend', 'Opt in', 'Return'])
    if (['spaces', 'site', 'partners'].includes(id))
      return `<div class="ig-orbit" style="--fq-s:172px"><div class="o" style="--fq-i:1%;--fq-t:85s"><i style="--fq-a:20deg"></i><i style="--fq-a:174deg"></i><i style="--fq-a:273deg"></i></div><div class="o" style="--fq-i:15%;--fq-t:55s"><i style="--fq-a:55deg;--fq-c:#3c9c8c"></i><i style="--fq-a:210deg"></i></div><div class="core" style="--fq-ci:26%">Space</div></div>`
    /*:own*/
    return ''
  }

  function drawio(data, prefs) {
    const n = data.nodes,
      roots = data.rootIds
    const x = (s) =>
      String(s || '').replace(
        /[&<>"'\n]/g,
        (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;', '\n': '&#10;' })[m],
      )
    let out = '<mxfile host="app.diagrams.net" type="device">',
      body = '',
      idx = 0
    const h = (id) => prefs.colors[id] || n[id].col
    const node = (id, px, py, w, ht, stroke, fill, sz = 16, bold = false, name, desc) => {
      let z = n[id] || {}
      body += `<object id="${id}" label="${x(name || z.name)}" tooltip="${x(desc || z.desc)}"${n[id] ? ' link="' + x(destination(id).url) + '"' : ''}><mxCell style="rounded=1;arcSize=28;whiteSpace=wrap;html=0;fillColor=${fill};fontColor=#20282F;strokeColor=${stroke};strokeWidth=${bold ? 2 : 1.35};fontSize=${sz};fontStyle=${bold ? 1 : 0};fontFamily=Helvetica;spacing=4;${z.vision ? 'dashed=1;' : ''}" vertex="1" parent="1"><mxGeometry x="${px - w / 2}" y="${py - ht / 2}" width="${w}" height="${ht}" as="geometry"/></mxCell></object>`
    }
    function link(a, b, c, both = false) {
      body += `<mxCell id="line${++idx}" edge="1" parent="1" source="${a}" target="${b}" style="curved=1;edgeStyle=orthogonalEdgeStyle;rounded=1;strokeWidth=1.7;strokeColor=${c};endArrow=${both ? 'open' : 'none'};startArrow=${both === true ? 'open' : 'none'};"><mxGeometry relative="1" as="geometry"/></mxCell>`
    }
    const page = (id, name) => {
      out += `<diagram name="${x(name)}" id="${id}"><mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" page="0" pageScale="1" pageWidth="1600" pageHeight="1000" background="#F4F6F7"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${body}</root></mxGraphModel></diagram>`
      body = ''
    }
    const role = (id, cx, cy) => node(id, cx, cy, 210, 84, '#84C9DB', '#DCF6FF', 21, true)
    role('left', 145, 385)
    role('right', 1415, 385)
    node('brand', 780, 47, 440, 56, 'none', 'none', 24, true, 'Frequency')
    const exchange = ['events', 'market', 'circles', 'programs', 'spaces']
    exchange.forEach((id, i) => {
      const y = 145 + 120 * i,
        c = h(id)
      node(id, 780, y, 235, 74, c, '#FFFFFF', 22, true)
      for (let s of [-1, 1]) {
        let a = id + (s === -1 ? 'L' : 'R')
        node(a, 780 + s * 330, y, 215, 53, c, '#FFFFFF', 17)
        link(s === -1 ? 'left' : 'right', a, c, true)
        link(a, id, c, true)
      }
    })
    page('overview', 'Exchange')
    role('left', 280, 72)
    role('right', 1280, 72)
    node('brand', 780, 72, 440, 54, 'none', 'none', 26, true, 'Frequency')
    exchange.forEach((id, i) => {
      const y = 210 + i * 159,
        c = h(id)
      node(id, 780, y, 248, 86, c, '#FFFFFF', 23, true)
      for (let s of [-1, 1]) {
        const k = id + (s < 0 ? 'L' : 'R')
        node(k, 780 + s * 500, y, 446, 108, c, '#FFFFFF', 18, false, n[k].name + '\n' + (n[k].caption || ''))
        link(k, id, c, true)
      }
    })
    page('actions', 'Actions')
    node('brand', 915, 46, 580, 64, 'none', 'none', 26, true, 'Frequency  /  Connections')
    let offset = 122
    const group = (id) => (n[id]?.parent ? group(n[id].parent) : id)
    for (const area of exchange) {
      const sets = routes[area]
      node('area' + area, 185, offset, 300, 60, h(area), '#ffffff', 21, true, n[area].name)
      let row = 0
      for (const [title, keys] of sets) {
        const y = offset + 89 + row * 100
        node('seq' + area + row, 185, y, 286, 78, 'none', 'none', 17, true, title)
        let prev = ''
        keys
          .filter((id) => n[id])
          .forEach((id, j) => {
            const c = h(group(id)),
              seq = 's-' + area + '-' + row + '-' + j
            node(
              seq,
              465 + j * 222,
              y,
              194,
              78,
              c,
              '#ffffff',
              16,
              false,
              n[group(id)].name + '\n' + (n[id].verb || n[id].name),
              n[id].desc,
            )
            if (prev) link(prev, seq, h(area), 'one')
            prev = seq
          })
        row++
      }
      offset += row * 100 + 114
    }
    page('connections', 'Connections')
    const units = (k) => (n[k].children.length ? n[k].children.reduce((acc, k) => acc + units(k), 0) : 1)
    for (let which of ['all', ...roots]) {
      let top = 125
      role('left', 1700, 58)
      role('right', 2300, 58)
      node('brand', 2000, 58, 300, 67, 'none', 'none', 24, true, 'Frequency')
      for (let id of roots) {
        if (which !== 'all' && id !== which) continue
        const side = [id + 'L', id + 'R'],
          height = Math.max(...side.map(units)) * 64,
          mid = top + height / 2,
          c = h(id)
        function draw(k, s, d, yy, px = 0, py = 0) {
          const [ox, oy] = prefs.pos.index[k] || [0, 0],
            tx = px + ox,
            ty = py + oy
          node(k, 2000 + s * d * 300 + tx, yy + 32 * units(k) + ty, 230, 48, c, d === 1 ? '#E9F3FA' : '#FFFFFF', 15, d <= 2)
          link(n[k].parent, k, c)
          let y = yy
          for (const child of n[k].children) {
            draw(child, s, d + 1, y, tx, ty)
            y += units(child) * 64
          }
        }
        const [dx, dy] = prefs.pos.index[id] || [0, 0]
        node(id, 2000 + dx, mid + dy, 232, 70, c, '#FFFFFF', 21, true)
        for (let s of [-1, 1]) {
          let k = id + (s < 0 ? 'L' : 'R')
          draw(k, s, 1, mid - units(k) * 32, dx, dy)
        }
        top += height + 85
      }
      page('tree' + which, which === 'all' ? 'Full tree' : n[which].name)
    }
    return out + '</mxfile>'
  }

  function exportMenu() {
    show(
      'export',
      'Save or load',
      entry(
        'download:html',
        'Editable copy',
        'Keep your labels, notes, colors and layout in a standalone HTML file.',
        'file-code-2',
      ) +
        entry('download:svg', 'Current diagram', 'A scalable SVG of the complete view, including offscreen nodes.', 'image') +
        entry('download:drawio', 'diagrams.net file', 'All five branches as editable shapes and connectors.', 'git-fork') +
        entry('download:md', 'Full outline', 'Every branch and its notes as Markdown.', 'file-text') +
        '<hr>' +
        entry(
          'loadLayout',
          'Load a previous layout',
          'Use the positions from a saved editable HTML copy. Current labels and notes stay intact.',
          'folder-tree',
        ) + entry('capture', 'Map your notes', 'Preview an outline and add it to a branch.', 'file-text'),
    )
  }
  function download(type) {
    closePanel()
    let file = '',
      mime = 'text/plain',
      name = own ? own.name.replace(/[^\p{L}\p{N}]+/gu, '-') || 'map' : 'Frequency-System-Map'
    if (type === 'html') {
      const d = document.documentElement.cloneNode(true)
      d.querySelector('#seed').textContent = JSON.stringify({
        data,
        prefs,
        view,
        scope,
        orbit,
        level,
        lit,
        priorCamera,
        more: [...more],
        routeIndex,
        trail,
        mapMode,
        open: Array.from(open),
        version: Date.now().toString(36),
      }).replace(/</g, '\\u003c')
      for (let el of d.querySelectorAll('#main,#panel,#tools,#modes,#status')) el.replaceChildren()
      d.querySelector('#status').hidden = true
      d.querySelector('.library-back').hidden = true
      file = '<!DOCTYPE html>\n' + d.outerHTML
      mime = 'text/html'
    } else if (type === 'svg') {
      const ext = Object.values(shape)
      const x = Math.min(bounds.x, ...ext.map((p) => p.x - p.w / 2)) - 18,
        y = Math.min(bounds.y, ...ext.map((p) => p.y - p.h / 2)) - 18
      const w = Math.max(bounds.x + vw, ...ext.map((p) => p.x + p.w / 2)) - x + 18,
        h = Math.max(bounds.y + vh, ...ext.map((p) => p.y + p.h / 2)) - y + 18
      let temp = art.cloneNode(true)
      temp.removeAttribute('style')
      temp.setAttribute('viewBox', `${x} ${y} ${w} ${h}`)
      temp.setAttribute('width', w)
      temp.setAttribute('height', h)
      temp.querySelectorAll('g').forEach((g) => {
        g.removeAttribute('tabindex')
        g.removeAttribute('data-do')
      })
      temp.insertAdjacentHTML(
        'afterbegin',
        `<style>${$('faces').textContent}</style><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${artColors.bg}"/>`,
      )
      file = new XMLSerializer().serializeToString(temp)
      mime = 'image/svg+xml'
      name += '-' + (radial() ? 'Orbit-' + (own ? label(orbit) : orbit) : lit ? 'Links-' + lit : { map: 'Exchange', flows: 'Cycle', index: 'Tree' }[view])
    } else if (type === 'md') {
      file = '# ' + (own ? own.name : 'Frequency') + '\n\n'
      for (let id of ['left', 'right']) file += `**${label(id)}**  ${get(id).desc}\n\n`
      if (!own) file += '## How the five areas connect\n\n'
      for (const [a, b] of pairs) {
        const q = pairInfo(a, b)
        file += '### ' + label(a) + ' ↔ ' + label(b) + (q.proposed ? ' (Proposed)' : '') + '\n\n' + q.out + ' ' + q.back + '\n\n'
      }
      function append(id, depth) {
        const n = get(id)
        file +=
          '  '.repeat(depth) +
          (own && !n.url ? '- **' + n.name + '** ' : '- [**' +
          n.name +
          '**](' +
          destination(n.id).url +
          ') ') +
          (n.vision ? '(Proposed) ' : '') +
          n.desc.replace(/\n/g, ' ') +
          '\n'
        n.children.forEach((k) => append(k, depth + 1))
      }
      for (let id of roots()) {
        file += `## ${label(id)}\n\n${get(id).desc}\n\n`
        for (let s of ['L', 'R']) {
          file += `### ${label(s === 'L' ? 'left' : 'right')}\n\n`
          append(id + s, 0)
          file += '\n'
        }
      }
    } else {
      mime = 'application/xml'
      file = drawio(data, prefs)
    }
    const url = URL.createObjectURL(new Blob([file], { type: mime + ';charset=utf-8' })),
      a = document.createElement('a')
    a.href = url
    a.download = name + '.' + type
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 45000)
  }
  // What a Space's own map answers to. Editing, notes and Frequency's connections stay out.
  const OWN_ACTS = new Set(('home view row back orbit leaveOrbit layout level pathprev pathnext example read jump node fit zoom browse branch style ' +
    'styleReset switchTheme theme export download close search find locate arrange undo redo expand collapse play next prev').split(' '))
  function act(cmd) {
    const [what, v] = cmd.split(':')
    clearTimeout(clickTimer)
    if (own && !OWN_ACTS.has(what)) return
    switch (what) {
      case 'routes':showRoutes();break
      case 'journey':showJourney(+v);break
      case 'capacity':capacityPanel(v);break
      case 'rate':case 'cadence':refreshCapacity(what,v);break
      case 'home':
      case 'view': {
        closePanel()
        focusMode = false
        if (lit) unlight()
        const dest = v || 'map'
        if (v === 'index' && orbit) {
          toTree(orbit, true)
          break
        }
        if (dest === view && what === 'view') {
          frame()
          break
        }
        remember()
        camCache[view] = storeView()
        if (camCache[dest] && what === 'view' && !(dest === 'index' && camCache[dest].orbit)) {
          restore(camCache[dest])
          if (lit) unlight()
          break
        }
        view = dest
        walk = -1
        trail = ''
        orbit = ''
        if (view === 'index') {
          scope = ''
          open = new Set(narrowTree() ? [] : own ? roots().flatMap((id) => [id + 'L', id + 'R']) : ['programsL', 'programsR'])
        }
        if (what === 'home') {
          level = 1
          more.clear()
        }
        render()
        break
      }
      case 'light':
        light(v)
        break
      case 'unlight':
        unlight()
        break
      case 'row':
        if (focusMode) editor(v)
        else flipRow(v)
        break
      case 'rewrite':
      case 'pair': {
        const [a, b] = v.split('-')
        linkPanel(a, b, what === 'rewrite' || focusMode)
        break
      }
      case 'back':
        if (lit) unlight()
        else if (steps.length) restore(steps.pop())
        else act('home')
        break
      case 'orbit':
        openOrbit(v || orbitTarget())
        break
      case 'leaveOrbit':
        toTree(orbit, true)
        break
      case 'loadLayout':
        pickLayout()
        break
      case 'layout': {
        remember()
        mapMode = narrowTree() ? 'map' : 'list'
        render()
        if (shape[trail] && trail !== scope) focusOn(trail, outline ? scale : 1)
        break
      }
      case 'level':
        if (lit) unlight()
        remember()
        level = +v
        more = new Set(level === 2 ? exchangeOrder : [])
        render()
        break
      case 'pathprev':
      case 'pathnext': {
        const d = routes[v].length,
          p = at(v),
          s = scale
        routeIndex[v] = ((routeIndex[v] || 0) + (what === 'pathprev' ? d - 1 : 1)) % d
        draw()
        focusOn(v, s, p)
        break
      }
      case 'example': {
        const [area, num] = v.split('-')
        remember()
        closePanel()
        lit = ''
        orbit = ''
        priorCamera = null
        view = 'map'
        level = 1
        more = new Set([area])
        routeIndex[area] = +num
        trail = ''
        focusMode = false
        render()
        focusOn(area, Math.min(($('board').clientWidth - 24) / vw, 1.15), [0, compact ? -190 : -88])
        break
      }
      case 'read':
        if (focusMode) editor(v)
        else readNode(v)
        break
      case 'jump':
        closePanel()
        if (radial() && has(v)) openOrbit(v)
        else jump(v)
        break
      case 'node':
        nodeClick(v)
        break
      case 'fit':
        if ((outline || multi || view === 'index') && zoom === 1 && !dx && !dy) frame()
        else {
          zoom = 1
          dx = dy = 0
          transform()
        }
        break
      case 'zoom':
        magnify(+v > 0 ? 1.23 : 1 / 1.23)
        break
      case 'browse':
        browse()
        break
      case 'branch': {
        const toggle = panel.querySelector('[data-do="branch:' + v + '"]')
        if (!toggle) break
        const list = toggle.parentElement.nextElementSibling
        list.hidden = !list.hidden
        toggle.setAttribute('aria-expanded', String(!list.hidden))
        break
      }
      case 'about':
        about()
        break
      case 'style':
        design()
        break
      case 'styleReset':
        mark()
        prefs = {
          ...structuredClone(base),
          pos: prefs.pos,
          relations: prefs.relations,
          rings: prefs.rings,
          cycleTurn: prefs.cycleTurn,
        }
        save()
        render(true)
        design()
        break
      case 'switchTheme':
      case 'theme': {
        const next = what === 'switchTheme' ? (night ? 'light' : 'dark') : v
        if (prefs.theme === next) break
        mark()
        prefs.theme = next
        save()
        render(true)
        if (what === 'theme') design()
        else $('tools').querySelector('[data-do="switchTheme"]')?.focus({ preventScroll: true })
        break
      }
      case 'export':
        exportMenu()
        break
      case 'download':
        download(v)
        break
      case 'close':
        closePanel()
        break
      case 'search':
        search()
        break
      case 'find': {
        if (itemMeta[v] && get(v)) { openOrbit(get(v).parent); trail=v; toolbar();draw();readNode(v);break }
        if ((orbit || view === 'flows') && get(v) && get(v).parent) {
          openOrbit(has(v) ? v : get(v).parent)
          if (!has(v)) {
            trail = v
            toolbar()
            draw()
          }
          readNode(v)
        } else {
          toTree(v, true)
          readNode(v)
        }
        break
      }
      case 'locate':
        toTree(v, true)
        break
      case 'editnode':
        editor(v)
        break
      case 'add':
        editor(v, true)
        break
      case 'capture':
        capture(v)
        break
      case 'remove':
        remove(v, false)
        break
      case 'confirm':
        remove(v, true)
        break
      case 'edit':
        focusMode = !focusMode
        toolbar()
        transform()
        if (focusMode) msg('Choose any node to edit it')
        break
      case 'arrange': {
        mark()
        if (!lit && view === 'flows') prefs.cycleTurn = 0
        if (radial()) {
          prefs.rings ??= {}
          for (const node of all()) if (ancestors(node.id).includes(orbit)) prefs.rings[node.id] = node.children.slice()
          save()
          const old = shape
          toolbar()
          rotateIntoPlace(old, true)
          msg('Original order restored')
          break
        }
        prefs.pos[posKey()] = {}
        save()
        render()
        msg('Layout reset')
        break
      }
      case 'undo':
        undo()
        break
      case 'redo':
        undo(true)
        break
      case 'expand':
      case 'collapse': {
        if (radial()) {
          remember()
          const old = shape
          trail = orbit
          open = new Set(
            what === 'expand'
              ? all()
                  .filter((n) => n.children.length && ancestors(n.id).includes(orbit))
                  .map((n) => n.id)
              : orbitDefault(orbit),
          )
          toolbar()
          rotateIntoPlace(old, true)
          break
        }
        remember()
        const prev = trail && shape[trail] ? trail : roots().includes(scope) ? scope : own ? roots()[0] : 'circles'
        open =
          what === 'expand'
            ? new Set(
                all()
                  .filter((n) => n.children.length)
                  .map((n) => n.id),
              )
            : new Set()
        trail = what === 'expand' ? prev : root(prev)
        render()
        if (what === 'expand' && !outline && shape[prev]) focusOn(prev, 0.96)
        if (what === 'expand' && outline && shape[trail] && trail !== scope) focusOn(trail, scale)
        break
      }
      case 'play':
      case 'next':
      case 'prev':
        if (view !== 'flows') return
        walk = what === 'prev' ? (walk <= 0 ? lastArea : walk - 1) : walk === lastArea ? -1 : walk + 1
        toolbar()
        draw()
        break
    }
  }
  document.addEventListener('click', (e) => {
    let el = e.target.closest('[data-do]')
    if (el && !el.disabled) {
      e.preventDefault()
      act(el.dataset.do)
    }
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!panel.hidden) closePanel()
      else if (focusMode) {
        focusMode = false
        toolbar()
        transform()
      } else if (lit) unlight()
      else if (steps.length || view !== 'map') act('back')
      return
    }
    if (!panel.hidden && e.key === 'Tab') {
      const items = [...panel.querySelectorAll('button:not(:disabled),input,textarea,select,a[href]')].filter(
          (el) => !el.closest('[hidden]'),
        ),
        a = items[0],
        b = items[items.length - 1]
      if (e.shiftKey && e.target === a) {
        e.preventDefault()
        b.focus()
      } else if (!e.shiftKey && e.target === b) {
        e.preventDefault()
        a.focus()
      }
      return
    }
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || !panel.hidden) return
    if (e.target.closest('g[data-do]') && ['Enter', ' '].includes(e.key)) {
      e.preventDefault()
      act(e.target.closest('[data-do]').dataset.do)
      return
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      undo(e.shiftKey)
      return
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      search()
      return
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return
    let a = {
      '/': 'search',
      0: 'fit',
      '+': 'zoom:1',
      '=': 'zoom:1',
      '-': 'zoom:-1',
      1: 'home',
      2: 'view:flows',
      3: 'view:index',
      e: 'edit',
    }[e.key]
    if (a) {
      e.preventDefault()
      act(a)
    }
    if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      dx += e.key === 'ArrowRight' ? -65 : e.key === 'ArrowLeft' ? 65 : 0
      dy += e.key === 'ArrowDown' ? -65 : e.key === 'ArrowUp' ? 65 : 0
      transform()
    }
  })
  let raf
  window.addEventListener('resize', () => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => {
      const changed = compact !== isMobile() || outline !== narrowTree()
      toolbar()
      draw()
      if (changed || multi || outline || lit || radial()) frame()
    })
  })
  document.body.classList.toggle('own-map', !!own)
  // The Studio redraws after each answer. Keep the view and the look the person chose.
  if (own) own.keep = () => ({ view, prefs })
  render()
  document.fonts.ready.then(() => {
    draw()
  })
})()
