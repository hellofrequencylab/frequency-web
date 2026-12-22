import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { accentSegments } from '@/lib/sites/house-theme'
import type { TempleDay } from '@/lib/sites/temple-week'
import { ContactFormBlock, type ContactFormBlockProps } from '@/components/spaces/contact-form-block'

// THE HOUSE WEBSITE THEME'S SECTIONS (components/sites, owner ask 2026-10-07). PRESENTATIONAL: every word,
// image and link arrives in the model, resolved from the Space's own blocks and data by house-home.tsx. This
// file holds no copy of its own, so nothing here can overwrite what an owner wrote. A section whose data is
// empty is never built (house-home.tsx drops it), so these components only ever draw real content.

export interface HouseLink {
  href: string
  label: string
  external?: boolean
}

export interface HouseHeroModel {
  photo: string
  focus: string
  /** The small line above the headline (the website hero's own eyebrow, LIVE-865). */
  eyebrow: string | null
  title: string
  lede: string | null
  cta: HouseLink | null
  secondary: HouseLink | null
  pill: HouseLink | null
  /** The numbers under the buttons (Temple: the house's facts moved up into the hero). */
  facts?: { value: string; label: string }[]
  start: {
    eyebrow: string | null
    name: string
    role: string | null
    logo: string | null
    body: string | null
    cta: HouseLink | null
  } | null
}

export interface HouseFacts {
  eyebrow: string | null
  title: string | null
  items: { value: string; label: string }[]
}

export type HouseBlockModel =
  | { kind: 'who'; key: string; eyebrow: string | null; title: string | null; lead: string | null; signs: string[]; closing: string | null }
  | {
      kind: 'steps'
      key: string
      anchor: string | null
      eyebrow: string | null
      title: string | null
      subtitle: string | null
      steps: { n: string; title: string; body: string }[]
      /** The Temple's standing week: seven days drawn from the Space's recurring series (lib/sites/temple-week.ts). */
      week?: TempleDay[]
    }
  | {
      kind: 'story'
      key: string
      anchor: string | null
      eyebrow: string | null
      title: string | null
      image: string | null
      alt: string
      body: string[]
      pull: string | null
      facts: HouseFacts | null
      /** Set the facts as a full-width row under the photo and text, not inside the text column. */
      factsBelow?: boolean
    }
  | ({ kind: 'facts'; key: string } & HouseFacts)
  | {
      kind: 'sessions'
      key: string
      anchor: string | null
      eyebrow: string | null
      title: string | null
      cards: { length: string | null; price: string | null; title: string; body: string | null; cta: HouseLink | null; /** An event card (Temple): the clay date stamp and the day-and-hours line. */ stamp?: { day: string; month: string } | null; when?: string | null }[]
    }
  | {
      kind: 'community'
      key: string
      anchor: string | null
      eyebrow: string | null
      title: string | null
      body: string | null
      button: HouseLink | null
      quote: string | null
      tiers: { name: string; description: string | null; price: string; href: string }[]
      note: string | null
    }
  | { kind: 'faq'; key: string; anchor: string | null; eyebrow: string | null; title: string | null; items: { q: string; a: string[] }[] }
  | {
      kind: 'closing'
      key: string
      anchor: string | null
      eyebrow: string | null
      title: string | null
      body: string | null
      button: HouseLink | null
      photo: string | null
      contact: {
        title: string | null
        address: string | null
        mapsHref: string | null
        hours: string[]
        phone: string | null
        email: string | null
        links: HouseLink[]
      } | null
    }
  | {
      kind: 'inquiry'
      key: string
      anchor: string | null
      eyebrow: string | null
      title: string | null
      body: string[]
      /** The Contact form block's own settings, passed through to the CRM-wired form. */
      form: Omit<ContactFormBlockProps, 'eyebrow' | 'title' | 'body' | 'variant'>
      /** The page's hero (the Contact page): the heading is the page's h1 and the form leads the page. */
      hero?: boolean
      /** The hero's backdrop photo, washed like the home hero. Null keeps the plain ink backdrop. */
      photo?: string | null
    }
  | { kind: 'other'; key: string; node: ReactNode }

/** A headline with the owner's `*accent*` marks set in the accent italic. */
function Accent({ text }: { text: string }) {
  return (
    <>
      {accentSegments(text).map((s, i) =>
        s.accent ? (
          <em key={i} className="hs-accent">
            {s.text}
          </em>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  )
}

function linkProps(l: HouseLink) {
  return l.external ? { href: l.href, target: '_blank', rel: 'noopener noreferrer' } : { href: l.href }
}

function Heading({ eyebrow, title, center }: { eyebrow: ReactNode; title: string | null; center?: boolean }) {
  if (!eyebrow && !title) return null
  const inner = (
    <>
      {eyebrow && <span className="hs-eyebrow" data-el="eyebrow">{eyebrow}</span>}
      {title && (
        <h2 className="hs-h2" data-el="title">
          <Accent text={title} />
        </h2>
      )}
    </>
  )
  return center ? <div className="hs-center" data-el-group>{inner}</div> : inner
}

export function HouseHero({ hero }: { hero: HouseHeroModel }) {
  return (
    <section className="hs-hero">
      {/* eslint-disable-next-line @next/next/no-img-element -- operator cover on an arbitrary host */}
      <img src={hero.photo} alt="" fetchPriority="high" className="hs-hero-photo" style={{ objectPosition: hero.focus }} />
      <div className="hs-hero-wash" aria-hidden />
      <div className="hs-hero-side" aria-hidden />
      <div className="hs-hero-grid" data-el-root>
        <div className="hs-hero-copy" data-el-group>
          {hero.pill && (
            <a {...linkProps(hero.pill)} className="hs-hero-pill" data-el="pill">
              <span className="hs-dot" aria-hidden />
              {hero.pill.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
          {hero.eyebrow && <span className="hs-eyebrow hs-hero-eyebrow" data-el="eyebrow">{hero.eyebrow}</span>}
          <h1 className="hs-h1" data-el="title">
            <Accent text={hero.title} />
          </h1>
          {hero.lede && <p className="hs-hero-lede" data-el="lede">{hero.lede}</p>}
          {(hero.cta || hero.secondary) && (
            <div className="hs-hero-actions" data-el-group>
              {hero.cta && (
                <a {...linkProps(hero.cta)} className="hs-btn hs-btn-primary" data-el="cta">
                  {hero.cta.label}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </a>
              )}
              {hero.secondary && (
                <a {...linkProps(hero.secondary)} className="hs-btn hs-btn-glass" data-el="secondary">
                  {hero.secondary.label}
                </a>
              )}
            </div>
          )}
          {hero.facts && hero.facts.length > 0 && (
            <dl className="hs-hero-facts" data-el="facts">
              {hero.facts.map((f, i) => (
                <div key={i}>
                  <dt>{f.value}</dt>
                  <dd>{f.label}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {hero.start && (
          <div className="hs-start" data-el="start">
            {hero.start.eyebrow && <span className="hs-eyebrow">{hero.start.eyebrow}</span>}
            <div className="hs-start-who">
              {/* eslint-disable-next-line @next/next/no-img-element -- operator logo on an arbitrary host */}
              {hero.start.logo && <img src={hero.start.logo} alt="" />}
              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.3 }}>
                <span className="hs-serif" style={{ fontSize: '1.45rem' }}>
                  {hero.start.name}
                </span>
                {hero.start.role && (
                  <span className="hs-muted" style={{ fontSize: 14 }}>
                    {hero.start.role}
                  </span>
                )}
              </div>
            </div>
            {hero.start.body && (
              <p className="hs-muted" style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}>
                {hero.start.body}
              </p>
            )}
            {hero.start.cta && (
              <a {...linkProps(hero.start.cta)} className="hs-start-row">
                <span>{hero.start.cta.label}</span>
                <ArrowRight className="h-4 w-4" aria-hidden />
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function FactsGrid({ items, el }: { items: HouseFacts['items']; el?: string }) {
  return (
    <div className="hs-facts" data-el={el}>
      {items.map((f, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="hs-fact-v">{f.value}</span>
          <span className="hs-fact-l">{f.label}</span>
        </div>
      ))}
    </div>
  )
}

export function HouseBlock({ block, first }: { block: HouseBlockModel; first: boolean }) {
  const top = first ? ' hs-section-first' : ''
  switch (block.kind) {
    case 'who':
      return (
        <section className={`hs-section${top}`}>
          <div className="hs-split" style={{ alignItems: 'start' }} data-el-root>
            <div className="hs-stack" data-el-group>
              <Heading eyebrow={block.eyebrow} title={block.title} />
              {block.lead && <p className="hs-lead" data-el="lead">{block.lead}</p>}
            </div>
            {(block.signs.length > 0 || block.closing) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-el-group>
                {block.signs.map((s, i) => (
                  <div key={i} className="hs-sign" data-el={`signs.${i}`}>
                    {s}
                  </div>
                ))}
                {block.closing && <p className="hs-pull" data-el="closing">{block.closing}</p>}
              </div>
            )}
          </div>
        </section>
      )
    case 'steps':
      return (
        <section id={block.anchor ?? undefined} className={`hs-wide${top}`}>
          <div className="hs-panel" data-el-root>
            <Heading center eyebrow={block.eyebrow} title={block.title} />
            {block.subtitle && (
              <p className="hs-lead" style={{ textAlign: 'center', margin: '-24px auto 48px', maxWidth: '36em' }} data-el="subtitle">
                {block.subtitle}
              </p>
            )}
            {block.week ? (
              <div className="hs-steps hs-week" data-el="week">
                {block.week.map((d) => (
                  <div key={d.name} className={`hs-step hs-day hs-day-${d.tone}`}>
                    <span className="hs-day-name">{d.name}</span>
                    {d.slots.map((s, i) => (
                      <div key={s.title}>
                        {i > 0 && <span className="hs-day-join">{d.joiner}</span>}
                        <span className="hs-day-ev">{s.title}</span>
                        {s.time && <span className="hs-day-time">{s.time}</span>}
                      </div>
                    ))}
                    {d.note && <span className="hs-day-note">{d.note}</span>}
                  </div>
                ))}
              </div>
            ) : (
            <div className="hs-steps" data-el="steps">
              {block.steps.map((s, i) => (
                <div key={i} className="hs-step">
                  <span className="hs-step-n">{s.n}</span>
                  {s.title && <h3>{s.title}</h3>}
                  {s.body && <p>{s.body}</p>}
                </div>
              ))}
            </div>
            )}
          </div>
        </section>
      )
    case 'story': {
      // With the facts set below (the Contact page), the pull line sits under the photo and the facts get
      // their own panel; otherwise the pull and facts close the text column.
      const below = block.factsBelow === true
      const pull = block.pull && <p className={below ? 'hs-pull' : 'hs-quote'} data-el="pull">{block.pull}</p>
      return (
        <section id={block.anchor ?? undefined} className={`hs-section${top}`} data-el-root>
          <div className="hs-split" style={{ alignItems: below ? 'start' : 'center' }} data-el-group>
            {block.image && (
              <div className={below ? 'hs-photo-col' : undefined} data-el-group>
                <div className={below ? 'hs-photo hs-photo-tall' : 'hs-photo'} data-el="image">
                  {/* eslint-disable-next-line @next/next/no-img-element -- operator photo on an arbitrary host */}
                  <img src={block.image} alt={block.alt} loading="lazy" />
                </div>
                {below && pull}
              </div>
            )}
            <div className="hs-stack" style={{ gap: 22 }} data-el-group>
              <Heading eyebrow={block.eyebrow} title={block.title} />
              {block.body.map((p, i) => (
                <p key={i} className="hs-lead" style={{ fontSize: '1.1rem', lineHeight: 1.75 }} data-el={`body.${i}`}>
                  {p}
                </p>
              ))}
              {(!below || !block.image) && pull}
              {block.facts && !below && (
                <div data-el="facts">
                  {(block.facts.eyebrow || block.facts.title) && (
                    <p className="hs-fact-l" style={{ margin: '16px 0 0' }}>
                      {[block.facts.eyebrow, block.facts.title].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <FactsGrid items={block.facts.items} />
                </div>
              )}
            </div>
          </div>
          {block.facts && below && (
            <div className="hs-panel hs-stats" data-el="facts">
              {(block.facts.eyebrow || block.facts.title) && (
                <Heading center eyebrow={block.facts.eyebrow} title={block.facts.title} />
              )}
              <div className="hs-stats-grid">
                {block.facts.items.map((f, i) => (
                  <div key={i} className="hs-stat">
                    <span className="hs-stat-v">{f.value}</span>
                    <span className="hs-stat-l">{f.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )
    }
    case 'facts':
      return (
        <section className={`hs-section${top}`} data-el-root>
          <Heading center eyebrow={block.eyebrow} title={block.title} />
          <FactsGrid items={block.items} el="items" />
        </section>
      )
    case 'sessions':
      return (
        <section id={block.anchor ?? undefined} className={`hs-section${top}`} data-el-root>
          <Heading center eyebrow={block.eyebrow} title={block.title} />
          <div className="hs-cards" data-el="cards">
            {block.cards.map((c, i) => (
              <div key={i} className="hs-card">
                {c.stamp && (
                  <span className="hs-stamp" aria-hidden>
                    <b>{c.stamp.day}</b>
                    <span>{c.stamp.month}</span>
                  </span>
                )}
                {c.when && <span className="hs-when">{c.when}</span>}
                {(c.length || c.price) && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-text-subtle)' }}>{c.length}</span>
                    <span className="hs-serif" style={{ fontSize: '1.7rem' }}>
                      {c.price}
                    </span>
                  </div>
                )}
                <h3>{c.title}</h3>
                {c.body && <p>{c.body}</p>}
                {c.cta && (
                  <a {...linkProps(c.cta)} className={`hs-btn ${i === 0 ? 'hs-btn-primary' : 'hs-btn-soft'}`} style={i === 0 ? { padding: '14px 24px', fontSize: 'inherit' } : undefined}>
                    {c.cta.label}
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )
    case 'community':
      return (
        <section id={block.anchor ?? undefined} className={`hs-section${top}`} data-hs="community">
          <div className="hs-split" style={{ alignItems: 'center', gap: 'clamp(40px,6vw,88px)' }} data-el-root>
            <div className="hs-stack" data-el-group>
              <Heading
                eyebrow={
                  block.eyebrow ? (
                    <span className="hs-eyebrow" style={{ color: 'var(--color-signal-strong)' }}>
                      <span className="hs-dot" aria-hidden />
                      {block.eyebrow}
                    </span>
                  ) : null
                }
                title={block.title}
              />
              {block.body && <p className="hs-lead" style={{ fontSize: '1.1rem' }} data-el="body">{block.body}</p>}
              {block.button && (
                <a {...linkProps(block.button)} className="hs-btn hs-btn-light" style={{ alignSelf: 'flex-start' }} data-el="button">
                  {block.button.label}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </a>
              )}
            </div>
            {(block.quote || block.tiers.length > 0) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-el-group>
                {block.quote && (
                  <p className="hs-serif" style={{ margin: '0 0 6px', fontStyle: 'italic', fontSize: '1.35rem', lineHeight: 1.45 }} data-el="quote">
                    {block.quote}
                  </p>
                )}
                {block.tiers.map((t, i) => (
                  <a key={i} href={t.href} className="hs-tier" data-el={`tiers.${i}`}>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span className="hs-serif" style={{ fontSize: '1.4rem' }}>
                          {t.name}
                        </span>
                        <span className="hs-chip">{t.price}</span>
                      </span>
                      {t.description && <span className="hs-muted" style={{ fontSize: 15 }}>{t.description}</span>}
                    </span>
                    <ArrowRight className="h-5 w-5 shrink-0" style={{ color: 'var(--color-primary-strong)' }} aria-hidden />
                  </a>
                ))}
                {block.note && (
                  <span style={{ fontSize: 14, color: 'var(--color-text-subtle)', paddingLeft: 4 }} data-el="note">{block.note}</span>
                )}
              </div>
            )}
          </div>
        </section>
      )
    case 'faq':
      return (
        <section id={block.anchor ?? undefined} className={`hs-section${top}`} style={{ maxWidth: 820 }} data-el-root>
          <Heading center eyebrow={block.eyebrow} title={block.title} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-el="items">
            {block.items.map((item, i) => (
              // `name` makes the group exclusive: opening one closes the others, with no script.
              <details key={i} name={`${block.key}-faq`} open={i === 0} className="hs-faq">
                <summary>{item.q}</summary>
                <div className="hs-faq-a">
                  {item.a.map((p, j) => (
                    <p key={j}>{p}</p>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
      )
    case 'closing':
      return (
        <section id={block.anchor ?? undefined} className={`hs-wide${top}`} style={{ paddingBottom: 'clamp(48px,6vw,72px)' }}>
          <div className="hs-band">
            {block.photo && (
              // eslint-disable-next-line @next/next/no-img-element -- operator photo on an arbitrary host
              <img src={block.photo} alt="" loading="lazy" className="hs-band-photo" />
            )}
            <div className="hs-band-wash" aria-hidden />
            <div className="hs-band-grid" data-el-root>
              {(block.title || block.body || block.button || block.eyebrow) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }} data-el-group>
                  {block.eyebrow && <span className="hs-eyebrow" style={{ color: 'var(--color-primary)' }} data-el="eyebrow">{block.eyebrow}</span>}
                  {block.title && (
                    <h2 className="hs-serif" data-el="title">
                      <Accent text={block.title} />
                    </h2>
                  )}
                  {block.body && <p className="hs-band-body" data-el="body">{block.body}</p>}
                  {block.button && (
                    <a {...linkProps(block.button)} className="hs-btn hs-btn-primary" style={{ alignSelf: 'flex-start' }} data-el="button">
                      {block.button.label}
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </a>
                  )}
                </div>
              )}
              {block.contact && (
                <div className="hs-contact" data-el="contact">
                  {block.contact.title && (
                    <span className="hs-serif" style={{ fontSize: '1.4rem', marginBottom: 10 }}>
                      {block.contact.title}
                    </span>
                  )}
                  {block.contact.address &&
                    (block.contact.mapsHref ? (
                      <a href={block.contact.mapsHref} target="_blank" rel="noopener noreferrer">
                        {block.contact.address}
                      </a>
                    ) : (
                      <span>{block.contact.address}</span>
                    ))}
                  {block.contact.hours.map((h, i) => (
                    <span key={i} className="hs-contact-muted">
                      {h}
                    </span>
                  ))}
                  {block.contact.phone && <a href={`tel:${block.contact.phone.replace(/[^\d+]/g, '')}`}>{block.contact.phone}</a>}
                  {block.contact.email && <a href={`mailto:${block.contact.email}`}>{block.contact.email}</a>}
                  {block.contact.links.length > 0 && (
                    <div className="hs-socials">
                      {block.contact.links.map((l) => (
                        <a key={l.href} {...linkProps(l)}>
                          {l.label}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )
    case 'inquiry':
      if (block.hero)
        // The same washed-photo stage as the home hero (hs-hero), with the form as the floating card.
        return (
          <section id={block.anchor ?? undefined} className="hs-hero hs-hero-form">
            {block.photo && (
              // eslint-disable-next-line @next/next/no-img-element -- operator photo on an arbitrary host
              <img src={block.photo} alt="" fetchPriority="high" className="hs-hero-photo" />
            )}
            <div className="hs-hero-wash" aria-hidden />
            <div className="hs-hero-side" aria-hidden />
            <div className="hs-hero-grid" data-el-root>
              <div className="hs-hero-copy" data-el-group>
                {block.eyebrow && <span className="hs-hero-pill" data-el="eyebrow">{block.eyebrow}</span>}
                {block.title && (
                  <h1 className="hs-h1" data-el="title">
                    <Accent text={block.title} />
                  </h1>
                )}
                {block.body.map((p, i) => (
                  <p key={i} className="hs-hero-lede" data-el={`body.${i}`}>
                    {p}
                  </p>
                ))}
              </div>
              <div className="hs-hero-card" data-el="form">
                <ContactFormBlock {...block.form} variant="house" />
              </div>
            </div>
          </section>
        )
      return (
        <section id={block.anchor ?? undefined} className={`hs-section${top}`}>
          <div className="hs-split" style={{ alignItems: 'start' }} data-el-root>
            <div className="hs-stack" data-el-group>
              <Heading eyebrow={block.eyebrow} title={block.title} />
              {block.body.map((p, i) => (
                <p key={i} className="hs-lead" data-el={`body.${i}`}>
                  {p}
                </p>
              ))}
            </div>
            <ContactFormBlock {...block.form} variant="house" />
          </div>
        </section>
      )
    case 'other':
      return <div className="hs-plain">{block.node}</div>
  }
}
