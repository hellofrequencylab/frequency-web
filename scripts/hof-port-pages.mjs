#!/usr/bin/env node
// HEARTS ON FIRE PAGE PORT. The Hearts on Fire export draws its website as React screens (website/app/*.jsx on the export's
// own component bundle, _ds_bundle.js) with every style inline. This script runs those screens in a real browser exactly as
// the export's index.html does (React, Babel, the bundle, image-slot.js, the calendar data) and saves what they draw, so the
// site serves the export's own markup and inline styles line for line. Only mechanical changes are made:
//   · COPY RULES (owner 2026-12-10): made-up people, quotes, prices and dates are cut, and Program Circles show no set day,
//     time, length or cadence. Each change is a listed, exact source edit (SOURCE_EDITS) that must match once, or a listed
//     section cut (CUTS). Season edges and sign beginnings are astronomy, not schedule, and stay.
//   · every click the export wires to its screen switcher (`go('circles')`) becomes a link `hof:<door>`, resolved per
//     request (components/sites/hearts-on-fire-public.tsx). Buttons that only change local state are drawn in every state
//     (STATES), and a small island (hof-behaviour.tsx) swaps them the way the export's React state does.
//   · the parts that follow today's date (the season strip, Home's "This season") are drawn for each of the twelve
//     modules; the server picks today's.
//   · tokens gain the `--hf-` prefix (as scripts/hof-port-css.mjs does); scripts and handlers are dropped.
// Usage: node scripts/hof-port-pages.mjs --ds <unzipped Hearts-on-Fire-Design-System dir>
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs'
import { join, dirname, extname } from 'node:path'
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const require = createRequire(import.meta.url)
const pw = (() => {
  try { return require('playwright') } catch {}
  try { return require('@playwright/test') } catch {}
  return require(join(execSync('npm root -g').toString().trim(), 'playwright'))
})()
const ROOT = process.cwd()
const dsArg = process.argv.indexOf('--ds')
if (dsArg < 0) { console.error('usage: node scripts/hof-port-pages.mjs --ds <dir>'); process.exit(1) }
const DS = process.argv[dsArg + 1]
const HOST = 'http://hof.export'
const PUBLIC = 'public/sites/hearts-on-fire'

// The site's pages, by address, and the export screen each one is. Home is the site root. (The export's "Your progress"
// screen is a signed-in member's own record with sample data: members see theirs in the Space, so it is not a site page.)
export const PAGES = {
  home: { screen: 'home', title: 'Hearts on Fire · A year of men’s work, one circle at a time', description: 'Small circles of men who follow the seasons together and gather once a year in the desert. Come to one night first.' },
  program: { screen: 'program', title: 'How it works | Hearts on Fire', description: 'Four parts: small circles, one meeting framework, a year-long curriculum and an opening course every member completes.' },
  'the-year': { screen: 'year', title: 'The year | Hearts on Fire', description: 'Twelve modules across four seasons. Every circle is on the same theme at the same time.' },
  circles: { screen: 'circles', title: 'Circles | Hearts on Fire', description: 'Find your circle. Six to twelve men, in person. Ask to sit in on one Circle Night.' },
  'desert-retreat': { screen: 'retreat', title: 'Desert Retreat | Hearts on Fire', description: 'The Fall gathering. Every circle, one fire, three nights.' },
  about: { screen: 'about', title: 'About | Hearts on Fire', description: 'A year-round men’s work program built to grow by adding circles, hosted by Daniel Tyack.' },
}
const SCREEN_DOOR = { home: 'home', program: 'program', year: 'the-year', circles: 'circles', retreat: 'desert-retreat', about: 'about', progress: 'space', calendar: 'calendar' }

// Each edit names the export file, the exact words, and what replaces them. A miss fails the port: nothing drifts silently.
const SOURCE_EDITS = [
  // Made-up dates: the export's calendar data is sample sessions, enrollment and gathering dates. The live Space's events stand in.
  ['website/calendar/data.js', /const events=\{\};[\s\S]*?const retreat=/, 'const events={};const retreat='],
  // The member path: no enrollment dates, weekdays or cadence.
  ['website/app/Shell.jsx', "['02','Enroll','Dec 8 – 31, once a year.','program']", "['02','Enroll','Join the Space and one circle.','program']"],
  ['website/app/Shell.jsx', "['03','Opening course','Eight Tuesdays, Jan – Feb.','program']", "['03','Opening course','Every member completes it.','program']"],
  ['website/app/Shell.jsx', 'what each man takes into the next two weeks.', 'what each man takes into the weeks ahead.'],
  ['website/app/Shell.jsx', "['04','Practice','Daily practice, Circle Night every other week.','progress']", "['04','Practice','Daily practice and Circle Night.','progress']"],
  // Gathering dates the export pencils in.
  ["website/app/Shell.jsx", "gathering:['Winter Gathering','Sat Feb 6','Imbolc · pencilled in']", "gathering:['Winter Gathering','TBC','Imbolc · pencilled in']"],
  ["website/app/Shell.jsx", "gathering:['Spring Gathering','Sat May 1','Beltane · pencilled in']", "gathering:['Spring Gathering','TBC','Beltane · pencilled in']"],
  ["website/app/Shell.jsx", "gathering:['Summer Gathering','Sat Aug 7','Lammas · pencilled in']", "gathering:['Summer Gathering','TBC','Lammas · pencilled in']"],
  ["website/app/Shell.jsx", "gathering:['Desert Retreat','Oct 29 – 31','Campout · all circles']", "gathering:['Desert Retreat','TBC','Campout · all circles']"],
  // Markers for the parts drawn per module.
  ['website/app/Shell.jsx', "<div style={{borderBottom:'1px solid var(--border-hairline)'}}>\n        <div style={{maxWidth:1200,margin:'0 auto',padding:'12px 48px'", "<div data-hof-var=\"strip\" style={{borderBottom:'1px solid var(--border-hairline)'}}>\n        <div style={{maxWidth:1200,margin:'0 auto',padding:'12px 48px'"],
  // Home.
  ['website/app/Home.jsx', '6 to 12 men, every other week, in person.', '6 to 12 men, in person.'],
  ['website/app/Home.jsx', 'Small circles of men who meet every other week, follow the seasons together,', 'Small circles of men who follow the seasons together'],
  ['website/app/Home.jsx', 'This fortnight’s practice and your next RSVP.', 'Your practice and your next RSVP.'],
  ['website/app/Home.jsx', 'Eight Tuesdays in January and February.', 'Every member completes it before the first Circle Night.'],
  ['website/app/Home.jsx', 'Three hours, every other week, in person, using Frequency’s PULSE format.', 'In person, using Frequency’s PULSE format.'],
  // Program.
  ['website/app/Program.jsx', 'Five beats, three hours', 'Five beats'],
  ['website/app/Program.jsx', 'The five-beat rhythm and the three-hour container.', 'The five-beat rhythm and the container it holds.'],
  ['website/app/Program.jsx', 'Eight Tuesdays before the circle.', 'Eight sessions before the circle.'],
  ['website/app/Program.jsx', 'weekly Hearts on Fire sessions, Tuesdays at 6:00 PM from Jan 5 to Feb 23. Circle Nights begin Mar 9.', 'eight Hearts on Fire sessions before his first Circle Night.'],
  // The opening course list keeps its eight weeks and titles; the dates beside them are cut (no set dates).
  ['website/app/Program.jsx', "gridTemplateColumns:'auto 88px minmax(0,1fr)'", "gridTemplateColumns:'auto minmax(0,1fr)'"],
  ['website/app/Program.jsx', '<span style={shellLbl}>{d}</span>\n', ''],
  ['website/app/Program.jsx', 'Enroll Dec 8 – 31', 'Find a circle'],
  // The Year: the 21 dated Circle Nights and eight dated course weeks are a schedule, so the season lists show modules only.
  ['website/app/Year.jsx', 'const SESSIONS=[...COURSE,...NIGHTS];', 'const SESSIONS=[];'],
  ['website/app/Year.jsx', "[['12','Modules'],['8','Course wks'],['21','Circle Nights'],['4','Gatherings']]", "[['12','Modules'],['8','Course wks'],['4','Seasons'],['4','Gatherings']]"],
  ['website/app/Year.jsx', 'The 2027 program year', 'The program year'],
  ['website/app/Year.jsx', 'New members enroll in December and spend January and February in the opening course, laying the foundation before the first Circle Night.', 'New members complete the opening course, laying the foundation before the first Circle Night.'],
  ['website/app/Year.jsx', 'Circle Nights begin in March. The work turns outward', 'Circle Nights begin. The work turns outward'],
  ['website/app/Year.jsx', ", and then enrollment opens for the next year.'", ".'"],
  ['website/app/Year.jsx', /winter:\[\['Dec 8 – 31, 2026'[\s\S]*?\n(?=spring:)/, "winter:[['Dec 21','Winter begins','Capricorn module opens.','season']],\n"],
  ['website/app/Year.jsx', /spring:\[\['Tue Mar 9'[^\n]*\n/, "spring:[['Mar 20','Spring begins','Aries module opens.','season']],\n"],
  ['website/app/Year.jsx', /summer:\[\['Jun 21','Summer begins','Cancer module opens.','season'\],[^\n]*\n/, "summer:[['Jun 21','Summer begins','Cancer module opens.','season']],\n"],
  ['website/app/Year.jsx', /fall:\[\['Sep 22','Fall begins','Libra module opens.','season'\],[^\n]*\n/, "fall:[['Sep 22','Fall begins','Libra module opens.','season'],['TBC','Desert Retreat','The Fall gathering. A campout, all circles.','retreat']]};\n"],
  ['website/app/Year.jsx', "window.addEventListener('resize',on);on();", "window.addEventListener('resize',on);"],
  // Circles.
  ['website/app/Circles.jsx', 'Six to twelve men, every other week, in person.', 'Six to twelve men, in person.'],
  ['website/app/Circles.jsx', 'a run sheet for a three-hour Circle Night', 'a run sheet for a Circle Night'],
  // Retreat: no dates yet, so they read "to be confirmed", as the export's own logistics do.
  ['website/app/Retreat.jsx', /Oct 29 – 31, 2027/g, 'Dates TBC'],
  ['website/app/Retreat.jsx', /October 2027 · /g, ''],
  ['website/app/Retreat.jsx', ' It falls on Samhain, halfway through Scorpio.', ''],
  // The three days keep their weekday and name; the calendar dates are cut.
  ['website/app/Retreat.jsx', "['Fri','Oct 29','Arrive'", "['Fri','Day 1','Arrive'"],
  ['website/app/Retreat.jsx', "['Sat','Oct 30','Gather'", "['Sat','Day 2','Gather'"],
  ['website/app/Retreat.jsx', "['Sun','Oct 31','Close','Samhain. Settle,", "['Sun','Day 3','Close','Settle,"],
  // Home's season card: no sample session date or time (the live next event fills the day, else the export's own "TBC").
  ['website/app/Home.jsx', "<span style={{font:'var(--type-display-m)',textTransform:'uppercase'}}>{NOW.nextNightShort}</span>", "<span data-hof-slot=\"next-day\" style={{font:'var(--type-display-m)',textTransform:'uppercase'}}>{NOW.nextNightShort}</span>"],
  ['website/app/Home.jsx', "{NOW.nextNightTitle} · {NOW.nextNightTime||'6:00 PM'} · every subcircle on the same module.", "Circle Night · every subcircle on the same module."],
  ['website/app/Home.jsx', '{"The "+NOW.programYear+" year"}', '{"The program year"}'],
  ['website/app/Home.jsx', "{NOW.enrollOpen?'Enrollment is open':'Enrollment opens Dec 8'}", "{'Join the year'}"],
  ['website/app/Home.jsx', 'Enroll by Dec 31. The opening course runs eight Tuesdays from Jan 5.', 'Join the Space and one circle. The opening course comes first.'],
  ['website/app/Home.jsx', /\{\(\(\)=>\{const r=\(window\.HOF_CAL\|\|\{\}\)\.retreat;[\s\S]*?'Oct 29 – 31, 2027';\}\)\(\)\}/, "{'Dates TBC'}"],
  ['website/app/Home.jsx', '{NOW.enrollOpen?"Enrollment for "+NOW.programYear+" is open until Dec 31":"Enrollment for "+NOW.programYear+" opens Dec 8"}', '{"Lowest exposure first"}'],
  ['website/app/Home.jsx', "<section style={{display:'flex',flexDirection:'column',gap:28}}>\n        <SectionHead kicker=\"This season\"", "<section data-hof-var=\"season\" style={{display:'flex',flexDirection:'column',gap:28}}>\n        <SectionHead kicker=\"This season\""],
  // The strip's next night: the live next event, else the export's own "To be set". No time.
  ['website/app/Shell.jsx', '<span style={shellLbl}>{NOW.nextNight} · {NOW.nextNightTime}</span>', '<span data-hof-slot="next-night" style={shellLbl}>{NOW.nextNight}</span>'],
  // Circles: the export's four sample circles (hosts, nights, head counts) give way to the Space's live Circles. The port draws
  // one row and the detail card around placeholders the server fills (hearts-on-fire-public.tsx); the sample filters and the made-up
  // head count are cut.
  ['website/app/Shell.jsx', /const CIRCLES=\[[\s\S]*?\];\n/, "const CIRCLES=[{id:'primary',name:'§name§',area:'§area§',night:'',host:'Daniel Tyack',men:0,status:'open',note:'§note§'}];\n"],
  ['website/app/Circles.jsx', "<span style={shellLbl}>{x.area} · {x.night}</span>", "<span style={shellLbl}>{x.area}</span>"],
  ['website/app/Circles.jsx', "<span style={shellLbl}>{c.night}</span>", ""],
  ['website/app/Circles.jsx', /<ChevronProgress label=\{c\.men\+' of 12 men'\}[^\n]*\n/, ''],
  ['website/app/Circles.jsx', /<div style=\{\{display:'flex',gap:8,flexWrap:'wrap'\}\}>\{\[\['all','All'\][^\n]*\n/, ''],
  ['website/app/Circles.jsx', "onClick={()=>setOpen(true)}", "onClick={()=>go('visit')}"],
  ['website/app/Circles.jsx', '<Button variant="ghost" iconLeft="external-link">View on Frequency</Button>', '<Button variant="ghost" iconLeft="external-link" onClick={()=>go(\'visit\')}>View on Frequency</Button>'],
  ['website/app/Circles.jsx', "{list.map(x=>{const on=x.id===sel;return <button key={x.id}", "{list.map(x=>{const on=x.id===sel;return <button data-hof-var=\"circle-row\" key={x.id}"],
  ['website/app/Circles.jsx', "<ChamferFrame size=\"lg\" background=\"var(--depth-card,var(--surface-card))\" style={{display:'flex',flexDirection:'column',overflow:'hidden'}}>\n          <Img id={'circle-'+c.id}", "<ChamferFrame data-hof-var=\"circle-card\" size=\"lg\" background=\"var(--depth-card,var(--surface-card))\" style={{display:'flex',flexDirection:'column',overflow:'hidden'}}>\n          <Img id={'circle-'+c.id}"],
  // Doors the export leaves unwired.
  ['website/app/About.jsx', '<Button variant="ghost" iconLeft="message-circle">Message on Frequency</Button>', '<Button variant="ghost" iconLeft="message-circle" onClick={()=>go(\'contact\')}>Message on Frequency</Button>'],
  ['website/app/Retreat.jsx', '<Button size="lg" iconRight="arrow-right">RSVP on Frequency</Button>', '<Button size="lg" iconRight="arrow-right" onClick={()=>go(\'rsvp\')}>RSVP on Frequency</Button>'],
  // Markers for the parts drawn per state.
  ['website/app/Program.jsx', "<section style={{display:'flex',flexDirection:'column',gap:28}}>\n        <SectionHead kicker=\"Circle Night\" title=\"Five beats\"", "<section data-hof-var=\"beat\" style={{display:'flex',flexDirection:'column',gap:28}}>\n        <SectionHead kicker=\"Circle Night\" title=\"Five beats\""],
  ['website/app/Year.jsx', "<aside style={{position:'sticky'", "<aside data-hof-var=\"year\" style={{position:'sticky'"],
]

const STATE_EDITS = {
  // Program's PULSE beats: the export opens on Lead (index 2); each beat is drawn.
  beat: { file: 'website/app/Program.jsx', from: 'React.useState(2)', states: ['0', '1', '2', '3', '4'], to: (s) => `React.useState(${s})` },
  // The Year's season ring follows the reader down the page; each season is drawn.
  season: { file: 'website/app/Year.jsx', from: "React.useState('winter')", states: ['winter', 'spring', 'summer', 'fall'], to: (s) => `React.useState('${s}')` },
}

// The twelve module start dates (2027 program year): the port draws the date-led parts once per module.
const MODULE_DATES = { capricorn: '2026-12-22', aquarius: '2027-01-20', pisces: '2027-02-19', aries: '2027-03-21', taurus: '2027-04-21', gemini: '2027-05-21', cancer: '2027-06-22', leo: '2027-07-23', virgo: '2027-08-24', libra: '2027-09-23', scorpio: '2027-10-24', sagittarius: '2027-11-23' }

function hit(text, from, to, where) {
  if (from instanceof RegExp) {
    const n = (text.match(new RegExp(from.source, from.flags.includes('g') ? from.flags : from.flags + 'g')) || []).length
    if (!n) throw new Error(`edit missed in ${where}: ${from}`)
    return text.replace(from, to)
  }
  const n = text.split(from).length - 1
  if (n !== 1) throw new Error(`edit ${n ? 'matched ' + n + ' times' : 'missed'} in ${where}: ${from.slice(0, 80)}`)
  return text.replace(from, to)
}

function sourceOf(rel, state) {
  let text = readFileSync(join(DS, rel), 'utf8')
  for (const [file, from, to] of SOURCE_EDITS) if (file === rel) text = hit(text, from, to, rel)
  for (const [k, e] of Object.entries(STATE_EDITS)) if (e.file === rel && state?.[k] != null) text = hit(text, e.from, e.to(state[k]), rel)
  if (rel === 'website/app/index.html') {
    // Capture mode: the screen switcher records where a click goes instead of switching.
    text = hit(text, "const go=s=>{", "const go=s=>{if(window.__hofRec){window.__hofGo=s;return;}", rel)
  }
  return text
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.jsx': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' }

async function render(browser, screen, { date, state } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  if (date) await page.addInitScript(`{const T=new Date('${date}T12:00:00').getTime();const D=Date;class F extends D{constructor(...a){a.length?super(...a):super(T)}static now(){return T}};window.Date=F}`)
  await page.addInitScript('try{localStorage.clear()}catch(e){}')
  // The lattice and contour fields scatter their sparks with Math.random: a fixed seed makes every port draw the same page.
  await page.addInitScript('{let a=20261210;Math.random=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}')
  await page.route(`${HOST}/**`, async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice(1))
    if (!existsSync(join(DS, rel))) return route.fulfill({ status: 404, body: '' })
    const ext = extname(rel)
    const body = ['.html', '.js', '.jsx', '.css'].includes(ext) ? sourceOf(rel, state) : readFileSync(join(DS, rel))
    await route.fulfill({ status: 200, contentType: MIME[ext] || 'application/octet-stream', body })
  })
  await page.goto(`${HOST}/website/app/index.html?screen=${screen}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('main')
  await page.waitForTimeout(400)
  // Mark every click's door. A handler that names a screen (`go('x')`) is read from its source; one that computes it is
  // called with the switcher in capture mode. A handler that only sets local state is left as it is (STATES draws them).
  const unknown = await page.evaluate((SCREEN_DOOR) => {
    window.__hofRec = true
    const miss = []
    for (const el of document.querySelectorAll('*')) {
      const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'))
      const fn = key && el[key].onClick
      if (!fn) continue
      const src = fn.toString()
      let door = null
      const lit = src.match(/^\(\)\s*=>\s*go\('([a-z]+)'\)$/)
      if (lit) door = lit[1]
      else if (/\bgo\(|\bfn\b|onClick|onSelect|jump/.test(src) && !/set[A-Z]/.test(src)) {
        window.__hofGo = null
        const sx = window.scrollTo; window.scrollTo = () => {}
        try { fn({ preventDefault() {}, stopPropagation() {} }) } catch {}
        window.scrollTo = sx
        door = window.__hofGo
      }
      // A season control on the Year page (the ring and the list) scrolls to its season: keep which one, from React's key.
      const fiberKey = Object.keys(el).find((k) => k.startsWith('__reactFiber$'))
      let f = fiberKey && el[fiberKey]
      let season = null
      for (let i = 0; f && i < 4 && !season; i++, f = f.return) if (['winter', 'spring', 'summer', 'fall'].includes(f.key)) season = f.key
      if (door) el.setAttribute('data-hof-door', SCREEN_DOOR[door] || door)
      else if (season && /jump|onSelect/.test(src)) el.setAttribute('data-hof-season', season)
      else if (!/set[A-Z]|setOpen|confirm/.test(src)) miss.push(el.tagName + ' ' + src.slice(0, 60))
    }
    for (const b of document.querySelectorAll('#root button')) {
      const key = Object.keys(b).find((k) => k.startsWith('__reactProps$'))
      if (!key || !b[key].onClick) miss.push('BUTTON with no click: ' + b.textContent.trim().slice(0, 40))
    }
    return miss
  }, SCREEN_DOOR)
  if (unknown.length) console.warn(`  ${screen}: clicks with no door: ${unknown.join(' | ')}`)
  const out = await page.evaluate(() => {
    // A shorthand that reads a var() (`font: var(--hf-type-display-l)`) followed by one of its longhands (`fontSize`) cannot
    // be serialized by the browser: it writes every longhand empty and the shorthand is lost. Those elements get their
    // style attribute rewritten from React's own style object, the way React itself writes it (px on numbers, unitless set).
    const UNITLESS = new Set(['animationIterationCount', 'aspectRatio', 'borderImageOutset', 'borderImageSlice', 'borderImageWidth', 'columnCount', 'columns', 'flex', 'flexGrow', 'flexPositive', 'flexShrink', 'flexNegative', 'flexOrder', 'gridArea', 'gridRow', 'gridRowEnd', 'gridRowSpan', 'gridRowStart', 'gridColumn', 'gridColumnEnd', 'gridColumnSpan', 'gridColumnStart', 'fontWeight', 'lineClamp', 'lineHeight', 'opacity', 'order', 'orphans', 'scale', 'tabSize', 'widows', 'zIndex', 'zoom', 'fillOpacity', 'floodOpacity', 'stopOpacity', 'strokeDasharray', 'strokeDashoffset', 'strokeMiterlimit', 'strokeOpacity', 'strokeWidth'])
    const kebab = (k) => (k.startsWith('--') ? k : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/^ms-/, '-ms-'))
    for (const el of document.querySelectorAll('[style]')) {
      if (!/:\s*;/.test(el.getAttribute('style'))) continue
      const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'))
      const style = key && el[key].style
      if (!style) continue
      el.setAttribute('style', Object.entries(style).filter(([, v]) => v != null && v !== '' && typeof v !== 'boolean')
        .map(([k, v]) => `${kebab(k)}: ${typeof v === 'number' && v !== 0 && !UNITLESS.has(k) && !k.startsWith('--') ? `${v}px` : v};`).join(' '))
    }
    // A door that is a <button> becomes a link. Whatever the browser draws differently for <a> than for that <button>
    // (underline, link colour, alignment, the UA button font) is written onto the link, so it looks exactly as drawn.
    const PROPS = ['color', 'text-decoration-line', 'display', 'text-align', 'cursor', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-style', 'border-top-width', 'border-top-color', 'background-color', 'align-items', 'box-sizing', 'vertical-align', 'white-space']
    for (const btn of document.querySelectorAll('button[data-hof-door]')) {
      const a = document.createElement('a')
      for (const at of btn.attributes) a.setAttribute(at.name, at.value)
      a.setAttribute('href', '#')
      a.innerHTML = btn.innerHTML
      btn.after(a)
      const want = getComputedStyle(btn); const got = getComputedStyle(a)
      const fix = PROPS.filter((k) => want.getPropertyValue(k) !== got.getPropertyValue(k)).map((k) => `${k}: ${want.getPropertyValue(k)};`)
      // The four border sides move together with the top's.
      if (fix.some((f) => f.startsWith('border-top'))) fix.push(`border-style: ${want.borderTopStyle} ${want.borderRightStyle} ${want.borderBottomStyle} ${want.borderLeftStyle};`, `border-width: ${want.borderTopWidth} ${want.borderRightWidth} ${want.borderBottomWidth} ${want.borderLeftWidth};`, `border-color: ${want.borderTopColor} ${want.borderRightColor} ${want.borderBottomColor} ${want.borderLeftColor};`)
      a.remove()
      if (fix.length) btn.setAttribute('data-hof-fix', fix.filter((f) => !f.startsWith('border-top')).join(' '))
    }
    // THE PHONE LAYER. The export is drawn for a desktop window only (no media rule anywhere in it), so at 390px its rows
    // crush and overflow. Measured here at 1280, each element that needs a phone shape is marked `data-hof-m` and one
    // media rule in the page sheet (HOF_PHONE_CSS) reshapes only those: wide grids and rows stack, many narrow columns
    // become two, wide side padding and gaps shrink, fixed widths fit. Above 760px nothing changes.
    const mark = (el, m) => el.setAttribute('data-hof-m', `${el.getAttribute('data-hof-m') ?? ''} ${m}`.trim())
    for (const el of document.querySelectorAll('#root *')) {
      const cs = getComputedStyle(el)
      const w = el.getBoundingClientRect().width
      if (cs.display === 'grid' || cs.display === 'inline-grid') {
        const tracks = cs.gridTemplateColumns.split(' ').map(parseFloat).filter((n) => !Number.isNaN(n))
        if (tracks.length >= 2) {
          if (tracks.length >= 4 && Math.min(...tracks) < 260) mark(el, 'two')
          // Stack a grid whose every column is a real column (an icon or chip beside its text stays side by side).
          else if (Math.min(...tracks) >= 120 && w > 420) mark(el, 'stack')
        }
      }
      if ((cs.display === 'flex' || cs.display === 'inline-flex') && cs.flexDirection === 'row' && el.children.length >= 2 && w > 400) {
        const kids = [...el.children].map((c) => c.getBoundingClientRect().width)
        if (Math.max(...kids) >= 280 && kids.length <= 4) mark(el, 'col')
        else if (cs.flexWrap === 'nowrap') mark(el, 'wrap')
      }
      if (parseFloat(cs.paddingLeft) >= 40 || parseFloat(cs.paddingRight) >= 40) mark(el, 'pad')
      if (parseFloat(cs.marginLeft) <= -24 || parseFloat(cs.marginRight) <= -24) mark(el, 'bleed')
      if (parseFloat(cs.rowGap) >= 48 || parseFloat(cs.columnGap) >= 48) mark(el, 'gap')
      if (el.style.width && parseFloat(el.style.width) > 360 && /px$/.test(el.style.width)) mark(el, 'fit')
      if (el.style.minWidth && parseFloat(el.style.minWidth) > 300) mark(el, 'fit')
      if (el.style.gridColumn || el.style.gridRow) mark(el, 'cell')
    }
    const root = document.getElementById('root').firstElementChild
    return { season: document.body.dataset.season, html: root.outerHTML }
  })
  await ctx.close()
  return out
}

const { JSDOM } = require('jsdom')

// Sections and parts built on the export's SAMPLE people, members, circles or dates. Each must be found.
const CUTS = [
  // The header's member chip is a sample member ("Dan K · Primary"): the site has no signed-in member to show.
  { page: '*', find: (r) => r.querySelector('header [data-hof-door="space"]') },
]

function finish(html) {
  const dom = new JSDOM(`<body>${html}</body>`)
  const doc = dom.window.document
  const root = doc.body.firstElementChild
  return { dom, doc, root }
}

// Every clickable becomes a link to its door; buttons keep their look (the export draws them with `all:unset`).
function linkify(doc, root) {
  for (const el of [...root.querySelectorAll('[data-hof-door]')]) {
    const door = el.getAttribute('data-hof-door')
    el.removeAttribute('data-hof-door')
    if (el.tagName === 'A') { el.setAttribute('href', `hof:${door}`); el.removeAttribute('target'); continue }
    const a = doc.createElement('a')
    for (const at of [...el.attributes]) if (!/^(type|aria-pressed|disabled)$/.test(at.name)) a.setAttribute(at.name, at.value)
    a.setAttribute('href', `hof:${door}`)
    const fix = a.getAttribute('data-hof-fix')
    if (fix) { a.removeAttribute('data-hof-fix'); a.setAttribute('style', `${a.getAttribute('style') ?? ''} ${fix}`.trim()) }
    a.innerHTML = el.innerHTML
    el.replaceWith(a)
  }
  // Plain links the export points at its own handoff pages.
  for (const a of [...root.querySelectorAll('a[href]')]) {
    const h = a.getAttribute('href')
    if (/Calendar\.html$/.test(h)) a.setAttribute('href', 'hof:calendar')
    else if (/Executive%20Overview\.html$|Executive Overview\.html$/.test(h)) (a.closest('a') ?? a).remove()
    else if (h === '#') a.setAttribute('href', 'hof:space')
  }
  for (const el of [...root.querySelectorAll('[aria-current]')]) el.removeAttribute('aria-current')
  for (const el of [...root.querySelectorAll('*')]) for (const at of [...el.attributes]) if (/^on/i.test(at.name)) el.removeAttribute(at.name)
}

const assets = new Set()
const inlined = new Map()
// The bundle draws the logo mark from a PNG it carries inline (base64) and the icons from vendor/lucide: both are served
// as files, byte for byte, instead of riding inside every page.
function localAssets(html) {
  html = html.replace(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g, (_, b64) => {
    const bytes = Buffer.from(b64, 'base64')
    const name = `mark-${createHash('sha1').update(bytes).digest('hex').slice(0, 8)}.png`
    inlined.set(`logo/${name}`, bytes)
    return `/sites/hearts-on-fire/logo/${name}`
  })
  html = html.replace(/http:\/\/hof\.export\/vendor\/lucide\/([a-z0-9-]+\.svg)/g, (_, f) => { assets.add(`vendor/lucide/${f}`); return `/sites/hearts-on-fire/icons/${f}` })
  return html.replace(/(?:\.\.\/\.\.\/)?assets\/(photos|logo)\/([A-Za-z0-9._-]+\.(?:jpg|png))/g, (_, dir, f) => { assets.add(`assets/${dir}/${f}`); return `/sites/hearts-on-fire/${dir}/${f}` })
}

const prefixNames = (() => {
  const css = ['colors', 'typography', 'spacing', 'shape', 'patterns', 'depth', 'base'].map((n) => readFileSync(join(DS, 'tokens', `${n}.css`), 'utf8')).join('\n')
  const contract = new Set(readFileSync(join(ROOT, 'lib/theme/block-contract-tokens.ts'), 'utf8').match(/CORE_TOKEN_NAMES = \[([\s\S]*?)\] as const/)[1].match(/'--[a-z0-9-]+'/g).map((n) => n.slice(1, -1)))
  return new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]).filter((n) => !contract.has(n)))
})()
export const prefix = (s) => s.replace(/--[a-z0-9-]+(?![a-z0-9-])/gi, (n) => (prefixNames.has(n) ? `--hf-${n.slice(2)}` : n))
// React writes `all: unset` through the CSSOM, which spells it out as every longhand set to unset: fold it back to
// the one declaration the export wrote (any property the export sets after it keeps its own value).
const foldUnset = (s) => s.replace(/style="([^"]*)"/g, (m, css) => {
  const decls = css.split(/;\s*/).filter(Boolean)
  const unset = decls.filter((d) => /:\s*unset$/.test(d))
  if (unset.length < 100) return m
  return `style="all: unset; ${decls.filter((d) => !/:\s*unset$/.test(d)).join('; ')};"`
})
const tidy = (s) => prefix(localAssets(foldUnset(s))).replace(/What(['’])s on\b/g, 'What$1s happening')

const browser = await pw.chromium.launch()
const out = { frame: '', header: {}, footer: '', strip: {}, pages: {}, season: {}, beat: {}, year: {} }
const BASE_DATE = MODULE_DATES.sagittarius
const prep = (html) => { const { doc, root } = finish(html); return { doc, root } }
const cutAll = (doc, root, slug) => {
  for (const c of CUTS) {
    const el = c.find(root)
    if (!el) throw new Error(`cut not found on ${slug}`)
    if (c.slot) el.replaceWith(doc.createComment(`hof:${c.slot}`)); else el.remove()
  }
}
const part = (doc, root, name) => {
  const el = root.querySelector(`[data-hof-var="${name}"]`)
  if (!el) throw new Error(`no ${name} part`)
  return el
}
for (const [slug, p] of Object.entries(PAGES)) {
  const { doc, root } = prep((await render(browser, p.screen, { date: BASE_DATE })).html)
  cutAll(doc, root, slug)
  linkify(doc, root)
  out.header[slug] = tidy(root.querySelector('header').outerHTML)
  if (slug === 'home') {
    out.footer = tidy(root.querySelector('footer').outerHTML)
    const frame = root.cloneNode(false)
    out.frame = tidy(frame.outerHTML).replace(/<\/div>$/, '')
  }
  part(doc, root, 'strip').replaceWith(doc.createComment('hof:strip'))
  for (const name of ['season', 'beat', 'year']) { const el = root.querySelector(`[data-hof-var="${name}"]`); if (el) el.replaceWith(doc.createComment(`hof:${name}`)) }
  out.pages[slug] = { title: p.title, description: p.description, html: tidy(root.querySelector('main').outerHTML) }
  console.log(`${slug}: main ${out.pages[slug].html.length}`)
}
// The date-led parts, once per module: the season strip (every page) and Home's "This season".
for (const [mod, date] of Object.entries(MODULE_DATES)) {
  const { doc, root } = prep((await render(browser, 'home', { date })).html)
  cutAll(doc, root, 'home')
  linkify(doc, root)
  out.strip[mod] = tidy(part(doc, root, 'strip').outerHTML)
  out.season[mod] = tidy(part(doc, root, 'season').outerHTML)
}
// The local-state parts, once per state: Program's five beats and the Year's four seasons.
for (const [kind, screen] of [['beat', 'program'], ['season', 'year']]) {
  for (const st of STATE_EDITS[kind].states) {
    const { doc, root } = prep((await render(browser, screen, { date: BASE_DATE, state: { [kind]: st } })).html)
    linkify(doc, root)
    const el = part(doc, root, kind === 'beat' ? 'beat' : 'year')
    ;(kind === 'beat' ? out.beat : out.year)[st] = tidy(el.outerHTML)
  }
}
await browser.close()
for (const [rel, bytes] of inlined) { mkdirSync(dirname(join(ROOT, PUBLIC, rel)), { recursive: true }); writeFileSync(join(ROOT, PUBLIC, rel), bytes) }
for (const a of assets) {
  const to = join(ROOT, PUBLIC, a.replace(/^assets\//, '').replace(/^vendor\/lucide\//, 'icons/'))
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(join(DS, a), to)
}
const S = (v) => JSON.stringify(v)
const body = `// GENERATED by scripts/hof-port-pages.mjs from the Hearts on Fire design export's website screens (website/app). Do not edit by hand:
// re-run the port. A plain module (never 'use client'): the server page reads it. Links read \`hof:<door>\`; hearts-on-fire-public.tsx resolves them.

export const HOF_PAGE_SLUGS = ${S(Object.keys(PAGES))} as const
export type HofPage = (typeof HOF_PAGE_SLUGS)[number]
export const HOF_MODULES = ${S(Object.keys(MODULE_DATES))} as const
export type HofModule = (typeof HOF_MODULES)[number]

/** The page frame (the export's Shell root), opened; the server closes it. */
export const HOF_FRAME = ${S(out.frame)}
export const HOF_HEADER: Record<HofPage, string> = ${S(out.header)}
export const HOF_FOOTER = ${S(out.footer)}
/** The season strip under the header, per module (the export reads today's date). */
export const HOF_STRIP: Record<HofModule, string> = ${S(out.strip)}
/** Home's "This season", per module. */
export const HOF_SEASON: Record<HofModule, string> = ${S(out.season)}
/** Program's PULSE beats, one per selected beat (the export opens on 2, Lead). */
export const HOF_BEAT: string[] = ${S(STATE_EDITS.beat.states.map((b) => out.beat[b]))}
/** The Year's sticky season ring, one per season. */
export const HOF_YEAR: Record<'winter' | 'spring' | 'summer' | 'fall', string> = ${S(out.year)}

export const HOF_PAGES: Record<HofPage, { title: string; description: string; html: string }> = ${JSON.stringify(out.pages, null, 1)}
`
writeFileSync(join(ROOT, 'components/sites/hearts-on-fire-pages.ts'), body)
writeFileSync('/tmp/hof-port-out.json', JSON.stringify(out))
console.log('assets', assets.size + inlined.size, 'module', body.length)
