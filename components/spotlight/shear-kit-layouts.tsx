import { SHEAR_TOKENS_CSS } from '@/lib/theme/shear'
import type { ShearKitLayoutId } from '@/lib/spotlight/layouts'
import type { ShearSpotlightContent } from '@/lib/spotlight/shear-space-page'

// THE SHEAR SPOTLIGHT: the six phone looks of the "Shear Karma" design system's Spotlight component (Stack, Card wall, Story,
// Calendar first, Shop front, Profile), each in the door style the design pairs it with (Stack, Story and Shop front: buttons, the
// first the sage pill; Card wall: photo cards; Calendar first and Profile: serif text rows). One raised paper sheet with grain and a
// soft contact shadow on the linen ground; a forest band with the leaf texture at the top and the wreath in a ringed chip hanging
// off it (Story: one arched photograph; Profile: the arched portrait). The next-up ticket and Calendar first draw only the Space's
// real upcoming gatherings; with none, the ticket is left out and the calendar says what is coming. The CSS is the design system's
// own (its components/bundle.css SPOTLIGHT block) on the theme's --shk- tokens, scoped to this page: the core theme is never touched.
// The faces (Playfair, Mona Sans) come from the router's wrapper (themed-space-spotlight.tsx), the way Travel's do.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const MON = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' })
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' })
const WHEN = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', hour: 'numeric', minute: '2-digit' })

const PHOTO = (n: string) => `/sites/shear/photos/${n}.webp`
const HERO = PHOTO('hero-knit-portrait')
const PROFILE = PHOTO('golden-hour-profile')
const LEAF = PHOTO('leaf-blades')
const MARK = '/sites/shear/logo/shear-karma-mark-ink.webp'

type Look = 'stack' | 'card-wall' | 'story' | 'calendar-first' | 'shop-front' | 'profile'
type Door = 'button' | 'card' | 'text'
const DOOR_OF: Record<Look, Door> = { stack: 'button', 'card-wall': 'card', story: 'button', 'calendar-first': 'text', 'shop-front': 'button', profile: 'text' }

const A = '[data-house-theme="shear"]'
const CSS = `.shk-sp { background: var(--shk-bg); padding: var(--shk-space-6) var(--shk-space-3); display: grid; place-items: start center; }.shk-sp__sheet { position: relative; width: 100%; max-width: 420px; border-radius: 28px; overflow: hidden; background-color: var(--shk-surface); background-image: var(--shk-grain); background-size: var(--shk-grain-size); background-blend-mode: soft-light; box-shadow: var(--shk-shadow-edge), var(--shk-shadow-soft); }.shk-sp__band { position: relative; height: 148px; background: var(--shk-deep); overflow: hidden; isolation: isolate; }.shk-sp__band img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: .78; z-index: -3; }.shk-sp__band::before { content: ""; position: absolute; inset: 0; z-index: -2; background: radial-gradient(120% 90% at 50% -20%, rgba(244, 239, 229, .16), transparent 60%), linear-gradient(180deg, rgba(21, 33, 26, .25), rgba(21, 33, 26, .7)); }.shk-sp__band::after { content: ""; position: absolute; inset: 0; z-index: -1; background-image: var(--shk-grain); background-size: var(--shk-grain-size); mix-blend-mode: soft-light; opacity: var(--shk-grain-deep-x, .9); }.shk-sp__ring, .shk-sp__avatar { position: relative; z-index: 1; display: grid; place-items: center; margin: -58px auto 0; }.shk-sp__ring { width: 116px; height: 116px; border-radius: 50%; background-color: var(--shk-surface); background-image: var(--shk-grain); background-size: var(--shk-grain-size); background-blend-mode: soft-light; box-shadow: 0 0 0 6px var(--shk-surface), 0 0 0 7px var(--shk-line), var(--shk-shadow-lift); }.shk-sp__logo { width: 84px; height: 84px; }.shk-sp__avatar { width: 120px; aspect-ratio: 4 / 5; overflow: hidden; border-radius: var(--shk-radius-pill) var(--shk-radius-pill) var(--shk-radius-md) var(--shk-radius-md); margin-top: -96px; box-shadow: 0 0 0 5px var(--shk-surface), var(--shk-shadow-lift); }.shk-sp__avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }.shk-sp__story { position: relative; aspect-ratio: 4 / 4.4; overflow: hidden; border-radius: 0 0 var(--shk-radius-pill) var(--shk-radius-pill); }.shk-sp__story img { width: 100%; height: 100%; object-fit: cover; display: block; }.shk-sp__storyveil { position: absolute; inset: 0; background: radial-gradient(120% 70% at 50% -10%, rgba(244, 239, 229, .18), transparent 60%), radial-gradient(140% 120% at 50% 50%, transparent 55%, rgba(5, 9, 6, .3)), var(--shk-grain) 0 0 / var(--shk-grain-size); mix-blend-mode: soft-light; }.shk-sp__body { display: flex; flex-direction: column; align-items: center; text-align: center; gap: var(--shk-space-3); padding: 20px var(--shk-space-6) var(--shk-space-6); }.shk-sp__kicker { margin: var(--shk-space-1) 0 0; font: 600 10px/14px var(--shk-font-sans); letter-spacing: .26em; text-transform: uppercase; font-stretch: 125%; color: var(--shk-primary); }.shk-sp__name { margin: 0; font-family: var(--shk-font-display); font-weight: 300; font-size: 36px; line-height: 40px; letter-spacing: -.01em; font-variation-settings: "opsz" 1200, "wdth" 112.5; }.shk-sp__tag { margin: 0; font: 400 15px/24px var(--shk-font-sans); color: var(--shk-ink-muted); max-width: 30ch; }.shk-sp__socials { display: flex; gap: var(--shk-space-2); margin: var(--shk-space-1) 0 var(--shk-space-2); }.shk-sp__soc { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; color: var(--shk-primary); background: var(--shk-primary-soft); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--shk-primary) 14%, transparent); transition: background var(--shk-dur-quick) var(--shk-ease-breath), color var(--shk-dur-quick) var(--shk-ease-breath), transform var(--shk-dur-calm) var(--shk-ease-settle); }.shk-sp__soc:hover { background: var(--shk-primary); color: var(--shk-on-primary); transform: translateY(-2px); }.shk-sp__soc:focus-visible, .shk-door:focus-visible, .shk-sp__feature:focus-visible, .shk-sp__dates a:focus-visible, .shk-sp__prod:focus-visible { outline: 2px solid var(--shk-focus); outline-offset: 3px; }.shk-door__arw { display: inline-block; transition: transform var(--shk-dur-calm) var(--shk-ease-breath); }.shk-door:hover .shk-door__arw, .shk-sp__feature:hover .shk-door__arw, .shk-sp__dates a:hover .shk-door__arw { transform: translateX(4px); }.shk-sp__feature { width: 100%; display: grid; grid-template-columns: 56px 1fr auto; gap: var(--shk-space-4); align-items: center; padding: var(--shk-space-3) var(--shk-space-4) var(--shk-space-3) var(--shk-space-3); border-radius: var(--shk-radius-md); background: var(--shk-clay-soft); color: var(--shk-ink); text-decoration: none; text-align: left; box-shadow: var(--shk-shadow-edge); }.shk-sp__fdate, .shk-sp__dtile { display: grid; place-content: center; text-align: center; width: 56px; height: 60px; border-radius: 14px; background: var(--shk-surface); box-shadow: var(--shk-shadow-edge); }.shk-sp__fdate span, .shk-sp__dtile span { font: 600 10px/12px var(--shk-font-sans); letter-spacing: .2em; text-transform: uppercase; color: var(--shk-clay); }.shk-sp__fdate b, .shk-sp__dtile b { font-family: var(--shk-font-display); font-weight: 300; font-size: 26px; line-height: 30px; color: var(--shk-clay); }.shk-sp__ftext, .shk-sp__dtext { display: flex; flex-direction: column; gap: 2px; min-width: 0; }.shk-sp__fk { font: 600 10px/14px var(--shk-font-sans); letter-spacing: .22em; text-transform: uppercase; color: var(--shk-clay); }.shk-sp__ft, .shk-sp__dt { font-family: var(--shk-font-display); font-size: 18px; line-height: 24px; font-variation-settings: "opsz" 72, "wdth" 104; }.shk-sp__fm, .shk-sp__dm { font: 400 13px/20px var(--shk-font-sans); color: var(--shk-ink-muted); }.shk-sp__doors { width: 100%; display: flex; flex-direction: column; gap: var(--shk-space-3); margin-top: var(--shk-space-1); }.shk-door { color: inherit; text-decoration: none; transition: transform var(--shk-dur-calm) var(--shk-ease-settle), background var(--shk-dur-quick) var(--shk-ease-breath), box-shadow var(--shk-dur-calm) var(--shk-ease-breath); }.shk-door--button { display: flex; align-items: center; justify-content: space-between; gap: var(--shk-space-3); padding: 16px 22px 16px 26px; border-radius: var(--shk-radius-pill); background-color: var(--shk-bg); background-image: var(--shk-grain); background-size: var(--shk-grain-size); background-blend-mode: soft-light; box-shadow: var(--shk-shadow-edge), inset 0 0 0 1px var(--shk-line); font: 600 15px/20px var(--shk-font-sans); }.shk-door--button.is-first { background-color: var(--shk-primary); background-image: none; color: var(--shk-on-primary); box-shadow: var(--shk-shadow-button), var(--shk-shadow-soft); }.shk-door--button:hover { transform: translateY(-2px); box-shadow: var(--shk-shadow-edge), var(--shk-shadow-lift); }.shk-door--button.is-first:hover { box-shadow: var(--shk-shadow-button), var(--shk-shadow-lift); }.shk-sp--door-card .shk-sp__doors, .shk-sp--card-wall .shk-sp__doors { display: grid; grid-template-columns: 1fr 1fr; }.shk-door--card { display: flex; flex-direction: column; gap: 2px; text-align: left; padding: var(--shk-space-2) var(--shk-space-2) var(--shk-space-3); border-radius: var(--shk-radius-md); background-color: var(--shk-bg); background-image: var(--shk-grain); background-size: var(--shk-grain-size); background-blend-mode: soft-light; box-shadow: var(--shk-shadow-edge), var(--shk-shadow-soft); }.shk-door--card:hover { transform: translateY(-2px); box-shadow: var(--shk-shadow-edge), var(--shk-shadow-lift); }.shk-door__img { display: block; aspect-ratio: 1; border-radius: calc(var(--shk-radius-md) - 6px); overflow: hidden; background: var(--shk-primary-soft); margin-bottom: var(--shk-space-2); box-shadow: var(--shk-shadow-photo); }.shk-door__img img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform var(--shk-dur-breath) var(--shk-ease-settle); }.shk-door--card:hover .shk-door__img img { transform: scale(1.04); }.shk-door--card .shk-door__l, .shk-door--card .shk-door__s { padding: 0 var(--shk-space-1); }.shk-door__l { display: block; font-family: var(--shk-font-display); font-size: 18px; line-height: 24px; font-variation-settings: "opsz" 72, "wdth" 104; }.shk-door__s { display: block; font: 400 13px/20px var(--shk-font-sans); color: var(--shk-ink-muted); }.shk-door--text { display: flex; align-items: center; justify-content: space-between; gap: var(--shk-space-3); padding: var(--shk-space-4) var(--shk-space-2); border-bottom: 1px solid var(--shk-line); text-align: left; }.shk-door--text:first-child { border-top: 1px solid var(--shk-line); }.shk-door--text:hover { color: var(--shk-primary); padding-left: var(--shk-space-3); }.shk-door--text .shk-door__l { font-size: 20px; }.shk-sp__dates { width: 100%; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--shk-space-2); }.shk-sp__dates a { display: grid; grid-template-columns: 56px 1fr auto; gap: var(--shk-space-4); align-items: center; padding: var(--shk-space-2) var(--shk-space-4) var(--shk-space-2) var(--shk-space-2); border-radius: var(--shk-radius-md); background: var(--shk-bg); color: inherit; text-decoration: none; text-align: left; box-shadow: var(--shk-shadow-edge), inset 0 0 0 1px var(--shk-line); transition: transform var(--shk-dur-calm) var(--shk-ease-settle), box-shadow var(--shk-dur-calm) var(--shk-ease-breath); }.shk-sp__dates a:hover { transform: translateY(-2px); box-shadow: var(--shk-shadow-edge), var(--shk-shadow-soft); }.shk-sp__dtile { background: var(--shk-clay-soft); box-shadow: none; }.shk-sp__shop { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: var(--shk-space-3); }.shk-sp__prod { display: flex; flex-direction: column; gap: 2px; padding: var(--shk-space-2) var(--shk-space-2) var(--shk-space-3); border-radius: var(--shk-radius-md); background: var(--shk-bg); box-shadow: var(--shk-shadow-edge), var(--shk-shadow-soft); color: inherit; text-decoration: none; text-align: left; transition: transform var(--shk-dur-calm) var(--shk-ease-settle), box-shadow var(--shk-dur-calm) var(--shk-ease-breath); }.shk-sp__prod:hover { transform: translateY(-2px); box-shadow: var(--shk-shadow-edge), var(--shk-shadow-lift); }.shk-sp__pimg { display: grid; place-items: center; aspect-ratio: 1; border-radius: calc(var(--shk-radius-md) - 6px); overflow: hidden; background: var(--shk-surface-sand, var(--shk-sand-100)); margin-bottom: var(--shk-space-2); }.shk-sp__pimg img { width: 100%; height: 100%; object-fit: cover; display: block; }.shk-sp__pimg .shk-sp__pmark { width: 56%; height: auto; object-fit: contain; }.shk-sp__pt { padding: 0 var(--shk-space-1); font-family: var(--shk-font-display); font-size: 17px; line-height: 22px; }.shk-sp__prod .shk-sp__price { padding: 0 var(--shk-space-1); font-size: 18px; }.shk-sp__more { font: 500 14px/20px var(--shk-font-sans); align-self: center; margin-top: var(--shk-space-1); }.shk-sp__foot { margin: var(--shk-space-3) 0 0; font: 600 10px/14px var(--shk-font-sans); letter-spacing: .26em; text-transform: uppercase; font-stretch: 125%; color: var(--shk-ink-subtle); }.shk-sp__credit { margin: 0; font: 500 11px/16px var(--shk-font-sans); color: var(--shk-ink-subtle); }@media (prefers-reduced-motion: reduce) {.shk-door, .shk-door__arw, .shk-door__img img, .shk-sp__soc, .shk-sp__dates a, .shk-sp__prod, .sk-steps__item, .sk-lib { transition: none; }}`
const PAGE_CSS = `${A}.shk-spage{min-height:100vh;min-height:100dvh;background:var(--shk-bg)}${A} .shk-sp{min-height:100vh;min-height:100dvh;box-sizing:border-box}${A} .shk-sp a{text-decoration:none}${A} .shk-sp :is(h1,h2,h3){color:inherit}`
const SCOPED = CSS.replace(/(^|[{}])([^{}@]+)\{/g, (_m, end: string, sel: string) => `${end}${sel.split(',').map((s) => `${A} ${s.trim()}`).join(',')}{`)

const ARW = '<span class="shk-door__arw" aria-hidden="true">&rarr;</span>'
const ICON: Record<'map' | 'calendar' | 'book', string> = {
  map: '<path d="M12 21s-7-6.3-7-11a7 7 0 0 1 14 0c0 4.7-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  book: '<path d="M12 3l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L12 15.4 6.9 18.2l1.2-5.6L4 8.8l5.6-.6z"/>',
}

interface DoorSpec { label: string; sub: string; href: string; image: string }

export function shearSpotlightHtml(look: Look, c: ShearSpotlightContent): string {
  const door = DOOR_OF[look]
  const d = c.doors
  const doors: DoorSpec[] = look === 'card-wall'
    ? [
        { label: 'Book a visit', sub: 'Salon, spa, healing', href: d.book, image: HERO },
        { label: 'Memberships', sub: 'A little care, every month', href: d.memberships, image: PROFILE },
        { label: 'Gift cards', sub: 'Give a visit', href: d.gifts, image: LEAF },
        { label: 'Gatherings', sub: 'Sound, circles and training', href: d.gatherings, image: HERO },
      ]
    : [
        { label: 'Book a visit', sub: 'Salon, spa, healing', href: d.book, image: '' },
        { label: 'The salon', sub: 'Non-toxic colour and cuts', href: d.salon, image: '' },
        { label: 'Memberships and gifts', sub: 'Plans, packages and gift cards', href: d.memberships, image: '' },
        { label: 'The Collective', sub: 'Practitioners who share our rooms', href: d.collective, image: '' },
      ]
  const doorHtml = (x: DoorSpec, i: number) => {
    if (door === 'text') return `<a class="shk-door shk-door--text" href="${esc(x.href)}"><span><span class="shk-door__l">${esc(x.label)}</span><span class="shk-door__s">${esc(x.sub)}</span></span>${ARW}</a>`
    if (door === 'card') return `<a class="shk-door shk-door--card" href="${esc(x.href)}"><span class="shk-door__img"><img src="${x.image}" alt="" loading="lazy"></span><span class="shk-door__l">${esc(x.label)}</span><span class="shk-door__s">${esc(x.sub)}</span></a>`
    return `<a class="shk-door shk-door--button${i === 0 ? ' is-first' : ''}" href="${esc(x.href)}"><span>${esc(x.label)}</span>${ARW}</a>`
  }
  const next = c.events[0]
  const feature = next && (look === 'stack' || look === 'profile')
    ? `<a class="shk-sp__feature" href="${esc(next.href)}"><span class="shk-sp__fdate"><span>${esc(MON.format(new Date(next.startsAt)))}</span><b>${esc(DAY.format(new Date(next.startsAt)))}</b></span><span class="shk-sp__ftext"><span class="shk-sp__fk">Next gathering</span><span class="shk-sp__ft">${esc(next.title)}</span><span class="shk-sp__fm">${esc([WHEN.format(new Date(next.startsAt)), next.place].filter(Boolean).join(' · '))}</span></span>${ARW}</a>`
    : ''
  const calendar = look === 'calendar-first'
    ? `<ul class="shk-sp__dates">${c.events.length
        ? c.events.slice(0, 4).map((e) => { const at = new Date(e.startsAt); return `<li><a href="${esc(e.href)}"><span class="shk-sp__dtile"><span>${esc(MON.format(at))}</span><b>${esc(DAY.format(at))}</b></span><span class="shk-sp__dtext"><span class="shk-sp__dt">${esc(e.title)}</span><span class="shk-sp__dm">${esc([WHEN.format(at), e.place].filter(Boolean).join(' · '))}</span></span>${ARW}</a></li>` }).join('')
        : `<li><a href="${esc(d.gatherings)}"><span class="shk-sp__dtile"><span>Soon</span><b>&#10086;</b></span><span class="shk-sp__dtext"><span class="shk-sp__dt">New dates are on the way</span><span class="shk-sp__dm">Sound baths, circles and training</span></span>${ARW}</a></li>`}</ul>`
    : ''
  const shop = look === 'shop-front'
    ? `<div class="shk-sp__shop">${[
        ['Gift cards', d.gifts, ''], ['Memberships', d.memberships, PROFILE], ['Packages', d.memberships, LEAF], ['The Journey', d.memberships, HERO],
      ].map(([t, h, im]) => `<a class="shk-sp__prod" href="${esc(h)}"><span class="shk-sp__pimg">${im ? `<img src="${im}" alt="" loading="lazy">` : `<img src="${MARK}" alt="" class="shk-sp__pmark">`}</span><span class="shk-sp__pt">${esc(t)}</span></a>`).join('')}</div>`
    : ''
  const social = ([['book', d.book, 'Book'], ['calendar', d.gatherings, 'Gatherings'], ['map', d.visit, 'Visit']] as const)
    .map(([k, h, l]) => `<a class="shk-sp__soc" href="${esc(h)}" aria-label="${l}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg></a>`).join('')
  const top = look === 'story'
    ? `<div class="shk-sp__story"><img src="${HERO}" alt=""><span class="shk-sp__storyveil"></span></div>`
    : look === 'profile'
      ? `<div class="shk-sp__band"><img src="${LEAF}" alt=""></div><span class="shk-sp__avatar"><img src="${HERO}" alt=""></span>`
      : `<div class="shk-sp__band"><img src="${LEAF}" alt=""></div><span class="shk-sp__ring"><img class="shk-sp__logo" src="${MARK}" alt="${esc(c.name)}"></span>`
  const nav = look === 'story'
    ? `<a class="shk-door shk-door--button is-first" href="${esc(d.book)}"><span>Book a visit</span>${ARW}</a><a class="shk-sp__link shk-sp__more" href="${esc(d.home)}">Everything else</a>`
    : doors.map(doorHtml).join('')
  return `<div class="shk-sp shk-sp--${look} shk-sp--door-${door}"><div class="shk-sp__sheet">${top}<div class="shk-sp__body">` +
    `<p class="shk-sp__kicker">Salon · Spa · Healing</p><h1 class="shk-sp__name">${esc(c.name)}</h1><p class="shk-sp__tag">${esc(c.tagline)}</p>` +
    `<div class="shk-sp__socials">${social}</div>${feature}${calendar}${shop}<nav class="shk-sp__doors" aria-label="Links">${nav}</nav>` +
    `<p class="shk-sp__credit">Built on Frequency</p></div></div></div>`
}

export function ShearKitSpotlightLayout({ layout, content }: { layout: ShearKitLayoutId; content: ShearSpotlightContent }) {
  const name = (layout.split(':')[1] ?? 'stack') as Look
  const look: Look = name in DOOR_OF ? name : 'stack'
  return <div>
    <style>{`${SHEAR_TOKENS_CSS}${SCOPED}${PAGE_CSS}`}</style>
    <div className="shk-spage" data-house-theme="shear" dangerouslySetInnerHTML={{ __html: shearSpotlightHtml(look, content) }} />
  </div>
}
