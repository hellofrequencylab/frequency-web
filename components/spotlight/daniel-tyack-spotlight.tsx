'use client'

import Image from 'next/image'
import { useState, useTransition, type FormEvent } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Textarea } from '@/components/ui/field'
import { submitContactForm } from '@/app/(main)/spaces/[slug]/contact-form-actions'
import kit from '@/components/sites/editor/daniel-tyack-site-preview.module.css'
import { Icon, Label, Mark, Patch, Photo, base } from '@/components/sites/editor/daniel-tyack-site-preview'
import styles from './daniel-tyack-spotlight.module.css'

// THE DANIEL TYACK SPOTLIGHT (LIVE-4517). The private `daniel-tyack` theme had a website kit but no Spotlight look, so the
// Space's link page fell back to the plain frame (a muddy main button, an unreadable Send, no checkbox). This draws the
// Spotlight in the same kit as danieltyack.com: the owner's links in their saved order (the "main" one as the big button),
// the Space's About, and a contact form that posts through the public contact door, like the site's Contact page.

export type DanielTyackSpotlightLink = { label: string; url: string; main: boolean }

type Props = {
  slug: string
  name: string
  tagline: string | null
  about: string | null
  links: DanielTyackSpotlightLink[]
  /** Where "Made on Frequency" points: the app origin on a website host, '/' on frequencylocal.com. */
  homeHref: string
}

function ContactCard({ slug }: { slug: string }) {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    start(async () => {
      const res = await submitContactForm({ slug, name: String(form.get('name') ?? ''), email: String(form.get('email') ?? ''), phone: '', message: String(form.get('message') ?? '').trim(), optIn: form.get('newsletter') === 'on', company: String(form.get('company') ?? '') })
      setResult(res.ok ? { ok: true, text: 'Thanks. Your message is on its way, and I will write back.' } : { ok: false, text: res.error })
    })
  }
  return <section className={styles.contact} aria-labelledby="dt-spot-contact">
    <Patch tone="lagoon" rotate={-3}>Get in touch</Patch>
    <h2 id="dt-spot-contact" className={styles.contactTitle}>Say <em>hello.</em></h2>
    {result?.ok ? <p className={kit.formNote} role="status">{result.text}</p> : <form className={kit.contactForm} onSubmit={submit}>
      <label>Your name<Input name="name" placeholder="Name" autoComplete="name" required /></label>
      <label>Email<Input name="email" type="email" placeholder="Email" autoComplete="email" required /></label>
      <label>What&apos;s on your mind?<Textarea className={kit.contactMessage} name="message" rows={5} placeholder="No need to polish it." required /></label>
      <Input className={kit.honeypot} type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <Checkbox label="Send me the occasional letter" className={kit.contactConsentInput} wrapperClassName={kit.optIn} name="newsletter" />
      <button className={kit.action} type="submit" disabled={pending}>{pending ? 'Sending' : 'Send message'} <Icon name="arrow-up-right" /></button>
      {result && !result.ok && <p className={kit.formNote} role="alert">{result.text}</p>}
    </form>}
  </section>
}

export function DanielTyackSpotlight({ slug, name, tagline, about, links, homeHref }: Props) {
  const main = links.find((link) => link.main) ?? null
  const rest = links.filter((link) => link !== main)
  return <div className={`${kit.site} ${styles.root}`} data-website-theme="DanielTyack" data-house-theme="daniel-tyack">
    <div className={styles.stripe} aria-hidden="true" />
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.portrait}>
          <Photo name="headshot.jpg" alt={name} position="50% 30%" />
          <span className={styles.portraitPatch}><Patch tone="bone" rotate={-6}>Hi, I&apos;m Daniel</Patch></span>
        </div>
        <Label className={styles.eyebrow}>{tagline ?? 'Founder · Healer · Maker'}</Label>
        <h1 className={styles.name}>{name}</h1>
        <p className={styles.lede}>Founder. <em>Healer.</em> Maker.</p>
      </header>

      {links.length > 0 && <nav className={styles.links} aria-label={`${name}'s links`}>
        {main && <a className={`${kit.action} ${styles.mainLink}`} href={main.url}>{main.label}<Icon name="arrow-up-right" /></a>}
        {rest.map((link, index) => <a key={`${link.url}-${index}`} className={styles.link} href={link.url}>
          <span className={styles.linkNumber}>0{index + 1}</span>
          <span className={styles.linkLabel}>{link.label}</span>
          <Icon name="arrow-up-right" />
        </a>)}
      </nav>}

      {about && <section className={styles.about} aria-labelledby="dt-spot-about">
        <Mark name="founder" className={styles.aboutSigil} />
        <Label>About</Label>
        <h2 id="dt-spot-about" className={styles.aboutTitle}>Where to start.</h2>
        <p>{about}</p>
      </section>}

      <ContactCard slug={slug} />

      <footer className={styles.footer}>
        <Image className={styles.wordmark} src={`${base}/logos/logo-bone.png`} alt="Daniel Tyack" width={900} height={200} unoptimized />
        <a className={styles.made} href={homeHref}>Made on Frequency</a>
      </footer>
    </main>
  </div>
}
