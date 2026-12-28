'use client'

import Image from 'next/image'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import styles from './daniel-tyack-site-preview.module.css'

type PageId = 'home' | 'frequency' | 'healer' | 'maker' | 'press' | 'about' | 'contact'
type Page = { id: PageId; label: string; sigil?: string }

const PAGES: Page[] = [
  { id: 'home', label: 'Home' },
  { id: 'frequency', label: 'Frequency', sigil: 'founder' },
  { id: 'healer', label: 'Healer', sigil: 'healer' },
  { id: 'maker', label: 'Maker', sigil: 'maker' },
  { id: 'press', label: 'Media', sigil: 'expression' },
  { id: 'about', label: 'About' },
  { id: 'contact', label: 'Contact' },
]
export const NAV_ITEMS = PAGES.filter((page) => page.sigil)
export const base = '/brand/daniel-tyack-site'
export const PARTS = [
  { id: 'frequency' as const, title: 'Frequency', sigil: 'founder', verb: 'Join in', line: 'The local community I started in North County San Diego. Circles, gatherings and the app that runs them.', photo: 'circle-wide.jpg' },
  { id: 'healer' as const, title: 'Healer', sigil: 'healer', verb: 'Breathe', line: 'Breathwork, sits and one to one sessions. In person in North County, or online.', photo: 'meditating.jpg' },
  { id: 'maker' as const, title: 'Maker', sigil: 'maker', verb: 'Build it', line: 'Brand identity, interiors and custom furniture for healers, studios and small businesses.', photo: 'skate-curb.jpg' },
  { id: 'press' as const, title: 'Media', sigil: 'expression', verb: 'Speak', line: 'Talks, podcasts and press. Bios, photos and topics, ready to use.', photo: 'guitar-electric.jpg' },
]
export const SNAPSHOTS = [
  ['skate-kickflip.jpg', 'Still skating', -4, 0],
  ['beach-dance.jpg', 'Beach circle', 3, 34],
  ['chickens.jpg', 'Chicken time', -2, -6],
  ['skate-sunset.jpg', 'Golden hour', 4, 26],
  ['guitar-acoustic.jpg', 'Guitar on the grass', -3, 4],
] as const

export function Icon({ name, className = '' }: { name: string; className?: string }) {
  return <svg aria-hidden="true" className={`${styles.icon} ${className}`}><use href={`${base}/icons.svg#${name}`} /></svg>
}

// The supplied sigils draw in currentColor. As an <img> they always rendered black (invisible on the leather pages), so
// each one is a mask over the surrounding ink, the way the archive's Sigil component inherits colour.
export function Mark({ name, className = '', label, el }: { name: string; className?: string; label?: string; el?: string }) {
  const style = { '--sigil-src': `url(${base}/sigils/${name}.svg)` } as CSSProperties
  return label ? <span data-el={el} className={`${styles.sigil} ${className}`} style={style} role="img" aria-label={label} /> : <span data-el={el} className={`${styles.sigil} ${className}`} style={style} aria-hidden="true" />
}

export function Photo({ name, alt, className = '', position = '50% 50%', el }: { name: string; alt: string; className?: string; position?: string; el?: string }) {
  return <span data-el={el} className={`${styles.photo} ${className}`}>
    <Image src={`${base}/photos/${name}`} alt={alt} fill sizes="(max-width: 760px) 90vw, 48vw" unoptimized style={{ objectPosition: position }} />
  </span>
}

export function Label({ children, className = '', el }: { children: ReactNode; className?: string; el?: string }) {
  return <span data-el={el} className={`${styles.eyebrow} ${className}`}>{children}</span>
}

export function Patch({ children, tone = 'plumeria', rotate = -4, el }: { children: ReactNode; tone?: string; rotate?: number; el?: string }) {
  return <span data-el={el} className={`${styles.patch} ${styles[tone] ?? ''}`} style={{ transform: `rotate(${rotate}deg)` }}>{children}</span>
}

function DraftTag({ children }: { children: ReactNode }) {
  return <span className={styles.draftTag}>Draft placeholder · {children}</span>
}

function Action({ children, onClick, quiet = false, disabled = false, el }: { children: ReactNode; onClick?: () => void; quiet?: boolean; disabled?: boolean; el?: string }) {
  return <button data-el={el} className={`${styles.action} ${quiet ? styles.actionQuiet : ''}`} type="button" onClick={onClick} disabled={disabled}>
    {children}<Icon name="arrow-up-right" />
  </button>
}

function SpinBadge({ go }: { go: (page: PageId) => void }) {
  return <button data-el="badge" className={styles.spinBadge} onClick={() => go('contact')} type="button" aria-label="Come say hi">
    <svg viewBox="0 0 200 200" aria-hidden="true"><defs><path id="daniel-spin-badge" d="M100,100 m-76,0 a76,76 0 1,1 152,0 a76,76 0 1,1 -152,0" /></defs><text><textPath href="#daniel-spin-badge" textLength="468">COME SAY HI · COME SAY HI · </textPath></text></svg><Icon name="arrow-up-right" />
  </button>
}

export function Marquee() {
  return <div className={styles.marqueeWrap} aria-hidden="true" data-demo-section="marquee">
    <div className={styles.marquee}><span>{Array.from({ length: 4 }, (_, index) => <span key={index}>Join in <i /> Breathe <i /> Build it <i /> Speak <i /></span>)}</span></div>
  </div>
}

function PageHero({ eyebrow, title, line, sigil, tone = 'plumeria', kit }: { eyebrow: string; title: ReactNode; line?: string; sigil?: string; tone?: string; kit?: string }) {
  return <section data-theme-section={kit} data-el-root={kit ? '' : undefined} className={`${styles.pageHero} ${styles[tone] ?? ''}`}>
    {sigil && <Mark el="sigil" name={sigil} className={styles.pageSigil} />}
    <div data-el-group className={styles.pageHeroCopy}><Patch el="label" tone={tone}>{eyebrow}</Patch><h1 data-el="title">{title}</h1>{line && <p data-el="lead">{line}</p>}</div>
  </section>
}

export function SectionTitle({ label, title, el }: { label: string; title: ReactNode; el?: string }) {
  return <div data-el={el} className={styles.sectionTitle}><Label>{label}</Label><h2>{title}</h2></div>
}

function Ask({ title, line, go, tone = 'lagoon', cta = 'Start a conversation', sigil, kit }: { title: string; line: string; go: (page: PageId) => void; tone?: string; cta?: string; sigil?: string; kit?: string }) {
  return <section data-theme-section={kit} data-el-root={kit ? '' : undefined} className={`${styles.ask} ${styles[tone] ?? ''}`}>
    {sigil && <Mark el="sigil" name={sigil} className={styles.askSigil} />}
    <div data-el-group><h2 data-el="title">{title}</h2><p data-el="lead">{line}</p></div><Action el="action" onClick={() => go('contact')}>{cta}</Action>
  </section>
}

function SampleGatherings({ go, heading = true, kit = 'kit-home-gatherings' }: { go: (page: PageId) => void; heading?: boolean; kit?: string }) {
  return <section data-theme-section={kit} data-el-root={kit ? '' : undefined} className={styles.gatherings} data-demo-section="gatherings">
    {heading && <div data-el="heading" className={styles.gatheringHeading}><SectionTitle label="Frequency gatherings" title={<>Next up.<br /><em>Come along.</em></>} /><Action quiet onClick={() => go('frequency')}>All gatherings</Action></div>}
    <div data-el="events" className={styles.gatheringsEmpty} role="note"><DraftTag>verified event calendar needed</DraftTag><p>No event names, dates, places or availability are published until Daniel supplies the live calendar.</p></div>
  </section>
}

function Home({ go }: { go: (page: PageId) => void }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const [quote, setQuote] = useState(0)
  const voices = ['Client', 'Event host', 'Frequency member']
  return <>
    <section data-theme-section="kit-home-hero" data-el-root className={styles.homeHero} data-demo-section="home-hero">
      <div data-el-group className={styles.heroCopy}><Label el="label">Founder of Frequency · North County San Diego</Label><h1 data-el="title"><span>Founder.</span><em>Healer.</em><span>Maker.</span></h1><p data-el="lead">I bring people together, lead breathwork and design things by hand. Pick the part you came for.</p><div data-el="actions" className={styles.actions}><Action onClick={() => go('contact')}>Work with me</Action><Action quiet onClick={() => go('press')}>Media kit</Action></div></div>
      <Photo el="photo" name="headshot.jpg" alt="Daniel Tyack" className={styles.heroPhoto} position="50% 30%" />
      <SpinBadge go={go} />
    </section>
    <Marquee />
    <section data-theme-section="kit-home-story" data-el-root className={styles.story} data-demo-section="story">
      <div data-el-group className={styles.storyCopy}><Patch el="label" rotate={-5}>Hi, I&apos;m Daniel</Patch><p data-el="lead">I run Frequency, lead breathwork and design for people doing good work around here. <em>Off the clock I&apos;m usually on a skateboard.</em> Most of what I do starts with getting people in the same place.</p><Action el="action" quiet onClick={() => go('about')}>Read the story</Action></div>
      <div data-el="photo" className={styles.storyPhoto}><Photo name="skate-selfie.jpg" alt="Daniel skating downhill in green sunglasses" position="50% 30%" /><Patch tone="bone" rotate={-6}>Still rolling</Patch></div>
    </section>
    <section data-theme-section="kit-home-parts" data-el-root className={styles.parts} aria-label="Daniel's work" onMouseLeave={() => setHovered(null)} data-demo-section="parts">
      <div data-el="heading" className={styles.partsHeading}><SectionTitle label="What I do" title="Four ways in." /><Label>Start with the one you need</Label></div>
      {PARTS.map((part, index) => <button data-el={`part.${index}`} className={`${styles.part} ${hovered === index ? styles.partActive : ''}`} type="button" key={part.id} onMouseEnter={() => setHovered(index)} onFocus={() => setHovered(index)} onClick={() => go(part.id)} data-work-door={part.id}>
        <span className={styles.partNumber}>0{index + 1}</span><Mark name={part.sigil} className={styles.partMark} /><span className={styles.partCopy}><strong>{part.title}</strong><span>{part.line}</span></span><span className={styles.partVerb}>{part.verb}</span><Icon name="arrow-up-right" />
        <Photo name={part.photo} alt="" className={`${styles.partPreview} ${hovered === index ? styles.partPreviewOn : ''}`} />
      </button>)}
    </section>
    <section data-theme-section="kit-home-snapshots" data-el-root className={styles.snapshots} data-demo-section="snapshots"><div data-el="heading" className={styles.snapshotHeading}><Patch tone="lagoon" rotate={-3}>Off the clock</Patch><Label>Skating, music, chickens and the beach</Label></div><div data-el="photos" className={styles.snapshotGrid}>{SNAPSHOTS.map(([name, alt, tilt, offset]) => <figure key={name} data-home-snapshot={name} style={{ marginTop: `${offset}px`, transform: `rotate(${tilt}deg)` }}><Photo name={name} alt={alt} /></figure>)}</div></section>
    <section data-theme-section="kit-home-frequency" data-el-root className={styles.frequencyBand} data-demo-section="frequency-band"><div data-el="label" className={styles.bandTop}><Patch tone="leather" rotate={-4}>01 · The community</Patch><Mark name="founder" className={styles.bandSigil} /></div><h2 data-el="title">Frequency</h2><div data-el="lead" className={styles.bandBottom}><p>Frequency helps people in North County San Diego meet up, slow down and keep in touch between gatherings. The beta is open now.</p><Action quiet onClick={() => go('frequency')}>See Frequency</Action></div></section>
    <SampleGatherings go={go} />
    <section data-theme-section="kit-home-healer" data-el-root className={styles.healerFeature} data-demo-section="healer-feature"><div data-el="photo" className={styles.featureSigil}><Mark name="healer" /><Photo name="practice-standing.jpg" alt="Daniel standing with his hands in prayer, a group behind him" /></div><div data-el-group><Patch el="label" tone="lagoon" rotate={-4}>02 · Healer</Patch><h2 data-el="title">Come as <em>you are.</em></h2><p data-el="lead">Breathwork, sits and plain conversation, one to one or in a small group. I share what has helped me. No fixing, no promises.</p><Action el="action" quiet onClick={() => go('healer')}>See sessions</Action></div></section>
    <section data-theme-section="kit-home-maker" data-el-root className={`${styles.makerFeature} dt-grain`} data-demo-section="maker-feature"><div data-el-group><Patch el="label" tone="leather" rotate={-4}>03 · Maker</Patch><h2 data-el="title">Made by hand.</h2><p data-el="lead">Brands, interiors and custom pieces for people who want their work to look like them. Built slowly and made to be used.</p><Action el="action" quiet onClick={() => go('maker')}>See the work</Action></div><Mark el="sigil" name="maker" className={styles.makerSigil} /></section>
    <section data-theme-section="kit-home-media" data-el-root className={styles.mediaFeature} data-demo-section="media-feature"><div data-el="title" className={styles.mediaFeatureHead}><h2>Talks <em>&amp; press.</em></h2><Mark name="expression" /></div><p data-el="lead">Talks, podcasts and panels on community, practice and building things by hand. Happy to talk about what went wrong, too.</p><div className={styles.reelPlaceholder} aria-label="Speaking reel placeholder"><Icon name="play" /><Label>Video · speaking reel</Label><DraftTag>media reel file needed</DraftTag></div><div className={styles.talkPlaceholders}>{[1, 2, 3].map((i) => <article key={i}><strong>0{i}</strong><span><DraftTag>Signature talk title {i}</DraftTag></span></article>)}</div><div data-el="actions" className={styles.actions}><Action onClick={() => go('contact')}>Invite me to speak</Action><Action quiet onClick={() => go('press')}>Media kit</Action></div></section>
    <section className={styles.voices} data-demo-section="voices"><Label>What people say · 0{quote + 1} / 03</Label><p><DraftTag>testimonial from a {voices[quote].toLowerCase()}: one specific sentence about what changed</DraftTag></p><div className={styles.voiceControls} aria-label="Sample testimonial placeholders">{voices.map((voice, index) => <button key={voice} aria-label={`Show ${voice} quote placeholder`} aria-pressed={quote === index} className={quote === index ? styles.voiceCurrent : ''} onClick={() => setQuote(index)} type="button" />)}<Label>Name · {voices[quote]}</Label></div></section>
    <section data-theme-section="kit-home-closer" data-el-root className={styles.closer} data-demo-section="closer"><div data-el="title"><PrintRule /><h2>The<br /><em>letter.</em></h2></div><div data-el-group><p data-el="lead">The Frequency letter: what&apos;s coming up in North County, what I&apos;m working on and what I&apos;m learning. Sent when there&apos;s news, not on a schedule.</p><Signup /><Action el="action" quiet onClick={() => go('contact')}>Or just say hello</Action></div></section>
  </>
}

export function PrintRule({ children = 'Now and then', el }: { children?: ReactNode; el?: string }) {
  return <div data-el={el} className={styles.printRule}><span>{children}</span></div>
}

function Signup() {
  const id = `dt-signup-email-${useId().replace(/:/g, '')}`
  return <form className={styles.signup} onSubmit={(event) => event.preventDefault()}><label htmlFor={id}>Email address</label><Input id={id} type="email" placeholder="you@somewhere.com" disabled /><button type="submit" disabled>Count me in <Icon name="arrow-right" /></button><DraftTag>Signup connection needed · no data is sent</DraftTag></form>
}

function FrequencyPage({ go }: { go: (page: PageId) => void }) {
  return <>
    <PageHero kit="kit-frequency-hero" eyebrow="01 · Founded by Daniel" title="Frequency" line="A local community in North County San Diego. We help people meet in person, slow down and keep in touch between gatherings. The beta is open now." sigil="founder" tone="hibiscus" />
    <section data-theme-section="kit-frequency-cards" data-el-root className={styles.frequencyCards}><article data-el="card.0"><b>01</b><h2>Gather</h2><p>Small groups that meet on a steady rhythm in parks, on beaches, in backyards and studios around North County.</p></article><article data-el="card.1"><b>02</b><h2>Practice</h2><p>Simple things on a timer: breathing, moving, sitting still. Do them alone or with your group.</p></article><article data-el="card.2"><b>03</b><h2>Host</h2><p>Coaches, hosts and local businesses run their groups on Frequency: events, members and payments in one place.</p></article></section>
    <section data-theme-section="kit-frequency-story" data-el-root className={styles.frequencyStory}><div data-el="copy"><SectionTitle label="Why I started it" title="Making friends as an adult is hard." /><p>I wanted meeting your neighbors to feel normal again, <em>and the people who host it to make a living doing it.</em></p></div><div data-el="photos" className={styles.photoPair}><Photo name="circle-wide.jpg" alt="A circle of people on the grass with their arms raised" /><Photo name="beach-dance.jpg" alt="People dancing together at the beach" /></div></section>
    <SampleGatherings kit="kit-frequency-gatherings" go={go} />
    <Ask kit="kit-frequency-ask" title="Try one gathering." line="Come once and see if it fits. Bring a friend if you like." go={go} tone="plumeria" cta="Join Frequency" sigil="founder" />
  </>
}

export function StepCards({ label, steps, tone = 'hibiscus', kit }: { label: string; steps: [string, string][]; tone?: string; kit?: string }) {
  return <section data-theme-section={kit} data-el-root={kit ? '' : undefined} className={styles.steps}><Label el="label">{label}</Label><div data-el="steps">{steps.map(([title, line], index) => <article key={title}><b>{`0${index + 1}`}</b><h3>{title}</h3><p>{line}</p><i className={styles[`step${tone[0]?.toUpperCase()}${tone.slice(1)}`]} /></article>)}</div></section>
}

function HealerPage({ go }: { go: (page: PageId) => void }) {
  const offerings = [
    ['1:1 sessions', 'Just you and me, in person in North County or online. We start with what is going on and find one honest next step.'],
    ['Breathwork circles', 'A small group and an hour of guided breathing. Some people find it settles them. Try it and see.'],
    ['Ceremony & sound', 'Simple ceremony and sound for moments worth marking: a birthday, a loss, a new start. Grounded, no theatre.'],
  ]
  return <>
    <PageHero kit="kit-healer-hero" eyebrow="02 · Healer" title={<>Come as <em>you are.</em></>} line="For when you feel wired, stuck or like you're carrying a lot. We slow down, breathe and talk plainly. This is not medical or mental health care, and there are no promised outcomes." sigil="healer" tone="lagoon" />
    <section data-theme-section="kit-healer-services" data-el-root className={styles.healerServices}><div data-el="photo" className={styles.servicePhoto}><Photo name="meditating.jpg" alt="Daniel sitting in meditation with a group behind him" position="50% 25%" /><Patch tone="bone" rotate={5}>In person or online</Patch></div><div data-el="list"><Label>Ways to work with me</Label>{offerings.map(([title, line], index) => <article key={title}><b>0{index + 1}</b><h2>{title}</h2><p>{line}</p><span>Ask about this <Icon name="arrow-up-right" /></span></article>)}</div></section>
    <StepCards kit="kit-healer-steps" label="How a session goes" tone="lagoon" steps={[
      ['Arrive', 'We slow down. You say what is true today, not what sounds good.'],
      ['Breathe', 'We work with the body first. The mind catches up.'],
      ['Land', 'You leave with one small thing to practice, not a reading list.'],
    ]} />
    <QuoteCard name="Name" role="Client" line="Testimonial: one specific sentence about what changed." />
    <Ask kit="kit-healer-ask" title="Not sure where to start?" line="Tell me what is going on and I'll suggest a session that fits, or point you somewhere better." go={go} tone="lagoon" cta="Book a session" sigil="healer" />
  </>
}

function QuoteCard({ name, role, line }: { name: string; role: string; line: string }) {
  return <section className={styles.quoteCard}><Mark name="healer" /><p><DraftTag>{line}</DraftTag></p><Label>{name} · {role} · attribution and permission unverified</Label></section>
}

function MakerPage({ go }: { go: (page: PageId) => void }) {
  const work = [['Furniture', 'plumeria', '4/5'], ['Brand', 'hibiscus', '1/1'], ['Space', 'lagoon', '4/5'], ['Object', 'leather', '1/1']]
  return <>
    <PageHero kit="kit-maker-hero" eyebrow="03 · Maker" title={<>Made by <em>hand.</em></>} line="Brand identity, interiors and custom furniture for healers, studios and small businesses who want their work to look like them." sigil="maker" tone="plumeria" />
    <section data-theme-section="kit-maker-services" data-el-root className={styles.makerServices}><article data-el="card.0"><Patch tone="hibiscus">Design</Patch><h2>Brand &amp; space</h2><p>Logos, websites, signage and interiors. It should feel like you, not like a template.</p><Action onClick={() => go('contact')}>Start a project</Action></article><article data-el="card.1"><Patch tone="bone">Craft</Patch><h2>Custom builds</h2><p>Tables, altars and benches in solid wood, built to order and made for everyday use.</p><Action onClick={() => go('contact')}>Request a custom piece</Action></article></section>
      <section className={styles.workSection}><div className={styles.snapshotHeading}><Patch rotate={-4}>Off the bench</Patch><Label>Selected work</Label></div><div className={styles.workGrid}>{work.map(([kind, tone, ratio], index) => <article key={kind} style={{ marginTop: `${index % 2 ? 40 : 0}px` }}><div className={`${styles.workArt} ${styles[`work${tone[0]?.toUpperCase()}${tone.slice(1)}`]}`} style={{ aspectRatio: ratio }}><Mark name="maker" /><DraftTag>portfolio photo needed</DraftTag></div><Label>Year · materials or scope unverified</Label><h3><DraftTag>Piece name · {kind}</DraftTag></h3></article>)}</div><DraftTag>sample work categories · replace with verified projects and portfolio facts</DraftTag></section>
    <StepCards kit="kit-maker-steps" label="How a build goes" tone="plumeria" steps={[
      ['Listen', 'What is it for, who touches it, what should it feel like in ten years.'],
      ['Draw', 'Sketches and samples until it is obviously right.'],
      ['Build', 'Then I make it, and you get the thing, not a deck about the thing.'],
    ]} />
    <Ask kit="kit-maker-ask" title="Got an idea?" line="Bring it half-formed. We'll shape it together." go={go} tone="plumeria" cta="Start a project" sigil="maker" />
  </>
}

function CopyBlock({ title, length, text }: { title: string; length: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => { await navigator.clipboard?.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1500) }
  return <article className={styles.copyBlock}><div><Label>{title} · {length}</Label><button type="button" onClick={() => void copy()} aria-label={`Copy ${title}`}>{copied ? 'Copied' : 'Copy placeholder'}</button></div><p><DraftTag>{text}</DraftTag></p></article>
}

function MediaPage({ go }: { go: (page: PageId) => void }) {
  const photos = [['Portrait', 'headshot.jpg'], ['Out and about', 'market.jpg'], ['Practice', 'meditating.jpg'], ['Music', 'guitar-acoustic.jpg']]
  return <>
    <PageHero kit="kit-media-hero" eyebrow="04 · Media" title={<>Media <em>kit.</em></>} line="Bios, photos and talk topics for hosts and journalists. Take what you need, and ask if something is missing." sigil="expression" tone="bone" />
    <section data-theme-section="kit-media-layout" data-el-root className={styles.mediaLayout}><div data-el="copy"><Label>Words you can lift</Label><CopyBlock title="Short bio" length="50 words" text="Daniel Tyack is the founder of Frequency… (approved short bio)." /><CopyBlock title="Long bio" length="150 words" text="Approved long bio covering Frequency, the healing work, and the design and craft practice." /><CopyBlock title="Intro for hosts" length="read it aloud" text="Two sentences a host can read to bring Daniel on." /><Label>What I talk about</Label><div className={styles.talkCards}>{[1, 2, 3].map((index) => <article key={index}><b>0{index}</b><h2><DraftTag>Talk title {index}</DraftTag></h2><p><DraftTag>Summary and takeaways unverified</DraftTag></p></article>)}</div></div>
      <aside data-el="aside" className={styles.mediaAside}><article className={styles.pressKit}><Label>One file</Label><h2>Press kit</h2><p>Bios, photos, topics and logos. The source package describes a press kit, but no approved file is included.</p><button type="button" disabled><Icon name="download" />Press kit file needed</button><DraftTag>download unavailable until file is supplied</DraftTag></article><Label>Photos · credit details unverified</Label><div className={styles.mediaPhotos}>{photos.map(([label, photo]) => <figure key={photo}><Photo name={photo} alt={label} /><button type="button" disabled aria-label={`Download ${label}`}>↓</button></figure>)}</div><article className={styles.mediaContact}><Label>Media contact</Label><DraftTag>Verified public contact route needed</DraftTag><Action onClick={() => go('contact')}>Send a request</Action></article></aside></section>
    <section className={styles.coverage}><div className={styles.snapshotHeading}><Patch tone="lagoon" rotate={3}>On the record</Patch><Label>Coverage</Label></div>{['Podcast', 'Article', 'Talk'].map((kind, index) => <article key={kind} style={{ marginLeft: index === 1 ? 'clamp(0px,3vw,40px)' : 0 }}><Label>{kind} · Date</Label><h3><DraftTag>Outlet · headline or episode title</DraftTag></h3><span>Verified link needed <Icon name="arrow-up-right" /></span></article>)}</section>
    <Ask kit="kit-media-ask" title="Need a speaker?" line="Stages, podcasts, panels and articles. Send the date, the audience and the topic, and I'll reply." go={go} tone="hibiscus" cta="Invite me" sigil="expression" />
  </>
}

function AboutPage({ go }: { go: (page: PageId) => void }) {
  const chapters = ['Where I come from', 'What broke open', 'The work', 'Now']
  return <>
    <PageHero kit="kit-about-hero" eyebrow="About" title={<>The long{' '}<br /><em>way round.</em></>} line="Skater, builder, healer, founder. How it all connects." />
    <section data-theme-section="kit-about-layout" data-el-root className={styles.aboutLayout}><Photo el="photo" name="market.jpg" alt="Daniel in an aloha shirt at an outdoor market" className={styles.aboutPhoto} position="48% 30%" /><div data-el="copy">{chapters.map((chapter, index) => <article key={chapter}><Label>Chapter 0{index + 1}</Label><h2>{chapter}</h2><p><DraftTag>Daniel&apos;s approved words for this chapter · content needed</DraftTag></p></article>)}</div></section>
    <section data-theme-section="kit-about-routes" data-el-root className={styles.aboutRoutes}><PrintRule el="label">Where it all went</PrintRule><div data-el="links">{PARTS.map((part) => <button key={part.id} onClick={() => go(part.id)} type="button"><Mark name={part.sigil} /><strong>{part.title}</strong><Label>{part.verb}</Label></button>)}</div></section>
  </>
}

function ContactPage() {
  const [kind, setKind] = useState('A session')
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const extra = kind === 'A project' ? 'What are we making?' : kind === 'Speaking or press' ? 'Event or outlet, and date' : null
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); setOpen(true) }
  return <>
    <PageHero kit="kit-contact-hero" eyebrow="Contact" title={<>Say <em>hello.</em></>} line="I read every message myself. Tell me what you have in mind and I'll write back." sigil="expression" tone="lagoon" />
    <section data-theme-section="kit-contact-layout" data-el-root className={styles.contactLayout}><form data-el="form" className={styles.contactForm} data-demo-contact onSubmit={submit}>
      <fieldset><legend>This is about</legend>{['Frequency', 'A session', 'A project', 'Speaking or press'].map((topic) => <label key={topic}><Input variant="seamless" type="radio" name="kind" value={topic} checked={kind === topic} onChange={() => setKind(topic)} />{topic}</label>)}</fieldset>
      <label>Your name<Input disabled placeholder="Name" name="name" autoComplete="name" /></label><label>Email<Input disabled placeholder="Email" name="email" type="email" autoComplete="email" /></label>
      {extra && <label>{extra}<Input disabled name="context" /></label>}<div className={styles.contactMockField}><span className={styles.contactFormLabel}>What&apos;s on your mind?</span><div className={styles.contactMessage} role="textbox" aria-label="What's on your mind?" aria-disabled="true" aria-multiline="true">No need to polish it.</div></div>
      <Checkbox label="Send me the Frequency letter" className={styles.contactConsentInput} wrapperClassName={styles.optIn} disabled name="newsletter" /><button className={styles.action} type="submit">Preview message <Icon name="arrow-up-right" /></button><p className={styles.formNote}>Private preview only. This form never sends or stores a message. Contact connection needed.</p>
    </form><aside data-el="photo" className={styles.contactPhoto}><Photo name="chickens.jpg" alt="Daniel sitting with two chickens" position="50% 35%" /><Label>North County San Diego · In person and online</Label></aside></section>
    {open && <PreviewDialog onClose={close} />}
  </>
}

function PreviewDialog({ onClose }: { onClose: () => void }) {
  const back = useRef<HTMLButtonElement>(null)
  // Focus lands on the only action and Escape closes, so keyboard users are never stranded behind the backdrop.
  useEffect(() => {
    const button = back.current
    const opener = button?.ownerDocument.activeElement as HTMLElement | null
    button?.focus()
    const view = button?.ownerDocument.defaultView
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    view?.addEventListener('keydown', onKey)
    return () => { view?.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [onClose])
  return <div className={styles.dialogBackdrop} role="presentation" onClick={onClose}><section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="contact-dialog-title" onClick={(event) => event.stopPropagation()}><h2 id="contact-dialog-title">Preview only</h2><p>Your draft is not sent. A verified contact route must be connected before this form can deliver messages.</p><button ref={back} type="button" onClick={onClose}>Back to the form</button></section></div>
}

function Footer({ go }: { go: (page: PageId) => void }) {
  return <footer className={styles.footer}><div className={styles.footerGrid}>
    <nav className={styles.footerLinks} aria-label="Explore"><Label>Explore</Label>{NAV_ITEMS.map((page) => <button key={page.id} type="button" onClick={() => go(page.id)}>{page.label}</button>)}<button type="button" onClick={() => go('about')}>About</button></nav>
    <nav className={styles.footerLinks} aria-label="Get in touch"><Label>Get in touch</Label><button type="button" onClick={() => go('press')}>Press kit</button><button type="button" onClick={() => go('contact')}>Book me</button><button type="button" onClick={() => go('contact')}>Say hello</button></nav>
    <div className={styles.footerPaths}><Label>Four ways in</Label>{NAV_ITEMS.map((page) => <button key={page.id} type="button" onClick={() => go(page.id)}><Mark name={page.sigil!} /><span>{page.label}</span></button>)}</div>
    <div className={styles.footerSignup}><Label>The Frequency letter</Label><p>What&apos;s coming up in North County, what I&apos;m working on and what I&apos;m learning. Sent when there&apos;s news.</p><Signup /></div>
    <aside className={styles.footerAd}><Label>This site is built on</Label><strong>Frequency <em>Sites</em></strong><h3>Want a site like this one?</h3><p>Frequency Sites is the website builder inside Frequency. Your look, connected to your events and members.</p><button type="button" disabled>Frequency Sites destination needed <Icon name="arrow-up-right" /></button></aside>
  </div><div className={styles.footerLegal}><span>Made in North County San Diego</span><span>© 2026 Daniel Tyack</span></div><Image className={styles.footerWordmark} src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={900} height={200} unoptimized /><small>Private draft preview · nothing here is published</small></footer>
}

export function DanielTyackSitePreview({ pageSlug = 'home' }: { pageSlug?: string }) {
  const initial = pageSlug === 'media' ? 'press' : pageSlug
  const [page, setPage] = useState<PageId>(PAGES.some((item) => item.id === initial) ? initial as PageId : 'home')
  const [menuOpen, setMenuOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // The preview is portalled into the editor's iframe: scroll that frame's window, not the editor around it.
  const go = (next: PageId) => { setPage(next); setMenuOpen(false); root.current?.ownerDocument.defaultView?.scrollTo({ top: 0, behavior: 'instant' }) }
  const current = PAGES.find((item) => item.id === page) ?? PAGES[0]
  const content = page === 'home' ? <Home go={go} /> : page === 'frequency' ? <FrequencyPage go={go} /> : page === 'healer' ? <HealerPage go={go} /> : page === 'maker' ? <MakerPage go={go} /> : page === 'press' ? <MediaPage go={go} /> : page === 'about' ? <AboutPage go={go} /> : <ContactPage />
  return <div ref={root} className={styles.site} data-website-theme="DanielTyack" data-house-theme="daniel-tyack">
    <div className={styles.previewNotice} role="note">Private Daniel Tyack draft preview · pages and words in this panel are not published</div>
    <header className={styles.header}><button className={styles.brand} type="button" onClick={() => go('home')} aria-label="Daniel Tyack home"><Image src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={188} height={44} unoptimized /></button>
      <button className={styles.menuToggle} type="button" aria-expanded={menuOpen} aria-controls="dt-site-nav" onClick={() => setMenuOpen((open) => !open)}><span>{menuOpen ? 'Close' : 'Menu'}</span><Icon name={menuOpen ? 'close' : 'menu'} /></button>
      <nav id="dt-site-nav" className={`${styles.nav} ${menuOpen ? styles.navOpen : ''}`} aria-label="Daniel Tyack site">{NAV_ITEMS.map((item) => <button key={item.id} type="button" className={page === item.id ? styles.navCurrent : ''} aria-current={page === item.id ? 'page' : undefined} onClick={() => go(item.id)}>{item.label}</button>)}<button type="button" className={styles.navCta} onClick={() => go('contact')}>Say hello<Icon name="arrow-up-right" /></button></nav>
    </header><div className={styles.currentPage} aria-live="polite"><Mark name={current.sigil ?? 'founder'} />{current.label}</div><main key={page} className={styles.main}>{content}</main><Footer go={go} />
  </div>
}
