/Users/danieltyack/.zprofile:9: no such file or directory: /opt/homebrew/bin/brew
'use client'

import Image from 'next/image'
import { useState } from 'react'
import { Field, Input, Textarea } from '@/components/ui/field'
import styles from './daniel-tyack-site-preview.module.css'

type PageId = 'home' | 'frequency' | 'healer' | 'maker' | 'press' | 'about' | 'contact'

const PAGES: { id: PageId; label: string; sigil?: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'frequency', label: 'Frequency', sigil: 'founder' },
  { id: 'healer', label: 'Healer', sigil: 'healer' },
  { id: 'maker', label: 'Maker', sigil: 'maker' },
  { id: 'press', label: 'Media', sigil: 'expression' },
  { id: 'about', label: 'About' },
  { id: 'contact', label: 'Contact' },
]
const NAV_ITEMS = PAGES.filter((item) => item.sigil)

const base = '/brand/daniel-tyack-site'

function Icon({ name }: { name: string }) {
  return <svg aria-hidden="true" className={styles.icon}><use href={`${base}/icons.svg#${name}`} /></svg>
}

function Mark({ name, className = '' }: { name: string; className?: string }) {
  return <Image className={`${styles.sigil} ${className}`} src={`${base}/sigils/${name}.svg`} alt="" width={160} height={160} unoptimized />
}

function Picture({ name, alt, className = '', position }: { name: string; alt: string; className?: string; position?: string }) {
  return <div className={`${styles.photo} ${className}`}>
    <Image src={`${base}/photos/${name}`} alt={alt} fill sizes="(max-width: 760px) 90vw, 48vw" unoptimized style={{ objectPosition: position }} />
  </div>
}

function DraftTag({ children }: { children: string }) {
  return <span className={styles.draftTag}>Draft placeholder · {children}</span>
}

function SectionHeading({ eyebrow, title, line }: { eyebrow: string; title: string; line?: string }) {
  return <header className={styles.sectionHeading}>
    <span className={styles.eyebrow}>{eyebrow}</span>
    <h2>{title}</h2>
    {line && <p>{line}</p>}
  </header>
}

function Action({ children, onClick, quiet = false }: { children: string; onClick: () => void; quiet?: boolean }) {
  return <button className={`${styles.action} ${quiet ? styles.actionQuiet : ''}`} type="button" onClick={onClick}>
    {children}<Icon name="arrow-up-right" />
  </button>
}

function Home({ go }: { go: (page: PageId) => void }) {
  const areas = [
    { id: 'frequency' as const, name: 'Frequency', verb: 'Tune in', line: 'The community I started. Circles, gatherings and a crew of people done pretending.', sigil: 'founder', image: 'circle-wide.jpg' },
    { id: 'healer' as const, name: 'Healer', verb: 'Breathe', line: 'Breath, ceremony and straight talk. One to one, or in a circle on the grass.', sigil: 'healer', image: 'meditating.jpg' },
    { id: 'maker' as const, name: 'Maker', verb: 'Build it', line: 'Design and craft. Brands, spaces and things built by hand to outlast us.', sigil: 'maker', image: 'skate-selfie.jpg' },
    { id: 'press' as const, name: 'Media', verb: 'Say it', line: 'Talks, press and writing. The story, told out loud.', sigil: 'expression', image: 'guitar-electric.jpg' },
  ]
  return <>
    <section className={styles.hero}>
      <div className={styles.heroCopy}>
        <span className={styles.eyebrow}>Founder of Frequency · Southern California</span>
        <h1>Founder.<br /><em>Healer.</em><br />Maker.</h1>
        <p>I build communities, practices and objects that bring people back to themselves. No gurus. No costume.</p>
        <div className={styles.actions}><Action onClick={() => go('contact')}>Work with me</Action><Action quiet onClick={() => go('press')}>Media kit</Action></div>
      </div>
      <Picture name="headshot.jpg" alt="Daniel Tyack" className={styles.heroPhoto} position="50% 35%" />
      <div className={styles.heroSigil}><Mark name="founder" /></div>
    </section>

    <section className={styles.intro}>
      <span className={styles.eyebrow}>A few things, all connected</span>
      <p>I&apos;m Daniel. Community builder, healer, maker, lifelong skater. <em>I&apos;ve lived a few lives and none of it was wasted.</em> These days I gather people, hold space and build things with my hands.</p>
    </section>

    <section className={styles.parts} aria-label="Daniel's work">
      {areas.map((area, index) => <button className={styles.part} type="button" key={area.id} onClick={() => go(area.id)}>
        <span className={styles.partNumber}>0{index + 1}</span>
        <Mark name={area.sigil} className={styles.partMark} />
        <span className={styles.partCopy}><span className={styles.eyebrow}>{area.verb}</span><strong>{area.name}</strong><span>{area.line}</span></span>
        <Picture name={area.image} alt="" className={styles.partPhoto} />
        <Icon name="arrow-right" />
      </button>)}
    </section>

    <section className={styles.snapshot}>
      <div><span className={styles.eyebrow}>A big life</span><h2>Proof I practise<br /><em>what I preach.</em></h2></div>
      <div className={styles.snapshotPhotos}>
        <Picture name="beach-dance.jpg" alt="People gathering outdoors" />
        <Picture name="practice-standing.jpg" alt="A movement practice" />
        <Picture name="market.jpg" alt="A community market" />
      </div>
    </section>

    <FrequencyBand go={go} />
    <PlaceholderSection title="Next up." eyebrow="Frequency gatherings" line="No event names, dates, places or availability are published until Daniel supplies the live calendar." />
    <section className={styles.split}><div><span className={styles.eyebrow}>02 · Healer</span><h2>Come as <em>you are.</em></h2><p>Breath, ceremony and straight talk. One to one, or in a circle on the grass.</p><Action onClick={() => go('healer')}>Breathe</Action></div><Picture name="meditating.jpg" alt="Daniel sitting in meditation with a group behind him" /></section>
    <section className={`${styles.pageAsk} ${styles.plumeria}`}><div><span className={styles.eyebrow}>03 · Maker</span><h2>Made by hand.</h2><p>Design and craft. Brands, spaces and things built by hand to outlast us.</p></div><Action onClick={() => go('maker')}>Build it</Action></section>
    <section className={styles.split}><div><span className={styles.eyebrow}>04 · Media</span><h2>Say it <em>loud.</em></h2><p>Talks, press and writing. The story, told out loud.</p><Action onClick={() => go('press')}>Media kit</Action></div><Picture name="guitar-electric.jpg" alt="A guitar from Daniel's supplied photography" /></section>
    <PlaceholderSection title="What people say" eyebrow="In their words" line="Testimonials are held as placeholders until Daniel approves exact quotes and attribution." />
    <section className={styles.newsletter}><div><span className={styles.eyebrow}>The Frequency letter</span><h2>Where I&apos;ll be.<br /><em>What I&apos;m building.</em></h2><p>Where I&apos;ll be, what I&apos;m building, what I&apos;m learning the hard way. Only sent when there is something worth saying.</p></div><div className={styles.placeholderPanel}><DraftTag>signup form connection</DraftTag><p>Newsletter signup is not connected in this preview.</p></div></section>
  </>
}

function FrequencyBand({ go }: { go: (page: PageId) => void }) {
  return <section className={styles.frequencyBand}>
    <div className={styles.bandSigil}><Mark name="founder" /></div>
    <span className={styles.eyebrow}>The community I started</span>
    <h2>Frequency</h2>
    <p>A community for people who want to feel more and pretend less. Find your people. Find your own signal.</p>
    <Action onClick={() => go('frequency')}>Tune in</Action>
  </section>
}

function PlaceholderSection({ title, eyebrow, line }: { title: string; eyebrow: string; line: string }) {
  return <section className={styles.placeholderSection}><span className={styles.eyebrow}>{eyebrow}</span><h2>{title}</h2><p>{line}</p><DraftTag>verified content needed</DraftTag></section>
}

function FrequencyPage({ go }: { go: (page: PageId) => void }) {
  return <>
    <section className={`${styles.pageHero} ${styles.hibiscus}`}><Mark name="founder" className={styles.pageSigil} /><span className={styles.eyebrow}>01 · Founded by Daniel</span><h1>Frequency</h1><p>A community for people who want to feel more and pretend less. Find your people. Find your own signal.</p><Action onClick={() => go('contact')}>Join Frequency</Action></section>
    <section className={styles.threeCards}><article><b>01</b><h2>Gather</h2><p>Parks, beaches, back yards, around a fire. We show up, shoes off, phones down.</p></article><article><b>02</b><h2>Practise</h2><p>Simple things, done often. Breathing, moving, sitting still, telling the truth.</p></article><article><b>03</b><h2>Build</h2><p>We make things together: nights, spaces, songs, each other.</p></article></section>
    <section className={styles.split}><div><span className={styles.eyebrow}>The point</span><h2>What it feels like</h2><p>Twelve strangers on a lawn with their arms in the air, <em>and nobody feels stupid.</em></p></div><Picture name="gathering-arms.jpg" alt="People gathering together outside" /></section>
    <PlaceholderSection title="Gatherings" eyebrow="Find your people" line="Upcoming event names, dates, places and availability are not supplied as verified facts in this draft." />
    <section className={styles.pageAsk}><Mark name="founder" /><div><h2>Pull up.</h2><p>First one is easy. Bring a blanket and an open mind.</p></div><Action onClick={() => go('contact')}>Join Frequency</Action></section>
  </>
}

function HealerPage({ go }: { go: (page: PageId) => void }) {
  return <>
    <PageHero eyebrow="02 · Healer" title={<>Come as<br /><em>you are.</em></>} line="No gurus, no costume, no fixing. Breath, attention, and someone who has been through it sitting next to you." sigil="healer" tone="lagoon" />
    <section className={styles.threeCards} aria-label="Ways to work with Daniel"><article><b>01</b><h2>1:1 Guidance</h2><p>Just you and me, in person or online. We follow what is alive and find the next honest step.</p></article><article><b>02</b><h2>Breathwork circles</h2><p>A group, a lawn, an hour of breathing on purpose. You will be surprised what moves.</p></article><article><b>03</b><h2>Ceremony &amp; sound</h2><p>Smoke, song and silence for the thresholds worth marking. Simple, grounded, no theatre.</p></article></section>
    <section className={styles.split}><div><span className={styles.eyebrow}>Ways to work with me</span><h2>Start where<br /><em>you are.</em></h2><p>Breath, ceremony and straight talk. One to one, or in a circle on the grass.</p><Action onClick={() => go('contact')}>Book a session</Action></div><Picture name="meditating.jpg" alt="Daniel sitting in meditation with a group behind him" /></section>
    <StepCards label="How a session goes" steps={[
      ['Arrive', 'We slow down. You say what is true today, not what sounds good.'],
      ['Breathe', 'We work with the body first. The mind catches up.'],
      ['Land', 'You leave with one thing to practise, not a reading list.'],
    ]} />
    <PlaceholderSection title="A note from someone who came" eyebrow="In their words" line="No testimonial is published until the exact quote and permission are confirmed." />
    <Ask title="Start with a conversation." line="Tell me what you are looking for. We can take it from there." go={go} tone="lagoon" />
  </>
}

function MakerPage({ go }: { go: (page: PageId) => void }) {
  return <>
    <PageHero eyebrow="03 · Maker" title={<>Made by<br /><em>hand.</em></>} line="Design and craft are the same practice with different tools. I make brands, spaces and objects that have a pulse." sigil="maker" tone="plumeria" />
    <section className={styles.workGrid}><Picture name="skate-bowl.jpg" alt="Skateboarding and handmade culture" /><Picture name="guitar-acoustic.jpg" alt="An acoustic guitar" /><Picture name="chickens.jpg" alt="A handmade community scene" /></section>
    <section className={styles.workCards}><WorkPlaceholder name="Brand &amp; space" /><WorkPlaceholder name="Custom builds" /></section>
    <Ask title="Have a project?" line="Tell me what you are trying to make and who it is for." go={go} tone="plumeria" />
  </>
}

function MediaPage({ go }: { go: (page: PageId) => void }) {
  return <>
    <PageHero eyebrow="04 · Media" title={<>Say it<br /><em>loud.</em></>} line="Talks, podcasts, press and writing. Everything a host or journalist needs is on this page. Take what you need." sigil="expression" tone="bone" />
    <section className={styles.mediaGrid}><div><FactPlaceholder title="Short bio" length="50 words" /><FactPlaceholder title="Long bio" length="150 words" /><FactPlaceholder title="Intro for hosts" length="Read it aloud" /></div><div className={styles.placeholderPanel}><DraftTag>press kit file</DraftTag><h2>One file</h2><p>Bios, photos, topics and logos. The source package describes a press kit, but no approved file is included.</p></div></section>
    <section className={styles.twoCol}><div><SectionHeading eyebrow="Speaking" title="A few things to talk about" /><FactPlaceholder title="Talk title 1" length="Summary and takeaways" /><FactPlaceholder title="Talk title 2" length="Summary and takeaways" /><FactPlaceholder title="Talk title 3" length="Summary and takeaways" /></div><div><SectionHeading eyebrow="Press" title="As heard and read" /><FactPlaceholder title="Outlet or podcast" length="Headline, date and link" /><FactPlaceholder title="Article or interview" length="Headline, date and link" /></div></section>
    <Ask title="Need a voice in the room?" line="For a conversation, interview or talk, start here." go={go} tone="bone" />
  </>
}

function AboutPage({ go }: { go: (page: PageId) => void }) {
  return <>
    <PageHero eyebrow="About Daniel" title={<>The long<br /><em>way round.</em></>} line="I've lived a few lives. None of it was wasted." sigil="founder" tone="leather" />
    <section className={styles.aboutStory}><Picture name="headshot.jpg" alt="Daniel Tyack" /><div><span className={styles.eyebrow}>The story</span><h2>One life.<br /><em>Several practices.</em></h2><p><DraftTag>Daniel&apos;s approved words for this chapter</DraftTag></p><p>This section is intentionally held for Daniel&apos;s own account. The design-system source marks the personal history as a placeholder.</p><Action onClick={() => go('contact')}>Say hello</Action></div></section>
    <section className={styles.quotePanel}><Mark name="expression" /><p><DraftTag>Exact approved quote and attribution needed</DraftTag></p></section>
  </>
}

function ContactPage() {
  return <>
    <PageHero eyebrow="Contact" title={<>Say <em>hello.</em></>} line="Tell me what's moving and I'll write back like a person." sigil="expression" tone="lagoon" />
    <section className={styles.contactLayout}><div><span className={styles.eyebrow}>This is about</span><h2>What would you like to talk about?</h2><p>Frequency · A session · A project · Speaking or press</p><p><DraftTag>Verified public contact route needed</DraftTag></p></div><form className={styles.contactForm} onSubmit={(event) => event.preventDefault()}>
      <Field label="Your name"><Input autoComplete="name" disabled placeholder="Name" /></Field>
      <Field label="Email"><Input autoComplete="email" disabled placeholder="Email" type="email" /></Field>
      <Field label="Your note"><Textarea disabled placeholder="What would you like Daniel to know?" rows={5} /></Field>
      <button type="button" disabled className={styles.action}>Draft preview · sending is disabled</button><p className={styles.formNote}>This preview never sends or stores a message.</p></form></section>
  </>
}

function PageHero({ eyebrow, title, line, sigil, tone }: { eyebrow: string; title: React.ReactNode; line: string; sigil: string; tone: string }) {
  return <section className={`${styles.pageHero} ${tone === 'hibiscus' ? styles.hibiscus : tone === 'lagoon' ? styles.lagoon : tone === 'plumeria' ? styles.plumeria : tone === 'bone' ? styles.bone : styles.leather}`}><Mark name={sigil} className={styles.pageSigil} /><span className={styles.eyebrow}>{eyebrow}</span><h1>{title}</h1><p>{line}</p></section>
}

function StepCards({ label, steps }: { label: string; steps: [string, string][] }) {
  return <section className={styles.steps}><span className={styles.eyebrow}>{label}</span><div>{steps.map(([title, line], index) => <article key={title}><b>0{index + 1}</b><h3>{title}</h3><p>{line}</p></article>)}</div></section>
}

function WorkPlaceholder({ name }: { name: string }) {
  return <article className={styles.workPlaceholder}><DraftTag>portfolio facts needed</DraftTag><h3>{name}</h3><p>Piece name, year, materials and scope remain blank until verified.</p></article>
}

function FactPlaceholder({ title, length }: { title: string; length: string }) {
  return <article className={styles.fact}><span className={styles.eyebrow}>{title}</span><p><DraftTag>{length}</DraftTag></p></article>
}

function Ask({ title, line, go, tone }: { title: string; line: string; go: (page: PageId) => void; tone: string }) {
  return <section className={`${styles.pageAsk} ${tone === 'lagoon' ? styles.lagoon : tone === 'plumeria' ? styles.plumeria : styles.bone}`}><div><h2>{title}</h2><p>{line}</p></div><Action onClick={() => go('contact')}>Start a conversation</Action></section>
}

function Footer({ go }: { go: (page: PageId) => void }) {
  return <footer className={styles.footer}>
    <div className={styles.footerGrid}>
      <div className={styles.footerLinks}><span className={styles.eyebrow}>Explore</span><button type="button" onClick={() => go('frequency')}>Frequency</button><button type="button" onClick={() => go('healer')}>Healer</button><button type="button" onClick={() => go('maker')}>Maker</button><button type="button" onClick={() => go('press')}>Media</button><button type="button" onClick={() => go('about')}>About</button></div>
      <div className={styles.footerLinks}><span className={styles.eyebrow}>Get in touch</span><button type="button" onClick={() => go('press')}>Press kit</button><button type="button" onClick={() => go('contact')}>Work with me</button><button type="button" onClick={() => go('contact')}>Say hello</button></div>
      <div className={styles.footerPaths}><span className={styles.eyebrow}>Four ways in</span>{PAGES.filter((item) => item.sigil).map((item) => <button key={item.id} type="button" onClick={() => go(item.id)}><Mark name={item.sigil!} /><span>{item.label}</span></button>)}</div>
      <div className={styles.footerSignup}><span className={styles.eyebrow}>The Frequency letter</span><DraftTag>Signup connection needed</DraftTag><p>Where I&apos;ll be, what I&apos;m building, what I&apos;m learning the hard way. Only sent when there is something worth saying.</p></div>
      <aside className={styles.footerAd}><span className={styles.eyebrow}>This site is built on</span><strong>Frequency <em>Sites</em></strong><p>Frequency Sites is the website tool inside Frequency. Your work, your look, plugged into your community.</p><DraftTag>Frequency Sites destination needed</DraftTag></aside>
    </div>
    <div className={styles.footerLegal}><span>Made by hand in Southern California</span><span>© {new Date().getFullYear()} Daniel Tyack</span></div>
    <Image className={styles.footerWordmark} src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={900} height={200} unoptimized />
    <small>Private draft preview · nothing here is published</small>
  </footer>
}

export function DanielTyackSitePreview({ pageSlug = 'home' }: { pageSlug?: string }) {
  const initialPage = pageSlug === 'media' ? 'press' : pageSlug
  const [page, setPage] = useState<PageId>(PAGES.some((item) => item.id === initialPage) ? initialPage as PageId : 'home')
  const [menuOpen, setMenuOpen] = useState(false)
  const go = (next: PageId) => { setPage(next); setMenuOpen(false); window.scrollTo({ top: 0, behavior: 'instant' }) }
  const current = PAGES.find((item) => item.id === page) ?? PAGES[0]
  const content = page === 'home' ? <Home go={go} /> : page === 'frequency' ? <FrequencyPage go={go} /> : page === 'healer' ? <HealerPage go={go} /> : page === 'maker' ? <MakerPage go={go} /> : page === 'press' ? <MediaPage go={go} /> : page === 'about' ? <AboutPage go={go} /> : <ContactPage />
  return <div className={styles.site} data-website-theme="DanielTyack" data-house-theme="daniel-tyack">
    <div className={styles.previewNotice} role="note">Private Daniel Tyack draft preview · pages and words in this panel are not published</div>
    <header className={styles.header}>
      <button className={styles.brand} type="button" onClick={() => go('home')} aria-label="Daniel Tyack home"><Image src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={188} height={44} unoptimized /></button>
      <button className={styles.menuToggle} type="button" aria-expanded={menuOpen} aria-controls="dt-site-nav" onClick={() => setMenuOpen((open) => !open)}><span>{menuOpen ? 'Close' : 'Menu'}</span><Icon name={menuOpen ? 'close' : 'menu'} /></button>
      <nav id="dt-site-nav" className={`${styles.nav} ${menuOpen ? styles.navOpen : ''}`} aria-label="Daniel Tyack site">
        {NAV_ITEMS.map((item) => <button key={item.id} type="button" className={page === item.id ? styles.navCurrent : ''} aria-current={page === item.id ? 'page' : undefined} onClick={() => go(item.id)}>{item.label}</button>)}
        <button type="button" className={styles.navCta} onClick={() => go('contact')}>Say hello<Icon name="arrow-up-right" /></button>
      </nav>
    </header>
    <div className={styles.currentPage} aria-live="polite"><Mark name={current.sigil ?? 'founder'} />{current.label}</div>
    <main key={page} className={styles.main}>{content}</main>
    <Footer go={go} />
  </div>
}
