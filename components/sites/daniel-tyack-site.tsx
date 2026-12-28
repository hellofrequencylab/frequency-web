'use client'

import Image from 'next/image'
import { useId, useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Textarea } from '@/components/ui/field'
import { submitContactForm } from '@/app/(main)/spaces/[slug]/contact-form-actions'
import styles from './editor/daniel-tyack-site-preview.module.css'
import type { DanielTyackPage } from './daniel-tyack-pages'
import { Icon, Label, Mark, Marquee, NAV_ITEMS, PARTS, Patch, Photo, PrintRule, SNAPSHOTS, SectionTitle, StepCards, base } from './editor/daniel-tyack-site-preview'

// THE PUBLIC DANIEL TYACK SITE (LIVE-3162). The same seven-page kit as the editor preview, drawn for strangers on
// danieltyack.com: real page addresses instead of in-panel buttons, the Space's own upcoming events, a contact form
// and a letter signup that post through the public contact door (submitContactForm), and none of the preview's draft
// placeholders. Sections with no verified content yet (testimonials, talk titles, portfolio, chapters) stay out
// until Daniel supplies them; the editor preview keeps showing them as drafts.


export type DanielTyackEvent = { id: string; title: string; when: string; place: string | null; href: string }

type Props = {
  page: DanielTyackPage
  /** The Space slug the forms post for (resolved server-side by the contact door). */
  slug: string
  /** Where site pages hang off: '' on danieltyack.com. */
  siteBase: string
  /** Frequency's own origin, for links into the app. */
  origin: string
  events: DanielTyackEvent[]
}

const DOOR_PAGE: Record<string, DanielTyackPage> = { frequency: 'frequency', healer: 'healer', maker: 'maker', press: 'media' }
const LABEL: Record<DanielTyackPage, string> = { home: 'Home', frequency: 'Frequency', healer: 'Healer', maker: 'Maker', media: 'Media', about: 'About', contact: 'Contact' }

function hrefOf(siteBase: string, page: DanielTyackPage): string {
  return page === 'home' ? (siteBase || '/') : `${siteBase}/${page}`
}

function LinkAction({ href, children, quiet = false, external = false, el }: { href: string; children: ReactNode; quiet?: boolean; external?: boolean; el?: string }) {
  return <a data-el={el} className={`${styles.action} ${quiet ? styles.actionQuiet : ''}`} href={href} {...(external ? { target: '_blank', rel: 'noopener' } : {})}>
    {children}<Icon name="arrow-up-right" />
  </a>
}

function PageHero({ eyebrow, title, line, sigil, tone = 'plumeria', kit }: { eyebrow: string; title: ReactNode; line?: string; sigil?: string; tone?: string; kit?: string }) {
  return <section data-theme-section={kit} data-el-root={kit ? '' : undefined} className={`${styles.pageHero} ${styles[tone] ?? ''}`}>
    {sigil && <Mark el="sigil" name={sigil} className={styles.pageSigil} />}
    <div data-el-group className={styles.pageHeroCopy}><Patch el="label" tone={tone}>{eyebrow}</Patch><h1 data-el="title">{title}</h1>{line && <p data-el="lead">{line}</p>}</div>
  </section>
}

function Ask({ title, line, href, tone = 'lagoon', cta, sigil, external = false, kit }: { title: string; line: string; href: string; tone?: string; cta: string; sigil?: string; external?: boolean; kit?: string }) {
  return <section data-theme-section={kit} data-el-root={kit ? '' : undefined} className={`${styles.ask} ${styles[tone] ?? ''}`}>
    {sigil && <Mark el="sigil" name={sigil} className={styles.askSigil} />}
    <div data-el-group><h2 data-el="title">{title}</h2><p data-el="lead">{line}</p></div><LinkAction el="action" href={href} external={external}>{cta}</LinkAction>
  </section>
}

function Gatherings({ events, origin, heading = true, kit = 'kit-home-gatherings' }: { events: DanielTyackEvent[]; origin: string; heading?: boolean; kit?: string }) {
  return <section data-theme-section={kit} data-el-root={kit ? '' : undefined} className={styles.gatherings}>
    {heading && <div data-el="heading" className={styles.gatheringHeading}><SectionTitle label="Coming up" title={<>Next up.<br /><em>Come along.</em></>} /><LinkAction quiet href={`${origin}/spaces/danieltyack`} external>See them on Frequency</LinkAction></div>}
    {events.length > 0
      ? <ul data-el="events" className={styles.liveEvents}>{events.map((event) => <li key={event.id}><a href={event.href}><span className={styles.liveEventWhen}>{event.when}</span><strong>{event.title}</strong>{event.place && <span className={styles.liveEventPlace}>{event.place}</span>}<Icon name="arrow-up-right" /></a></li>)}</ul>
      : <p data-el="events" className={styles.liveEventsEmpty}>No dates posted right now. Follow along on Frequency and you&apos;ll see the next one first.</p>}
  </section>
}

function useLetterSignup(slug: string) {
  const [state, setState] = useState<{ done: boolean; error: string | null }>({ done: false, error: null })
  const [pending, start] = useTransition()
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    start(async () => {
      const result = await submitContactForm({ slug, name: '', email: String(form.get('email') ?? ''), phone: '', message: '', optIn: true, company: String(form.get('company') ?? '') })
      setState(result.ok ? { done: true, error: null } : { done: false, error: result.error })
    })
  }
  return { ...state, pending, submit }
}

function Signup({ slug }: { slug: string }) {
  const id = `dt-letter-${useId().replace(/:/g, '')}`
  const { done, error, pending, submit } = useLetterSignup(slug)
  if (done) return <p className={styles.formNote} role="status">You&apos;re on the list. Thanks.</p>
  return <form className={styles.signup} onSubmit={submit}>
    <label htmlFor={id}>Email address</label>
    <Input id={id} type="email" name="email" placeholder="you@somewhere.com" autoComplete="email" required />
    <Input className={styles.honeypot} type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />
    <button type="submit" disabled={pending}>{pending ? 'Sending' : 'Count me in'} <Icon name="arrow-right" /></button>
    {error && <p className={styles.formNote} role="alert">{error}</p>}
  </form>
}

function Home({ siteBase, origin, events, slug }: Omit<Props, 'page'>) {
  return <>
    <section data-theme-section="kit-home-hero" data-el-root className={styles.homeHero}>
      <div data-el-group className={styles.heroCopy}><Label el="label">Founder of Frequency · North County San Diego</Label><h1 data-el="title"><span>Founder.</span><em>Healer.</em><span>Maker.</span></h1><p data-el="lead">I bring people together, lead breathwork and design things by hand. Pick the part you came for.</p><div data-el="actions" className={styles.actions}><LinkAction href={hrefOf(siteBase, 'contact')}>Work with me</LinkAction><LinkAction quiet href={hrefOf(siteBase, 'media')}>Media kit</LinkAction></div></div>
      <Photo el="photo" name="headshot.jpg" alt="Daniel Tyack" className={styles.heroPhoto} position="50% 30%" />
      <a data-el="badge" className={styles.spinBadge} href={hrefOf(siteBase, 'contact')} aria-label="Come say hi">
        <svg viewBox="0 0 200 200" aria-hidden="true"><defs><path id="daniel-spin-badge" d="M100,100 m-76,0 a76,76 0 1,1 152,0 a76,76 0 1,1 -152,0" /></defs><text><textPath href="#daniel-spin-badge" textLength="468">COME SAY HI · COME SAY HI · </textPath></text></svg><Icon name="arrow-up-right" />
      </a>
    </section>
    <Marquee />
    <section data-theme-section="kit-home-story" data-el-root className={styles.story}>
      <div data-el-group className={styles.storyCopy}><Patch el="label" rotate={-5}>Hi, I&apos;m Daniel</Patch><p data-el="lead">I run Frequency, lead breathwork and design for people doing good work around here. <em>Off the clock I&apos;m usually on a skateboard.</em> Most of what I do starts with getting people in the same place.</p><LinkAction el="action" quiet href={hrefOf(siteBase, 'about')}>About me</LinkAction></div>
      <div data-el="photo" className={styles.storyPhoto}><Photo name="skate-selfie.jpg" alt="Daniel skating downhill in green sunglasses" position="50% 30%" /><Patch tone="bone" rotate={-6}>Still rolling</Patch></div>
    </section>
    <section data-theme-section="kit-home-parts" data-el-root className={styles.parts} aria-label="Daniel's work">
      <div data-el="heading" className={styles.partsHeading}><SectionTitle label="What I do" title="Four ways in." /><Label>Start with the one you need</Label></div>
      {PARTS.map((part, index) => <a data-el={`part.${index}`} className={styles.part} href={hrefOf(siteBase, DOOR_PAGE[part.id])} key={part.id}>
        <span className={styles.partNumber}>0{index + 1}</span><Mark name={part.sigil} className={styles.partMark} /><span className={styles.partCopy}><strong>{part.title}</strong><span>{part.line}</span></span><span className={styles.partVerb}>{part.verb}</span><Icon name="arrow-up-right" />
        <Photo name={part.photo} alt="" className={styles.partPreview} />
      </a>)}
    </section>
    <section data-theme-section="kit-home-snapshots" data-el-root className={styles.snapshots}><div data-el="heading" className={styles.snapshotHeading}><Patch tone="lagoon" rotate={-3}>Off the clock</Patch><Label>Skating, music, chickens and the beach</Label></div><div data-el="photos" className={styles.snapshotGrid}>{SNAPSHOTS.map(([name, alt, tilt, offset]) => <figure key={name} style={{ marginTop: `${offset}px`, transform: `rotate(${tilt}deg)` }}><Photo name={name} alt={alt} /></figure>)}</div></section>
    <section data-theme-section="kit-home-frequency" data-el-root className={styles.frequencyBand}><div data-el="label" className={styles.bandTop}><Patch tone="leather" rotate={-4}>01 · The community</Patch><Mark name="founder" className={styles.bandSigil} /></div><h2 data-el="title">Frequency</h2><div data-el="lead" className={styles.bandBottom}><p>Frequency helps people in North County San Diego meet up, slow down and keep in touch between gatherings. The beta is open now.</p><LinkAction quiet href={hrefOf(siteBase, 'frequency')}>See Frequency</LinkAction></div></section>
    <Gatherings events={events} origin={origin} />
    <section data-theme-section="kit-home-healer" data-el-root className={styles.healerFeature}><div data-el="photo" className={styles.featureSigil}><Mark name="healer" /><Photo name="practice-standing.jpg" alt="Daniel standing with his hands in prayer, a group behind him" /></div><div data-el-group><Patch el="label" tone="lagoon" rotate={-4}>02 · Healer</Patch><h2 data-el="title">Come as <em>you are.</em></h2><p data-el="lead">Breathwork, sits and plain conversation, one to one or in a small group. I share what has helped me. No fixing, no promises.</p><LinkAction el="action" quiet href={hrefOf(siteBase, 'healer')}>See sessions</LinkAction></div></section>
    <section data-theme-section="kit-home-maker" data-el-root className={`${styles.makerFeature} dt-grain`}><div data-el-group><Patch el="label" tone="leather" rotate={-4}>03 · Maker</Patch><h2 data-el="title">Made by hand.</h2><p data-el="lead">Brands, interiors and custom pieces for people who want their work to look like them. Built slowly and made to be used.</p><LinkAction el="action" quiet href={hrefOf(siteBase, 'maker')}>See the work</LinkAction></div><Mark el="sigil" name="maker" className={styles.makerSigil} /></section>
    <section data-theme-section="kit-home-media" data-el-root className={styles.mediaFeature}><div data-el="title" className={styles.mediaFeatureHead}><h2>Talks <em>&amp; press.</em></h2><Mark name="expression" /></div><p data-el="lead">Talks, podcasts and panels on community, practice and building things by hand. Happy to talk about what went wrong, too.</p><div data-el="actions" className={styles.actions}><LinkAction href={hrefOf(siteBase, 'contact')}>Invite me to speak</LinkAction><LinkAction quiet href={hrefOf(siteBase, 'media')}>Media kit</LinkAction></div></section>
    <section data-theme-section="kit-home-closer" data-el-root className={styles.closer}><div data-el="title"><PrintRule /><h2>The<br /><em>letter.</em></h2></div><div data-el-group><p data-el="lead">What&apos;s coming up in North County, what I&apos;m working on and what I&apos;m learning. Sent when there&apos;s news, not on a schedule.</p><Signup slug={slug} /><LinkAction el="action" quiet href={hrefOf(siteBase, 'contact')}>Or just say hello</LinkAction></div></section>
  </>
}

function FrequencyPage({ origin, events }: Omit<Props, 'page'>) {
  return <>
    <PageHero kit="kit-frequency-hero" eyebrow="01 · Founded by Daniel" title="Frequency" line="A local community in North County San Diego. We help people meet in person, slow down and keep in touch between gatherings. The beta is open now." sigil="founder" tone="hibiscus" />
    <section data-theme-section="kit-frequency-cards" data-el-root className={styles.frequencyCards}><article data-el="card.0"><b>01</b><h2>Gather</h2><p>Small groups that meet on a steady rhythm in parks, on beaches, in backyards and studios around North County.</p></article><article data-el="card.1"><b>02</b><h2>Practice</h2><p>Simple things on a timer: breathing, moving, sitting still. Do them alone or with your group.</p></article><article data-el="card.2"><b>03</b><h2>Host</h2><p>Coaches, hosts and local businesses run their groups on Frequency: events, members and payments in one place.</p></article></section>
    <section data-theme-section="kit-frequency-story" data-el-root className={styles.frequencyStory}><div data-el="copy"><SectionTitle label="Why I started it" title="Making friends as an adult is hard." /><p>I wanted meeting your neighbors to feel normal again, <em>and the people who host it to make a living doing it.</em></p></div><div data-el="photos" className={styles.photoPair}><Photo name="circle-wide.jpg" alt="A circle of people on the grass with their arms raised" /><Photo name="beach-dance.jpg" alt="People dancing together at the beach" /></div></section>
    <Gatherings kit="kit-frequency-gatherings" events={events} origin={origin} />
    <Ask kit="kit-frequency-ask" title="Try one gathering." line="Come once and see if it fits. Bring a friend if you like." href={origin} external tone="plumeria" cta="Join Frequency" sigil="founder" />
  </>
}

function HealerPage({ siteBase }: Omit<Props, 'page'>) {
  const offerings = [
    ['1:1 sessions', 'Just you and me, in person in North County or online. We start with what is going on and find one honest next step.'],
    ['Breathwork circles', 'A small group and an hour of guided breathing. Some people find it settles them. Try it and see.'],
    ['Ceremony & sound', 'Simple ceremony and sound for moments worth marking: a birthday, a loss, a new start. Grounded, no theatre.'],
  ]
  return <>
    <PageHero kit="kit-healer-hero" eyebrow="02 · Healer" title={<>Come as <em>you are.</em></>} line="For when you feel wired, stuck or like you're carrying a lot. We slow down, breathe and talk plainly. This is not medical or mental health care, and there are no promised outcomes." sigil="healer" tone="lagoon" />
    <section data-theme-section="kit-healer-services" data-el-root className={styles.healerServices}><div data-el="photo" className={styles.servicePhoto}><Photo name="meditating.jpg" alt="Daniel sitting in meditation with a group behind him" position="50% 25%" /><Patch tone="bone" rotate={5}>In person or online</Patch></div><div data-el="list"><Label>Ways to work with me</Label>{offerings.map(([title, line], index) => <article key={title}><b>0{index + 1}</b><h2>{title}</h2><p>{line}</p><a href={hrefOf(siteBase, 'contact')}>Ask about this <Icon name="arrow-up-right" /></a></article>)}</div></section>
    <StepCards kit="kit-healer-steps" label="How a session goes" tone="lagoon" steps={[
      ['Arrive', 'We slow down. You say what is true today, not what sounds good.'],
      ['Breathe', 'We work with the body first. The mind catches up.'],
      ['Land', 'You leave with one small thing to practice, not a reading list.'],
    ]} />
    <Ask kit="kit-healer-ask" title="Not sure where to start?" line="Tell me what is going on and I'll suggest a session that fits, or point you somewhere better." href={hrefOf(siteBase, 'contact')} tone="lagoon" cta="Book a session" sigil="healer" />
  </>
}

function MakerPage({ siteBase }: Omit<Props, 'page'>) {
  return <>
    <PageHero kit="kit-maker-hero" eyebrow="03 · Maker" title={<>Made by <em>hand.</em></>} line="Brand identity, interiors and custom furniture for healers, studios and small businesses who want their work to look like them." sigil="maker" tone="plumeria" />
    <section data-theme-section="kit-maker-services" data-el-root className={styles.makerServices}><article data-el="card.0"><Patch tone="hibiscus">Design</Patch><h2>Brand &amp; space</h2><p>Logos, websites, signage and interiors. It should feel like you, not like a template.</p><LinkAction href={hrefOf(siteBase, 'contact')}>Start a project</LinkAction></article><article data-el="card.1"><Patch tone="bone">Craft</Patch><h2>Custom builds</h2><p>Tables, altars and benches in solid wood, built to order and made for everyday use.</p><LinkAction href={hrefOf(siteBase, 'contact')}>Request a custom piece</LinkAction></article></section>
    <StepCards kit="kit-maker-steps" label="How a build goes" tone="plumeria" steps={[
      ['Listen', 'What is it for, who uses it, how should it feel in ten years.'],
      ['Draw', 'Sketches and samples until it is obviously right.'],
      ['Build', 'Then I make it, and you get the thing, not a deck about the thing.'],
    ]} />
    <Ask kit="kit-maker-ask" title="Got an idea?" line="Bring it half-formed. We'll shape it together." href={hrefOf(siteBase, 'contact')} tone="plumeria" cta="Start a project" sigil="maker" />
  </>
}

const SHORT_BIO = 'Daniel Tyack is the founder of Frequency, a local community in North County San Diego that helps people meet in person and keep in touch between gatherings. He leads breathwork and sits, and designs brands, interiors and custom furniture.'

function MediaPage({ siteBase }: Omit<Props, 'page'>) {
  const photos = [['Portrait', 'headshot.jpg'], ['Out and about', 'market.jpg'], ['Practice', 'meditating.jpg'], ['Music', 'guitar-acoustic.jpg']]
  const topics = [
    ['Community where you live', 'Why meeting your neighbors in person still matters, and what makes a group last.'],
    ['Practice, plainly', 'Breathing, sitting and moving as ordinary habits, without the jargon.'],
    ['Made by hand', 'Designing and building for small businesses and the people behind them.'],
  ]
  return <>
    <PageHero kit="kit-media-hero" eyebrow="04 · Media" title={<>Media <em>kit.</em></>} line="Bios, photos and talk topics for hosts and journalists. Take what you need, and ask if something is missing." sigil="expression" tone="bone" />
    <section data-theme-section="kit-media-layout" data-el-root className={styles.mediaLayout}><div data-el="copy"><Label>Short bio</Label><article className={styles.copyBlock}><p>{SHORT_BIO}</p></article><Label>What I talk about</Label><div className={styles.talkCards}>{topics.map(([title, line], index) => <article key={title}><b>0{index + 1}</b><h2>{title}</h2><p>{line}</p></article>)}</div></div>
      <aside data-el="aside" className={styles.mediaAside}><Label>Photos · free to use with credit</Label><div className={styles.mediaPhotos}>{photos.map(([label, photo]) => <figure key={photo}><Photo name={photo} alt={label} /><a href={`${base}/photos/${photo}`} download aria-label={`Download ${label} photo`}>↓</a></figure>)}</div><article className={styles.mediaContact}><Label>Media requests</Label><p>Send the date, the outlet or event, and what you need.</p><LinkAction href={hrefOf(siteBase, 'contact')}>Send a request</LinkAction></article></aside></section>
    <Ask kit="kit-media-ask" title="Need a speaker?" line="Stages, podcasts, panels and articles. Send the date, the audience and the topic, and I'll reply." href={hrefOf(siteBase, 'contact')} tone="hibiscus" cta="Invite me" sigil="expression" />
  </>
}

function AboutPage({ siteBase }: Omit<Props, 'page'>) {
  return <>
    <PageHero kit="kit-about-hero" eyebrow="About" title={<>The long{' '}<br /><em>way round.</em></>} line="Skater, builder, healer, founder. How it all connects." />
    <section data-theme-section="kit-about-layout" data-el-root className={styles.aboutLayout}><Photo el="photo" name="market.jpg" alt="Daniel in an aloha shirt at an outdoor market" className={styles.aboutPhoto} position="48% 30%" /><div data-el="copy">
      <article><Label>The short version</Label><h2>Daniel Tyack</h2><p>{SHORT_BIO}</p></article>
      <article><Label>Why it connects</Label><h2>People first</h2><p>Every part of the work starts the same way: get people in the same place, slow down, and make something worth keeping. Sometimes that is a gathering, sometimes a session, sometimes a table.</p></article>
    </div></section>
    <section data-theme-section="kit-about-routes" data-el-root className={styles.aboutRoutes}><PrintRule el="label">Where to next</PrintRule><div data-el="links">{PARTS.map((part) => <a key={part.id} href={hrefOf(siteBase, DOOR_PAGE[part.id])}><Mark name={part.sigil} /><strong>{part.title}</strong><Label>{part.verb}</Label></a>)}</div></section>
  </>
}

const TOPICS = ['Frequency', 'A session', 'A project', 'Speaking or press'] as const

function ContactPage({ slug }: Omit<Props, 'page'>) {
  const [kind, setKind] = useState<(typeof TOPICS)[number]>('A session')
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const extra = kind === 'A project' ? 'What are we making?' : kind === 'Speaking or press' ? 'Event or outlet, and date' : null
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const context = String(form.get('context') ?? '').trim()
    const body = [`About: ${kind}`, context ? `${extra}: ${context}` : '', String(form.get('message') ?? '').trim()].filter(Boolean).join('\n\n')
    start(async () => {
      const res = await submitContactForm({ slug, name: String(form.get('name') ?? ''), email: String(form.get('email') ?? ''), phone: '', message: body, optIn: form.get('newsletter') === 'on', company: String(form.get('company') ?? '') })
      setResult(res.ok ? { ok: true, text: 'Thanks. Your message is on its way, and I will write back.' } : { ok: false, text: res.error })
    })
  }
  return <>
    <PageHero kit="kit-contact-hero" eyebrow="Contact" title={<>Say <em>hello.</em></>} line="I read every message myself. Tell me what you have in mind and I'll write back." sigil="expression" tone="lagoon" />
    <section data-theme-section="kit-contact-layout" data-el-root className={styles.contactLayout}>
      {result?.ok ? <div data-el="form" className={styles.contactForm} role="status"><h2>Thank you.</h2><p className={styles.formNote}>{result.text}</p></div> : <form data-el="form" className={styles.contactForm} onSubmit={submit}>
        <fieldset><legend>This is about</legend>{TOPICS.map((topic) => <label key={topic}><Input variant="seamless" type="radio" name="kind" value={topic} checked={kind === topic} onChange={() => setKind(topic)} />{topic}</label>)}</fieldset>
        <label>Your name<Input name="name" placeholder="Name" autoComplete="name" required /></label>
        <label>Email<Input name="email" type="email" placeholder="Email" autoComplete="email" required /></label>
        {extra && <label>{extra}<Input name="context" /></label>}
        <label>What&apos;s on your mind?<Textarea className={styles.contactMessage} name="message" rows={5} placeholder="No need to polish it." required /></label>
        <Input className={styles.honeypot} type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />
        <Checkbox label="Send me the occasional letter" className={styles.contactConsentInput} wrapperClassName={styles.optIn} name="newsletter" />
        <button className={styles.action} type="submit" disabled={pending}>{pending ? 'Sending' : 'Send message'} <Icon name="arrow-up-right" /></button>
        {result && !result.ok && <p className={styles.formNote} role="alert">{result.text}</p>}
      </form>}
      <aside data-el="photo" className={styles.contactPhoto}><Photo name="chickens.jpg" alt="Daniel sitting with two chickens" position="50% 35%" /><Label>North County San Diego · In person and online</Label></aside>
    </section>
  </>
}

function Footer({ siteBase, origin, slug }: Omit<Props, 'page' | 'events'>) {
  return <footer className={styles.footer}><div className={styles.footerGrid}>
    <nav className={styles.footerLinks} aria-label="Explore"><Label>Explore</Label>{NAV_ITEMS.map((item) => <a key={item.id} href={hrefOf(siteBase, DOOR_PAGE[item.id])}>{item.label}</a>)}<a href={hrefOf(siteBase, 'about')}>About</a></nav>
    <nav className={styles.footerLinks} aria-label="Get in touch"><Label>Get in touch</Label><a href={hrefOf(siteBase, 'media')}>Media kit</a><a href={hrefOf(siteBase, 'contact')}>Book me</a><a href={hrefOf(siteBase, 'contact')}>Say hello</a></nav>
    <div className={styles.footerPaths}><Label>Four ways in</Label>{NAV_ITEMS.map((item) => <a key={item.id} href={hrefOf(siteBase, DOOR_PAGE[item.id])}><Mark name={item.sigil!} /><span>{item.label}</span></a>)}</div>
    <div className={styles.footerSignup}><Label>The letter</Label><p>What&apos;s coming up in North County, what I&apos;m working on and what I&apos;m learning. Sent when there&apos;s news.</p><Signup slug={slug} /></div>
    <aside className={styles.footerAd}><Label>This site is built on</Label><strong>Frequency <em>Sites</em></strong><h3>Want a site like this one?</h3><p>Frequency Sites is the website builder inside Frequency. Your look, connected to your events and members.</p><a className={styles.footerAdLink} href={`${origin}/launch-your-website`}>Make yours <Icon name="arrow-up-right" /></a></aside>
  </div><div className={styles.footerLegal}><span>Made in North County San Diego</span><span>© {new Date().getFullYear()} Daniel Tyack</span></div><Image className={styles.footerWordmark} src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={900} height={200} unoptimized /></footer>
}

export function DanielTyackSite(props: Props) {
  const { page, siteBase } = props
  const [menuOpen, setMenuOpen] = useState(false)
  const current = page === 'media' ? 'press' : page
  const sigil = PARTS.find((part) => DOOR_PAGE[part.id] === page)?.sigil ?? 'founder'
  const content = page === 'home' ? <Home {...props} /> : page === 'frequency' ? <FrequencyPage {...props} /> : page === 'healer' ? <HealerPage {...props} /> : page === 'maker' ? <MakerPage {...props} /> : page === 'media' ? <MediaPage {...props} /> : page === 'about' ? <AboutPage {...props} /> : <ContactPage {...props} />
  return <div className={styles.site} data-website-theme="DanielTyack" data-house-theme="daniel-tyack">
    <header className={styles.header}><a className={styles.brand} href={hrefOf(siteBase, 'home')} aria-label="Daniel Tyack home"><Image src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={188} height={44} unoptimized preload /></a>
      <button className={styles.menuToggle} type="button" aria-expanded={menuOpen} aria-controls="dt-site-nav" onClick={() => setMenuOpen((open) => !open)}><span>{menuOpen ? 'Close' : 'Menu'}</span><Icon name={menuOpen ? 'close' : 'menu'} /></button>
      <nav id="dt-site-nav" className={`${styles.nav} ${menuOpen ? styles.navOpen : ''}`} aria-label="Daniel Tyack site">{NAV_ITEMS.map((item) => <a key={item.id} href={hrefOf(siteBase, DOOR_PAGE[item.id])} className={current === item.id ? styles.navCurrent : ''} aria-current={current === item.id ? 'page' : undefined}>{item.label}</a>)}<a className={styles.navCta} href={hrefOf(siteBase, 'contact')}>Say hello<Icon name="arrow-up-right" /></a></nav>
    </header>
    {page !== 'home' && <div className={styles.currentPage}><Mark name={sigil} />{LABEL[page]}</div>}
    <main className={styles.main}>{content}</main>
    <Footer {...props} />
  </div>
}
