'use client'

import { useId, useRef, useState } from 'react'

// All destinations belong to the Collective's own website. Keep the host prefix
// for Frequency previews and the empty prefix for the standalone site.
const areas = {
  practitioners: {
    name: 'Practitioners', note: 'Find a private session', action: 'Meet the practitioners',
    icon: 'M14 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM4 21v-1a6.5 6.5 0 1 1 13 0v1M17 4a3.5 3.5 0 0 1 0 7m1 3a6 6 0 0 1 3 6',
    lead: 'Read about each practitioner’s work, then tell us who you’d like to meet.',
    details: [
      ['Bodywork and movement', 'Explore therapeutic massage with Michelle René or movement and sound with Michelle Bulda.'],
      ['Meditation and Reiki', 'Meet Sharla Fagan for guided meditation or Chrystal Higgins for Reiki training.'],
      ['Relationships and grief', 'Juliana Robey works with individuals and couples. Kacie Lee Sears pairs reflection with handmade jewelry.'],
    ],
  },
  gatherings: {
    name: 'Gatherings', note: 'See the Collective calendar', action: 'View the calendar',
    icon: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM8 3v4m8-4v4M3 10h18M7 14h1m3 0h1m3 0h1m-9 3h1m3 0h1',
    lead: 'Choose a date on the calendar for the facilitator, time and registration details.',
    details: [
      ['Move or rest', 'Join a gentle Hatha yoga class or settle onto a mat for a gong bath.'],
      ['Sit in a circle', 'Meet a small group for conversation and reflection. Ask about the next gathering if no date is listed.'],
    ],
  },
  workshops: {
    name: 'Workshops', note: 'Learn in a small group', action: 'Explore workshops',
    icon: 'M12 7Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 2v13M5 9l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1',
    lead: 'Try a practice with a teacher, ask questions and learn alongside other people.',
    details: [
      ['Reiki Level 1', 'Chrystal Higgins guides students through their first hands-on practice.'],
      ['Protecting Your Energetic Space', 'Practice setting a boundary with Sharla Fagan using situations from everyday life.'],
      ['Before you attend', 'Ask about dates, tuition and accessibility for the workshop you’re interested in.'],
    ],
  },
  shop: {
    name: 'Collective shop', note: 'Handmade pieces and sessions', action: 'Browse the shop',
    icon: 'M5 8h14l2 13H3ZM9 10V6a3 3 0 1 1 6 0v4',
    lead: 'Browse what our members make and offer. Each practitioner can confirm pricing, timing and pickup.',
    details: [
      ['Peace of Heart', 'Kacie makes a copper or silver pendant after a private conversation. You meet again for a closing ceremony.'],
      ['Sessions and reading', 'Find bodywork, individual coaching, a three-hour couples session and a book about relationships.'],
    ],
  },
  rooms: {
    name: 'Room rentals', note: 'For one client or a group', action: 'Check room times',
    icon: 'M4 21V10a8 8 0 0 1 16 0v11M2 21h20M8 21V10a4 4 0 0 1 8 0v11m-3-6h.2',
    lead: 'Choose the space that fits your session. You can rent by the hour without joining the Collective.',
    details: [
      ['Main gathering room', 'Teach a class, host a circle or lead a sound bath. The hourly rate is $100, or $50 for members.'],
      ['Private rooms', 'Choose a room for a one-to-one session. The hourly rate is $45, or $20 for members. Select a time to hold it for staff review.'],
    ],
  },
  memberships: {
    name: 'Membership', note: 'Practitioner rates and benefits', action: 'See membership details',
    icon: 'M14 13a5.7 5.7 0 1 0-3-3L3 18v3h4v-3h3v-2l4-3M17 7h.1',
    lead: 'If you see clients or teach here regularly, compare the monthly plan with hourly room rentals.',
    details: [
      ['Practitioner membership', 'The $49 monthly plan includes priority reservations, setup time and member room rates.'],
      ['Practice setup', 'Ask us about a Spotlight profile, your own website and online booking. The optional software is priced separately.'],
    ],
  },
  collective: {
    name: 'Host a gathering', note: 'Plan a class, circle or event', action: 'Send a hosting request',
    icon: 'M10 4q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9ZM18 2q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4Zm1 15v4m-2-2h4',
    lead: 'Tell us what you’d like to bring to the room, from a single gathering to a regular class.',
    details: [
      ['Share the details', 'Include your date, start and end times, expected attendance, co-hosts and setup needs.'],
      ['Wait for confirmation', 'We’ll check the room and timing with you. Wait for a confirmed date before inviting your guests.'],
    ],
  },
  visit: {
    name: 'Plan a visit', note: 'Directions and inquiries', action: 'Get directions or write to us',
    icon: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    lead: 'Find us at 2810 Pio Pico Drive, Suite B, in Carlsbad, California.',
    details: [
      ['When to arrive', 'We welcome guests by appointment and for scheduled events. Check your confirmation for the arrival time.'],
      ['Questions before your visit', 'Send us the practitioner’s name, the date or the offering you have in mind so we can connect you with the right person.'],
    ],
  },
} as const

type Area = keyof typeof areas
const paths: { title: string; places: Area[] }[] = [
  { title: 'I’d like a private session', places: ['practitioners', 'shop'] },
  { title: 'I’d like to join a group', places: ['gatherings', 'workshops'] },
  { title: 'I need a room for my practice', places: ['rooms', 'memberships'] },
  { title: 'I’m bringing people together', places: ['collective', 'visit'] },
]

function LineIcon({ d }: { d: string }) {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
}

const forward = 'M4 12h16m-6-6 6 6-6 6'


export function ShearCollectiveMap({ siteBase }: { siteBase: string }) {
  const id = useId()
  const ref = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState<Area | null>(null)
  const area = selected && areas[selected]
  const url = (key: Area) => siteBase.replace(/\/+$/, '') + '/' + key

  function open(key: Area | null) {
    setSelected(key)
    const panel = ref.current
    if (!panel) return
    if (!panel.open) panel.showModal()
    panel.scrollTop = 0
    panel.querySelector('button')?.focus()
  }

  return (
    <section className="shk-map" aria-labelledby={id}>
      <style>{css}</style>
      <div className="sm-heading">
        <span className="sm-label">Shear Karma · Carlsbad</span>
        <h1 id={id}>Healing Collective <em>Map</em></h1>
        <p>Choose an area for details, or use “Start here” to plan your visit.</p>
      </div>
      <div className="sm-grid">
        <svg className="sm-lines" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          {[0, 1].map((side) => <g key={side} transform={side ? 'translate(1000 0) scale(-1 1)' : undefined}>
            <path d="M310 125 C340 125 354 235 386 235 M310 375 C330 375 345 415 366 415 M310 625 C333 625 340 604 366 604 M310 875 C334 875 341 803 366 803" />
          </g>)}
        </svg>
        <button type="button" className="sm-arch" onClick={() => open(null)} aria-haspopup="dialog" aria-controls={id + '-panel'}>
          <span className="sm-mark" aria-hidden="true" />
          <span className="sm-title">Find your <em>way</em></span>
          <span className="sm-label">Start here <LineIcon d={forward} /></span>
        </button>
        {(Object.keys(areas) as Area[]).map((key) => (
          <div className="sm-node" key={key}>
            <button type="button" className="sm-open" onClick={() => open(key)} aria-haspopup="dialog" aria-controls={id + '-panel'}>
              <span className="sm-icon"><LineIcon d={areas[key].icon} /></span>
              <span><span className="sm-name">{areas[key].name}</span><span className="sm-note">{areas[key].note}</span></span>
            </button>
            <a className="sm-go" aria-label={areas[key].action} title={areas[key].action} href={url(key)}><LineIcon d={forward} /></a>
          </div>
        ))}
      </div>
      <dialog id={id + '-panel'} ref={ref} aria-labelledby={id + '-title'} onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.currentTarget.close()
      }}>
        <div className="sm-bar">
          <span className="sm-label">Healing Collective</span>
          <button type="button" aria-label="Close guide" onClick={() => ref.current?.close()}><LineIcon d="m6 6 12 12M18 6 6 18" /></button>
        </div>
        <div className="sm-body">
          <h2 id={id + '-title'}>{area ? area.name : 'Where would you like to begin?'}</h2>
          {area && selected ? (
            <>
              <p>{area.lead}</p>
              <dl>{area.details.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
              <a className="sm-primary" href={url(selected)}>{area.action}<LineIcon d={forward} /></a>
              <button type="button" className="sm-return" onClick={() => open(null)}>Explore other paths</button>
            </>
          ) : paths.map(({ title, places }) => (
            <div className="sm-path" key={title}>
              <h3>{title}</h3>
              {places.map((key) => <button type="button" key={key} onClick={() => open(key)}>{areas[key].action}<LineIcon d={forward} /></button>)}
            </div>
          ))}
        </div>
      </dialog>
    </section>
  )
}

const css = `
.shk-map{max-width:calc(var(--shk-container) + 2 * var(--shk-gutter));padding:clamp(34px,5vw,72px) var(--shk-gutter) var(--shk-section);margin:auto;color:var(--shk-ink);font:430 var(--shk-type-body)/var(--shk-lead-body) var(--shk-font-sans)}
.shk-map :is(button,a){appearance:none;cursor:pointer;color:inherit;border:0;background:none;padding:0;font:inherit;text-decoration:none;transition:color var(--shk-dur-quick),background var(--shk-dur-quick)}
.shk-map :is(button,a):focus-visible{outline:2px solid var(--shk-focus);outline-offset:3px}
.shk-map .sm-heading{text-align:center;margin-bottom:clamp(28px,4vw,48px)}
.shk-map .sm-label{font-size:var(--shk-type-label);letter-spacing:var(--shk-label-track);font-stretch:var(--shk-label-stretch);color:var(--shk-primary);font-weight:560;text-transform:uppercase}
.shk-map :is(h1,h2,.sm-title){font:var(--shk-display-weight) var(--shk-type-display)/1.04 var(--shk-font-display);font-variation-settings:var(--shk-display-axes);letter-spacing:-.018em;margin:var(--shk-space-3) 0 var(--shk-space-4);text-wrap:balance}
.shk-map em{font-style:italic;font-variation-settings:var(--shk-italic-axes);color:var(--shk-primary)}
.shk-map p,.shk-map dd{color:var(--shk-ink-muted);margin:0;text-wrap:pretty}
.shk-map .sm-grid{display:grid;position:relative;grid-template-columns:31% 38% 31%;grid-template-rows:repeat(4,minmax(106px,1fr));grid-auto-flow:column;row-gap:20px;isolation:isolate}
.shk-map .sm-lines{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}
.shk-map .sm-lines path{vector-effect:non-scaling-stroke;stroke:var(--shk-line-strong);stroke-width:1.2;fill:none}
.shk-map .sm-arch{grid-area:1/2/5/3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;place-self:center;width:72%;height:84%;padding:40px 10px 16px;position:relative;isolation:isolate;box-shadow:var(--shk-shadow-photo);border-radius:50% 50% var(--shk-radius-md) var(--shk-radius-md) / 37% 37% var(--shk-radius-md) var(--shk-radius-md);background:var(--shk-deep);color:var(--shk-on-deep)}
.shk-map .sm-arch:before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:var(--shk-grain-light),var(--shk-light-fall),var(--shk-vignette),linear-gradient(175deg,transparent,var(--shk-veil)),var(--shk-leaf) center / cover;opacity:.68;transition:opacity var(--shk-dur-calm)}
.shk-map .sm-arch:after{content:"";position:absolute;inset:9px;z-index:-1;border:1px solid var(--shk-line-deep);border-radius:inherit}
.shk-map .sm-arch:hover:before{opacity:.41}
.shk-map .sm-mark{height:clamp(70px,7vw,104px);width:50%;background:url("/sites/shear/logo/shear-karma-mark-sand.webp") center/contain no-repeat}
.shk-map .sm-title{font-size:clamp(33px,4vw,53px);margin:0}
.shk-map .sm-title em{display:block;color:inherit}
.shk-map .sm-arch .sm-label{color:inherit;display:flex;gap:10px;align-items:center;letter-spacing:var(--shk-button-track)}
.shk-map .sm-label svg,.shk-map .sm-go svg,.shk-map dialog svg{width:19px;height:19px;flex:none}
.shk-map .sm-node{display:flex;align-items:center;border:1px solid var(--shk-line);background:var(--shk-surface);box-shadow:var(--shk-shadow-edge);border-radius:var(--shk-radius-md);min-width:0;position:relative;transition:border-color var(--shk-dur-quick),box-shadow var(--shk-dur-calm)}
.shk-map .sm-node:is(:hover,:focus-within){border-color:var(--shk-primary);box-shadow:var(--shk-shadow-soft)}
.shk-map .sm-open{flex:1;align-self:stretch;min-width:0;display:flex;align-items:center;gap:clamp(10px,1.15vw,16px);text-align:left;padding:12px 0 12px clamp(12px,1.5vw,23px);border-radius:inherit}
.shk-map .sm-icon,.shk-map .sm-go,.shk-map .sm-bar button{border-radius:50%;display:grid;place-items:center;width:44px;height:44px;flex:none;color:var(--shk-primary);transition:background var(--shk-dur-quick),color var(--shk-dur-quick)}
.shk-map .sm-icon,.shk-map .sm-go:hover,.shk-map .sm-bar button:hover{background:var(--shk-primary-soft)}
.shk-map .sm-open:is(:hover,:focus-visible) .sm-icon{color:var(--shk-on-primary);background:var(--shk-primary)}
.shk-map .sm-go{margin-inline:6px}
.shk-map .sm-name,.shk-map h3,.shk-map dt{display:block;font:400 clamp(20px,1.85vw,26px)/1.15 var(--shk-font-display);font-variation-settings:var(--shk-title-axes);letter-spacing:-.01em}
.shk-map .sm-note{display:block;font-size:var(--shk-type-meta);line-height:1.38;color:var(--shk-ink-muted);margin-top:5px}
.shk-map dialog{margin:auto;position:fixed;inset:0;padding:0;width:min(540px,94vw);max-height:88dvh;overflow:auto;overscroll-behavior:contain;background:var(--shk-surface);color:var(--shk-ink);border:0;border-radius:var(--shk-radius-lg);box-shadow:var(--shk-shadow-deep);text-align:left}
.shk-map dialog::backdrop{background:var(--shk-scrim);backdrop-filter:blur(4px)}
.shk-map .sm-bar{display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:var(--shk-surface);padding:12px 18px 12px 28px;border-bottom:1px solid var(--shk-line);gap:10px}
.shk-map .sm-body{padding:20px clamp(20px,4vw,32px) 28px}
.shk-map .sm-body h2{font-size:var(--shk-type-h2)}
.shk-map .sm-body h3,.shk-map dt{font-size:22px;margin:0 0 6px}
.shk-map dl{margin:20px 0}
.shk-map dl div,.shk-map .sm-path{padding:16px 0;border-top:1px solid var(--shk-line)}
.shk-map dd{font-size:var(--shk-type-body-sm)}
.shk-map .sm-path button,.shk-map .sm-return,.shk-map .sm-primary{display:flex;align-items:center;min-height:44px;width:100%;gap:10px;color:var(--shk-primary);font-size:15px;font-weight:550}
.shk-map .sm-path button{justify-content:space-between;text-align:left}
.shk-map .sm-return{justify-content:center;margin-top:10px}
.shk-map .sm-path button:hover,.shk-map .sm-return:hover{text-decoration:underline;text-underline-offset:4px}
.shk-map .sm-primary{justify-content:center;border-radius:var(--shk-radius-pill);background:var(--shk-primary);color:var(--shk-on-primary);padding:14px 20px;text-align:center;letter-spacing:var(--shk-button-track);font-stretch:var(--shk-button-stretch);font-size:var(--shk-type-label);text-transform:uppercase;box-shadow:var(--shk-shadow-button)}
.shk-map .sm-primary:hover{background:var(--shk-primary-hover)}
@media(max-width:1040px){
 .shk-map .sm-icon{width:34px;height:34px}
 .shk-map .sm-icon svg{width:20px}
 .shk-map .sm-go{margin-inline:0}
 .shk-map .sm-note{font-size:12px}
 .shk-map .sm-name{font-size:19px}
}
@media(max-width:840px){
 .shk-map .sm-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto;grid-auto-flow:row;gap:12px}
 .shk-map .sm-lines{display:none}
 .shk-map .sm-arch{grid-area:1/1/2/3;flex-direction:row;justify-content:space-between;gap:12px;width:100%;height:auto;border-radius:var(--shk-radius-md);padding:25px 28px}
 .shk-map .sm-mark{width:66px;height:66px}
 .shk-map .sm-title{font-size:30px}
 .shk-map .sm-title em{display:inline}
 .shk-map .sm-open{padding-block:18px}
}
@media(max-width:590px){
 .shk-map .sm-heading h1{font-size:clamp(38px,10vw,52px)}
 .shk-map .sm-heading p{font-size:14px}
 .shk-map .sm-arch{padding:22px 18px;gap:9px}
 .shk-map .sm-arch .sm-label{font-size:10px;letter-spacing:.09em;gap:5px}
 .shk-map .sm-mark{width:48px;height:48px}
 .shk-map .sm-title{font-size:24px}
 .shk-map .sm-title em{display:block}
 .shk-map .sm-grid{gap:10px}
 .shk-map .sm-open{padding:14px 12px 18px;align-items:flex-start;flex-direction:column;gap:12px}
 .shk-map .sm-go{position:absolute;top:9px;right:4px}
 .shk-map .sm-name{font-size:clamp(17px,4.5vw,20px);overflow-wrap:anywhere}
 .shk-map .sm-note{overflow-wrap:anywhere}
}
@media(max-width:360px){.shk-map .sm-mark{display:none}.shk-map .sm-grid{grid-template-columns:1fr}.shk-map .sm-arch{grid-column:1}.shk-map .sm-open{flex-direction:row;align-items:center;padding-right:43px}.shk-map .sm-go{top:calc(50% - 22px)}}
@media(prefers-reduced-motion:reduce){.shk-map *,.shk-map *:before{transition:none!important}}
`

