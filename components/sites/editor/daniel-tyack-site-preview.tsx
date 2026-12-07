'use client'

import Image from 'next/image'
import { useState, type FormEvent, type ReactNode } from 'react'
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
const NAV_ITEMS = PAGES.filter((page) => page.sigil)
const base = '/brand/daniel-tyack-site'
const PARTS = [
  { id: 'frequency' as const, title: 'Frequency', sigil: 'founder', verb: 'Tune in', line: 'The community I started. Circles, gatherings and a crew of people done pretending.', photo: 'circle-wide.jpg' },
  { id: 'healer' as const, title: 'Healer', sigil: 'healer', verb: 'Breathe', line: 'Breath, ceremony and straight talk. One to one, or in a circle on the grass.', photo: 'meditating.jpg' },
  { id: 'maker' as const, title: 'Maker', sigil: 'maker', verb: 'Build it', line: 'Design and craft. Brands, spaces and things built by hand to outlast us.', photo: 'skate-curb.jpg' },
  { id: 'press' as const, title: 'Media', sigil: 'expression', verb: 'Say it', line: 'Talks, press and writing. The story, told out loud.', photo: 'guitar-electric.jpg' },
]
const SNAPSHOTS = [
  ['skate-kickflip.jpg', 'Still skating', -4, 0],
  ['beach-dance.jpg', 'Beach circle', 3, 34],
  ['chickens.jpg', 'Chicken time', -2, -6],
  ['skate-sunset.jpg', 'Golden hour', 4, 26],
  ['guitar-acoustic.jpg', 'Songs for the circle', -3, 4],
] as const

function Icon({ name, className = '' }: { name: string; className?: string }) {
  return <svg aria-hidden="true" className={`${styles.icon} ${className}`}><use href={`${base}/icons.svg#${name}`} /></svg>
}

function Mark({ name, className = '', label }: { name: string; className?: string; label?: string }) {
  return <Image className={`${styles.sigil} ${className}`} src={`${base}/sigils/${name}.svg`} alt={label ?? ''} width={160} height={160} unoptimized />
}

function Photo({ name, alt, className = '', position = '50% 50%' }: { name: string; alt: string; className?: string; position?: string }) {
  return <div className={`${styles.photo} ${className}`}>
    <Image src={`${base}/photos/${name}`} alt={alt} fill sizes="(max-width: 760px) 90vw, 48vw" unoptimized style={{ objectPosition: position }} />
  </div>
}

function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`${styles.eyebrow} ${className}`}>{children}</span>
}

function Patch({ children, tone = 'plumeria', rotate = -4 }: { children: ReactNode; tone?: string; rotate?: number }) {
  return <span className={`${styles.patch} ${styles[tone] ?? ''}`} style={{ transform: `rotate(${rotate}deg)` }}>{children}</span>
}

function DraftTag({ children }: { children: ReactNode }) {
  return <span className={styles.draftTag}>Draft placeholder · {children}</span>
}

function Action({ children, onClick, quiet = false, disabled = false }: { children: ReactNode; onClick?: () => void; quiet?: boolean; disabled?: boolean }) {
  return <button className={`${styles.action} ${quiet ? styles.actionQuiet : ''}`} type="button" onClick={onClick} disabled={disabled}>
    {children}<Icon name="arrow-up-right" />
  </button>
}

function SpinBadge({ go }: { go: (page: PageId) => void }) {
  return <button className={styles.spinBadge} onClick={() => go('contact')} type="button" aria-label="Come say hi">
    <svg viewBox="0 0 200 200" aria-hidden="true"><defs><path id="daniel-spin-badge" d="M100,100 m-76,0 a76,76 0 1,1 152,0 a76,76 0 1,1 -152,0" /></defs><text><textPath href="#daniel-spin-badge" textLength="468">COME SAY HI · COME SAY HI · </textPath></text></svg><Icon name="arrow-up-right" />
  </button>
}

function Marquee() {
  return <div className={styles.marqueeWrap} aria-label="Tune in, breathe, build it, say it" data-demo-section="marquee">
    <div className={styles.marquee}><span>{Array.from({ length: 4 }, (_, index) => <span key={index}>Tune in <i /> Breathe <i /> Build it <i /> Say it <i /></span>)}</span></div>
  </div>
}

function PageHero({ eyebrow, title, line, sigil, tone = 'plumeria' }: { eyebrow: string; title: ReactNode; line?: string; sigil?: string; tone?: string }) {
  return <section className={`${styles.pageHero} ${styles[tone] ?? ''}`}>
    {sigil && <Mark name={sigil} className={styles.pageSigil} />}
    <div className={styles.pageHeroCopy}><Patch tone={tone}>{eyebrow}</Patch><h1>{title}</h1>{line && <p>{line}</p>}</div>
  </section>
}

function SectionTitle({ label, title }: { label: string; title: ReactNode }) {
  return <div className={styles.sectionTitle}><Label>{label}</Label><h2>{title}</h2></div>
}

function Ask({ title, line, go, tone = 'lagoon', cta = 'Start a conversation', sigil }: { title: string; line: string; go: (page: PageId) => void; tone?: string; cta?: string; sigil?: string }) {
  return <section className={`${styles.ask} ${styles[tone] ?? ''}`}>
    {sigil && <Mark name={sigil} className={styles.askSigil} />}
    <div><h2>{title}</h2><p>{line}</p></div><Action onClick={() => go('contact')}>{cta}</Action>
  </section>
}

function SampleGatherings({ go, heading = true }: { go: (page: PageId) => void; heading?: boolean }) {
  return <section className={styles.gatherings} data-demo-section="gatherings">
    {heading && <div className={styles.gatheringHeading}><SectionTitle label="Frequency gatherings" title={<>Next up.<br /><em>Pull up.</em></>} /><Action quiet onClick={() => go('frequency')}>All gatherings</Action></div>}
    <div className={styles.gatheringsEmpty} role="note"><DraftTag>verified event calendar needed</DraftTag><p>No event names, dates, places or availability are published until Daniel supplies the live calendar.</p></div>
  </section>
}

function Home({ go }: { go: (page: PageId) => void }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const [quote, setQuote] = useState(0)
  const voices = ['Client', 'Event host', 'Frequency member']
  return <>
    <section className={styles.homeHero} data-demo-section="home-hero">
      <div className={styles.heroCopy}><Label>Founder of Frequency · Southern California</Label><h1><span>Founder.</span><em>Healer.</em><span>Maker.</span></h1><p>I build communities, practices and objects that bring people back to themselves. No gurus. No costume.</p><div className={styles.actions}><Action onClick={() => go('contact')}>Work with me</Action><Action quiet onClick={() => go('press')}>Media kit</Action></div></div>
      <Photo name="headshot.jpg" alt="Daniel Tyack" className={styles.heroPhoto} position="50% 30%" />
      <SpinBadge go={go} />
    </section>
    <Marquee />
    <section className={styles.story} data-demo-section="story">
      <div className={styles.storyCopy}><Patch rotate={-5}>Who&apos;s this</Patch><p>I&apos;m Daniel. Community builder, healer, maker, lifelong skater. <em>I&apos;ve lived a few lives and none of it was wasted.</em> These days I gather people, hold space and build things with my hands.</p><Action quiet onClick={() => go('about')}>The long way round</Action></div>
      <div className={styles.storyPhoto}><Photo name="skate-selfie.jpg" alt="Daniel skating downhill in green sunglasses" position="50% 30%" /><Patch tone="bone" rotate={-6}>Still rolling</Patch></div>
    </section>
    <section className={styles.parts} aria-label="Daniel's work" onMouseLeave={() => setHovered(null)} data-demo-section="parts">
      <div className={styles.partsHeading}><SectionTitle label="A few things, all connected" title="Four ways in." /><Label>Pick the door that fits</Label></div>
      {PARTS.map((part, index) => <button className={`${styles.part} ${hovered === index ? styles.partActive : ''}`} type="button" key={part.id} onMouseEnter={() => setHovered(index)} onFocus={() => setHovered(index)} onClick={() => go(part.id)} data-work-door={part.id}>
        <span className={styles.partNumber}>0{index + 1}</span><Mark name={part.sigil} className={styles.partMark} /><span className={styles.partCopy}><strong>{part.title}</strong><span>{part.line}</span></span><span className={styles.partVerb}>{part.verb}</span><Icon name="arrow-up-right" />
        <Photo name={part.photo} alt="" className={`${styles.partPreview} ${hovered === index ? styles.partPreviewOn : ''}`} />
      </button>)}
    </section>
    <section className={styles.snapshots} data-demo-section="snapshots"><div className={styles.snapshotHeading}><Patch tone="lagoon" rotate={-3}>A big life</Patch><Label>Proof I practise what I preach</Label></div><div className={styles.snapshotGrid}>{SNAPSHOTS.map(([name, alt, tilt, offset]) => <figure key={name} data-home-snapshot={name} style={{ marginTop: `${offset}px`, transform: `rotate(${tilt}deg)` }}><Photo name={name} alt={alt} /></figure>)}</div></section>
    <section className={`${styles.frequencyBand} dt-grain`} data-demo-section="frequency-band"><div className={styles.bandTop}><Patch tone="leather" rotate={-4}>01 · The community</Patch><Mark name="founder" className={styles.bandSigil} /></div><h2>Frequency</h2><div className={styles.bandBottom}><p>A community for people who want to feel more and pretend less. We meet outside, we breathe, we tell the truth.</p><Action quiet onClick={() => go('frequency')}>Tune in</Action></div></section>
    <SampleGatherings go={go} />
    <section className={styles.healerFeature} data-demo-section="healer-feature"><div className={styles.featureSigil}><Mark name="healer" /><Photo name="practice-standing.jpg" alt="Daniel standing with his hands in prayer, a group behind him" /></div><div><Patch tone="lagoon" rotate={-4}>02 · Healer</Patch><h2>Come as <em>you are.</em></h2><p>Breath, ceremony and straight talk. No fixing. Just someone who has been through it, sitting next to you.</p><Action quiet onClick={() => go('healer')}>Breathe</Action></div></section>
    <section className={`${styles.makerFeature} dt-grain`} data-demo-section="maker-feature"><div><Patch tone="leather" rotate={-4}>03 · Maker</Patch><h2>Made by hand.</h2><p>Brands, spaces and objects with a pulse. Built slowly, meant to be used hard.</p><Action quiet onClick={() => go('maker')}>Build it</Action></div><Mark name="maker" className={styles.makerSigil} /></section>
    <section className={styles.mediaFeature} data-demo-section="media-feature"><div className={styles.mediaFeatureHead}><h2>Out <em>loud.</em></h2><Mark name="expression" /></div><p>Talks, podcasts and press. I&apos;ll tell the whole story, including the parts that don&apos;t flatter me.</p><div className={styles.reelPlaceholder} aria-label="Speaking reel placeholder"><Icon name="play" /><Label>Video · speaking reel</Label><DraftTag>media reel file needed</DraftTag></div><div className={styles.talkPlaceholders}>{[1, 2, 3].map((i) => <article key={i}><strong>0{i}</strong><span><DraftTag>Signature talk title {i}</DraftTag></span></article>)}</div><div className={styles.actions}><Action onClick={() => go('contact')}>Put me on your stage</Action><Action quiet onClick={() => go('press')}>Media kit</Action></div></section>
    <section className={styles.voices} data-demo-section="voices"><Label>Don&apos;t take my word for it · 0{quote + 1} / 03</Label><p><DraftTag>testimonial from a {voices[quote].toLowerCase()}: one specific sentence about what changed</DraftTag></p><div className={styles.voiceControls} aria-label="Sample testimonial placeholders">{voices.map((voice, index) => <button key={voice} aria-label={`Show ${voice} quote placeholder`} aria-pressed={quote === index} className={quote === index ? styles.voiceCurrent : ''} onClick={() => setQuote(index)} type="button" />)}<Label>Name · {voices[quote]}</Label></div></section>
    <section className={styles.closer} data-demo-section="closer"><div><PrintRule /><h2>Stay<br /><em>close.</em></h2></div><div><p>The Frequency letter. Where I&apos;ll be, what I&apos;m building, what I&apos;m learning the hard way. Only sent when there is something worth saying.</p><Signup /><Action quiet onClick={() => go('contact')}>Or just say hello</Action></div></section>
  </>
}

function PrintRule({ children = 'The story keeps going' }: { children?: ReactNode }) {
  return <div className={styles.printRule}><span>{children}</span></div>
}

function Signup() {
  return <form className={styles.signup} onSubmit={(event) => event.preventDefault()}><label htmlFor="dt-signup-email">Email address</label><Input id="dt-signup-email" type="email" placeholder="you@somewhere.com" disabled /><button type="submit" disabled>Count me in <Icon name="arrow-right" /></button><DraftTag>Signup connection needed · no data is sent</DraftTag></form>
}

function FrequencyPage({ go }: { go: (page: PageId) => void }) {
  return <>
    <PageHero eyebrow="01 · Founded by Daniel" title="Frequency" line="A community for people who want to feel more and pretend less. Find your people. Find your own signal." sigil="founder" tone="hibiscus" />
    <section className={styles.frequencyCards}><article><b>01</b><h2>Gather</h2><p>Parks, beaches, back yards, around a fire. We show up, shoes off, phones down.</p></article><article><b>02</b><h2>Practise</h2><p>Simple things, done often. Breathing, moving, sitting still, telling the truth.</p></article><article><b>03</b><h2>Build</h2><p>We make things together: nights, spaces, songs, each other.</p></article></section>
    <section className={styles.frequencyStory}><div><SectionTitle label="The point" title="What it feels like" /><p>Twelve strangers on a lawn with their arms in the air, <em>and nobody feels stupid.</em></p></div><div className={styles.photoPair}><Photo name="circle-wide.jpg" alt="A circle of people on the grass with their arms raised" /><Photo name="beach-dance.jpg" alt="People dancing together at the beach" /></div></section>
    <SampleGatherings go={go} />
    <Ask title="Pull up." line="First one is easy. Bring a blanket and an open mind." go={go} tone="plumeria" cta="Join Frequency" sigil="founder" />
  </>
}

function StepCards({ label, steps, tone = 'hibiscus' }: { label: string; steps: [string, string][]; tone?: string }) {
  return <section className={styles.steps}><Label>{label}</Label><div>{steps.map(([title, line], index) => <article key={title}><b>{`0${index + 1}`}</b><h3>{title}</h3><p>{line}</p><i className={styles[`step${tone[0]?.toUpperCase()}${tone.slice(1)}`]} /></article>)}</div></section>
}

function HealerPage({ go }: { go: (page: PageId) => void }) {
  const offerings = [
    ['1:1 Guidance', 'Just you and me, in person or online. We follow what is alive and find the next honest step.'],
    ['Breathwork circles', 'A group, a lawn, an hour of breathing on purpose. You will be surprised what moves.'],
    ['Ceremony & sound', 'Smoke, song and silence for the thresholds worth marking. Simple, grounded, no theatre.'],
  ]
  return <>
    <PageHero eyebrow="02 · Healer" title={<>Come as <em>you are.</em></>} line="No gurus, no costume, no fixing. Breath, attention, and someone who has been through it sitting next to you." sigil="healer" tone="lagoon" />
    <section className={styles.healerServices}><div className={styles.servicePhoto}><Photo name="meditating.jpg" alt="Daniel sitting in meditation with a group behind him" position="50% 25%" /><Patch tone="bone" rotate={5}>Humble heart</Patch></div><div><Label>Ways to work with me</Label>{offerings.map(([title, line], index) => <article key={title}><b>0{index + 1}</b><h2>{title}</h2><p>{line}</p><span>Ask about this <Icon name="arrow-up-right" /></span></article>)}</div></section>
    <StepCards label="How a session goes" tone="lagoon" steps={[
      ['Arrive', 'We slow down. You say what is true today, not what sounds good.'],
      ['Breathe', 'We work with the body first. The mind catches up.'],
      ['Land', 'You leave with one thing to practise, not a reading list.'],
    ]} />
    <QuoteCard name="Name" role="Client" line="Testimonial: one specific sentence about what changed." />
    <Ask title="Exhale." line="Tell me what&apos;s moving. We&apos;ll figure out the right door together." go={go} tone="lagoon" cta="Book a session" sigil="healer" />
  </>
}

function QuoteCard({ name, role, line }: { name: string; role: string; line: string }) {
  return <section className={styles.quoteCard}><Mark name="healer" /><p><DraftTag>{line}</DraftTag></p><Label>{name} · {role} · attribution and permission unverified</Label></section>
}

function MakerPage({ go }: { go: (page: PageId) => void }) {
  const work = [['Furniture', 'plumeria', '4/5'], ['Brand', 'hibiscus', '1/1'], ['Space', 'lagoon', '4/5'], ['Object', 'leather', '1/1']]
  return <>
    <PageHero eyebrow="03 · Maker" title={<>Made by <em>hand.</em></>} line="Design and craft are the same practice with different tools. I make brands, spaces and objects that have a pulse." sigil="maker" tone="plumeria" />
    <section className={styles.makerServices}><article><Patch tone="hibiscus">Design</Patch><h2>Brand &amp; space</h2><p>Identity, interiors and environments for healers, studios and people doing real work. It should feel like you, not like a template.</p><Action onClick={() => go('contact')}>Start a project</Action></article><article><Patch tone="bone">Craft</Patch><h2>Custom builds</h2><p>Tables, altars, benches. Wood, time and attention. Built slowly, made to be used hard and handed down.</p><Action onClick={() => go('contact')}>Request a custom piece</Action></article></section>
      <section className={styles.workSection}><div className={styles.snapshotHeading}><Patch rotate={-4}>Off the bench</Patch><Label>Selected work</Label></div><div className={styles.workGrid}>{work.map(([kind, tone, ratio], index) => <article key={kind} style={{ marginTop: `${index % 2 ? 40 : 0}px` }}><div className={`${styles.workArt} ${styles[`work${tone[0]?.toUpperCase()}${tone.slice(1)}`]}`} style={{ aspectRatio: ratio }}><Mark name="maker" /><DraftTag>portfolio photo needed</DraftTag></div><Label>Year · materials or scope unverified</Label><h3><DraftTag>Piece name · {kind}</DraftTag></h3></article>)}</div><DraftTag>sample work categories · replace with verified projects and portfolio facts</DraftTag></section>
    <StepCards label="How a build goes" tone="plumeria" steps={[
      ['Listen', 'What is it for, who touches it, what should it feel like in ten years.'],
      ['Draw', 'Sketches and samples until it is obviously right.'],
      ['Build', 'Then I make it, and you get the thing, not a deck about the thing.'],
    ]} />
    <Ask title="Got an idea?" line="Bring the half-formed version. That&apos;s the fun part." go={go} tone="plumeria" cta="Start a project" sigil="maker" />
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
    <PageHero eyebrow="04 · Media" title={<>Say it <em>loud.</em></>} line="Talks, podcasts, press and writing. Everything a host or journalist needs is on this page. Take what you need." sigil="expression" tone="bone" />
    <section className={styles.mediaLayout}><div><Label>Words you can lift</Label><CopyBlock title="Short bio" length="50 words" text="Daniel Tyack is the founder of Frequency… (approved short bio)." /><CopyBlock title="Long bio" length="150 words" text="Approved long bio covering Frequency, the healing work, and the design and craft practice." /><CopyBlock title="Intro for hosts" length="read it aloud" text="Two sentences a host can read to bring Daniel on." /><Label>What I talk about</Label><div className={styles.talkCards}>{[1, 2, 3].map((index) => <article key={index}><b>0{index}</b><h2><DraftTag>Talk title {index}</DraftTag></h2><p><DraftTag>Summary and takeaways unverified</DraftTag></p></article>)}</div></div>
      <aside className={styles.mediaAside}><article className={styles.pressKit}><Label>One file</Label><h2>Press kit</h2><p>Bios, photos, topics and logos. The source package describes a press kit, but no approved file is included.</p><button type="button" disabled><Icon name="download" />Press kit file needed</button><DraftTag>download unavailable until file is supplied</DraftTag></article><Label>Photos · credit details unverified</Label><div className={styles.mediaPhotos}>{photos.map(([label, photo]) => <figure key={photo}><Photo name={photo} alt={label} /><button type="button" disabled aria-label={`Download ${label}`}>↓</button></figure>)}</div><article className={styles.mediaContact}><Label>Media contact</Label><DraftTag>Verified public contact route needed</DraftTag><Action onClick={() => go('contact')}>Send a request</Action></article></aside></section>
    <section className={styles.coverage}><div className={styles.snapshotHeading}><Patch tone="lagoon" rotate={3}>On the record</Patch><Label>Coverage</Label></div>{['Podcast', 'Article', 'Talk'].map((kind, index) => <article key={kind} style={{ marginLeft: index === 1 ? 'clamp(0px,3vw,40px)' : 0 }}><Label>{kind} · Date</Label><h3><DraftTag>Outlet · headline or episode title</DraftTag></h3><span>Verified link needed <Icon name="arrow-up-right" /></span></article>)}</section>
    <Ask title="Hand me the mic." line="Stages, podcasts, panels, pages. I show up prepared and I don&apos;t do slides I can&apos;t defend." go={go} tone="hibiscus" cta="Invite me" sigil="expression" />
  </>
}

function AboutPage({ go }: { go: (page: PageId) => void }) {
  const chapters = ['Where I come from', 'What broke open', 'The work', 'Now']
  return <>
    <PageHero eyebrow="About" title={<>The long{' '}<br /><em>way round.</em></>} line="I&apos;ve lived a few lives. None of it was wasted." />
    <section className={styles.aboutLayout}><Photo name="market.jpg" alt="Daniel in an aloha shirt at an outdoor market" className={styles.aboutPhoto} position="48% 30%" /><div>{chapters.map((chapter, index) => <article key={chapter}><Label>Chapter 0{index + 1}</Label><h2>{chapter}</h2><p><DraftTag>Daniel&apos;s approved words for this chapter · content needed</DraftTag></p></article>)}</div></section>
    <section className={styles.aboutRoutes}><PrintRule>Where it all went</PrintRule><div>{PARTS.map((part) => <button key={part.id} onClick={() => go(part.id)} type="button"><Mark name={part.sigil} /><strong>{part.title}</strong><Label>{part.verb}</Label></button>)}</div></section>
  </>
}

function ContactPage() {
  const [kind, setKind] = useState('A session')
  const [open, setOpen] = useState(false)
  const extra = kind === 'A project' ? 'What are we making?' : kind === 'Speaking or press' ? 'Event or outlet, and date' : null
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); setOpen(true) }
  return <>
    <PageHero eyebrow="Contact" title={<>Say <em>hello.</em></>} line="I read every message myself. Tell me what&apos;s moving and I&apos;ll write back like a person." sigil="expression" tone="lagoon" />
    <section className={styles.contactLayout}><form className={styles.contactForm} data-demo-contact onSubmit={submit}>
      <fieldset><legend>This is about</legend>{['Frequency', 'A session', 'A project', 'Speaking or press'].map((topic) => <label key={topic}><Input variant="seamless" type="radio" name="kind" value={topic} checked={kind === topic} onChange={() => setKind(topic)} />{topic}</label>)}</fieldset>
      <label>Your name<Input disabled placeholder="Name" name="name" autoComplete="name" /></label><label>Email<Input disabled placeholder="Email" name="email" type="email" autoComplete="email" /></label>
      {extra && <label>{extra}<Input disabled name="context" /></label>}<div className={styles.contactMockField}><span className={styles.contactFormLabel}>What&apos;s moving?</span><div className={styles.contactMessage} role="textbox" aria-label="What&apos;s moving?" aria-disabled="true" aria-multiline="true">No need to polish it.</div></div>
      <Checkbox label="Send me the Frequency letter" className={styles.contactConsentInput} wrapperClassName={styles.optIn} disabled name="newsletter" /><button className={styles.action} type="submit">Preview message <Icon name="arrow-up-right" /></button><p className={styles.formNote}>Private preview only. This form never sends or stores a message. Contact connection needed.</p>
    </form><aside className={styles.contactPhoto}><Photo name="chickens.jpg" alt="Daniel sitting with two chickens" position="50% 35%" /><Label>Southern California · In person and online · Chickens not included</Label></aside></section>
    {open && <div className={styles.dialogBackdrop} role="presentation" onClick={() => setOpen(false)}><section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="contact-dialog-title" onClick={(event) => event.stopPropagation()}><h2 id="contact-dialog-title">Preview only</h2><p>Your draft is not sent. A verified contact route must be connected before this form can deliver messages.</p><button type="button" onClick={() => setOpen(false)}>Back to the form</button></section></div>}
  </>
}

function Footer({ go }: { go: (page: PageId) => void }) {
  return <footer className={styles.footer}><div className={styles.footerGrid}>
    <nav className={styles.footerLinks} aria-label="Explore"><Label>Explore</Label>{NAV_ITEMS.map((page) => <button key={page.id} type="button" onClick={() => go(page.id)}>{page.label}</button>)}<button type="button" onClick={() => go('about')}>About</button></nav>
    <nav className={styles.footerLinks} aria-label="Get in touch"><Label>Get in touch</Label><button type="button" onClick={() => go('press')}>Press kit</button><button type="button" onClick={() => go('contact')}>Book me</button><button type="button" onClick={() => go('contact')}>Say hello</button></nav>
    <div className={styles.footerPaths}><Label>Four ways in</Label>{NAV_ITEMS.map((page) => <button key={page.id} type="button" onClick={() => go(page.id)}><Mark name={page.sigil!} /><span>{page.label}</span></button>)}</div>
    <div className={styles.footerSignup}><Label>The Frequency letter</Label><p>Where I&apos;ll be, what I&apos;m building, what I&apos;m learning the hard way. Only sent when there is something worth saying.</p><Signup /></div>
    <aside className={styles.footerAd}><Label>This site is built on</Label><strong>Frequency <em>Sites</em></strong><h3>Tired of a site that looks like everyone else&apos;s?</h3><p>Frequency Sites is the website tool inside Frequency. Your work, your look, plugged into your community.</p><button type="button" disabled>Frequency Sites destination needed <Icon name="arrow-up-right" /></button></aside>
  </div><div className={styles.footerLegal}><span>Made by hand in Southern California</span><span>© 2026 Daniel Tyack</span></div><Image className={styles.footerWordmark} src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={900} height={200} unoptimized /><small>Private draft preview · nothing here is published</small></footer>
}

export function DanielTyackSitePreview({ pageSlug = 'home' }: { pageSlug?: string }) {
  const initial = pageSlug === 'media' ? 'press' : pageSlug
  const [page, setPage] = useState<PageId>(PAGES.some((item) => item.id === initial) ? initial as PageId : 'home')
  const [menuOpen, setMenuOpen] = useState(false)
  const go = (next: PageId) => { setPage(next); setMenuOpen(false); window.scrollTo({ top: 0, behavior: 'instant' }) }
  const current = PAGES.find((item) => item.id === page) ?? PAGES[0]
  const content = page === 'home' ? <Home go={go} /> : page === 'frequency' ? <FrequencyPage go={go} /> : page === 'healer' ? <HealerPage go={go} /> : page === 'maker' ? <MakerPage go={go} /> : page === 'press' ? <MediaPage go={go} /> : page === 'about' ? <AboutPage go={go} /> : <ContactPage />
  return <div className={styles.site} data-website-theme="DanielTyack" data-house-theme="daniel-tyack">
    <div className={styles.previewNotice} role="note">Private Daniel Tyack draft preview · pages and words in this panel are not published</div>
    <header className={styles.header}><button className={styles.brand} type="button" onClick={() => go('home')} aria-label="Daniel Tyack home"><Image src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={188} height={44} unoptimized /></button>
      <button className={styles.menuToggle} type="button" aria-expanded={menuOpen} aria-controls="dt-site-nav" onClick={() => setMenuOpen((open) => !open)}><span>{menuOpen ? 'Close' : 'Menu'}</span><Icon name={menuOpen ? 'close' : 'menu'} /></button>
      <nav id="dt-site-nav" className={`${styles.nav} ${menuOpen ? styles.navOpen : ''}`} aria-label="Daniel Tyack site">{NAV_ITEMS.map((item) => <button key={item.id} type="button" className={page === item.id ? styles.navCurrent : ''} aria-current={page === item.id ? 'page' : undefined} onClick={() => go(item.id)}>{item.label}</button>)}<button type="button" className={styles.navCta} onClick={() => go('contact')}>Say hello<Icon name="arrow-up-right" /></button></nav>
    </header><div className={styles.currentPage} aria-live="polite"><Mark name={current.sigil ?? 'founder'} />{current.label}</div><main key={page} className={styles.main}>{content}</main><Footer go={go} />
  </div>
}
