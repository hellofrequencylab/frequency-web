// /themes/[theme] on the Frequency design (LIVE-1514): the sales page for one Mega Theme. One template for
// every theme, read from the library catalog, the theme list and the kit index, so a new theme is a new
// catalog entry and not a new page. Sections: full-kit picture, the four places a theme shows up (with what
// is ready today), every tool and look control ("turn on only what you need"), a starter kit per kind of business, and
// questions. Built from the template kit only; no page CSS of its own. Copy follows
// docs/marketing/voice-and-language-guide.md. THEME FENCE (ADR-1906): the page says plainly that the Space
// page keeps the Frequency frame and wears fonts and accent only.
import { FreeSpotlightButton } from '@/components/marketing/free-spotlight-button'
import Link from 'next/link'
import { createSpaceHref } from '@/lib/create-space/href'
import { KeepGoing } from '@/components/frequency/site/shell/keep-going'
import '@/app/themes/active/site-pages-b'
import { KIT_INDEX, PROFILE_KIT_INDEX, TRAVEL_KIT_INDEX, CELESTIAL_KIT_INDEX, CRAFTSMAN_KIT_INDEX, COWORK_KIT_INDEX, ALLOY_KIT_INDEX, BOUTIQUE_KIT_INDEX } from '@/lib/sites/kits/registry'
import { MEGA_THEMES } from '@/lib/theme/mega-theme'
import { SITE_THEMES, SITE_THEME_DEFS } from '@/lib/theme/site-style'
import { THEME_LOOK_CONTROLS, THEME_TOOLS, themeLibraryEntry } from '@/lib/themes/library'
import { ThemePicture } from './theme-picture'

function vars(v: Record<string, string | number>): React.CSSProperties {
  return v as React.CSSProperties
}

/** The themes that get this template. Nocturne keeps its own richer page at /themes/nocturne. */
// Midnight (Nocturne), New World, Services, CyberWitch and Mindless keep their own static pages (/themes/nocturne, /themes/new-world, /themes/services, /themes/cyberwitch, /themes/mindless), which the generic kit page never draws. Honey (free-human) gets its own page with its new pictures (LIVE-2358).
// The theme pages keep the library's definition order; only the pickers lead with New World and Designer.
export const THEME_KIT_PAGE_IDS = SITE_THEME_DEFS.filter((d) => SITE_THEMES.some((t) => t.id === d.id)).map((t) => t.id).filter((id) => id !== 'midnight' && id !== 'new-world' && id !== 'services' && id !== 'cyberwitch' && id !== 'mindless' && id !== 'free-human')

export const THEME_KIT_FAQ: { q: string; a: (name: string) => string }[] = [
  {
    q: 'Do I have to use every tool?',
    a: () => 'No. Start with the tools you need. Turn on more in Page Tools when you are ready.',
  },
  {
    q: 'What happens if I change my mind about the look?',
    a: (name) => `Press Change theme in your editor. Your words, offers and photos stay saved. ${name} is only the dress they wear.`,
  },
  {
    q: 'Will my Space page look like my website?',
    a: () => 'Your Space page keeps the Frequency frame so people on the network always know where they are. It wears your fonts, your accent and your offers.',
  },
  {
    q: 'What does it cost?',
    a: () => 'Opening a Space is free. Check /pricing for current plans and selling fees.',
  },
]

export function FrequencyThemeKit({ theme }: { theme: string }) {
  const site = SITE_THEMES.find((t) => t.id === theme)
  const entry = themeLibraryEntry(theme)
  if (!site || !entry) return null
  const editor = MEGA_THEMES.find((m) => m.id === theme)?.editor
  const kits = [...KIT_INDEX, ...PROFILE_KIT_INDEX, ...CELESTIAL_KIT_INDEX, ...CRAFTSMAN_KIT_INDEX, ...COWORK_KIT_INDEX, ...BOUTIQUE_KIT_INDEX, ...ALLOY_KIT_INDEX, ...TRAVEL_KIT_INDEX].filter((k) => k.theme === editor)
  const name = site.label
  // Start a Space already wearing this theme: the builder reads ?kit= (a kit it does not offer opens cold).
  const startHref = createSpaceHref(theme)
  return (
    <>
      <section className="phero big" data-energy="charge" data-screen-label="01 Hero">
        <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.3 })} />
        <div className="shade" />
        <div className="fq-grain" />
        <div className="wrap">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link href="/themes">Themes</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{name}</span>
          </nav>
          <h1 className="h-xl">
            {name}. <em className="fq-iri-text">{entry.tagline}</em>
          </h1>
          <p>
            Made for {entry.madeFor}. {site.description} See which matching surfaces are ready below.
          </p>
          <div className="ctas">
            <a className="btn fq-iri-btn" href={startHref}>
              Use {name}
            </a>
            <Link className="btn btn-ghost fq-iri-rim" href="#kits">
              Pick a starter kit
            </Link>
            <Link className="btn btn-ghost fq-iri-rim" href="/themes">
              All themes
            </Link>
            <FreeSpotlightButton surface="theme" detail={theme} />
          </div>
        </div>
      </section>

      <section className="sec pb-sec" id="kit" data-screen-label="02 The kit">
        <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>The kit</b>A look to build on
            </div>
            <h2 className="h-l">One look, across the surfaces marked ready.</h2>
            <p className="pb-note">{entry.signature}</p>
          </div>
          <ThemePicture theme={theme} label={name} slot="kit" priority />
        </div>
      </section>

      <section className="sec pb-sec" id="places" data-screen-label="03 Four places">
        <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>Four places</b>Check what is ready
            </div>
            <h2 className="h-l">Where {name} shows up.</h2>
            <p className="pb-note">
              Your theme brings matching colors and type to the surfaces marked ready below. Your Space page stays the Frequency page
              people know, wearing your fonts and accent.
            </p>
          </div>
          <div className="tg-row two">
            {entry.surfaces.map((s, i) => (
              <div className="tg-card" key={s.id}>
                <p className="label">
                  <b>{`0${i + 1} · ${s.status === 'ready' ? 'Ready' : 'On the way'}`}</b>
                </p>
                <h3>{s.name}</h3>
                <p>{s.carries}</p>
                <ThemePicture theme={theme} label={`${name} ${s.name}`} slot={s.id === 'space' ? 'space' : s.id} />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec pb-sec" id="options" data-screen-label="04 Options">
        <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>Every option</b>Turn on only what you need
            </div>
            <h2 className="h-l">Start with what you need.</h2>
            <p className="pb-note">
              {name} gives your website a starting look. Choose a starter kit for the tools you need, and add more later. Check the surface
              labels above for what is ready.
            </p>
          </div>
          <div className="tg-row two">
            {THEME_TOOLS.map((t) => (
              <div className="tg-card" key={t.name}>
                <h3>{t.name}</h3>
                <p>{t.body}</p>
              </div>
            ))}
          </div>
          <div className="sh">
            <h2 className="h-l">Make it yours.</h2>
          </div>
          <div className="tg-row two">
            {THEME_LOOK_CONTROLS.map((c) => (
              <div className="tg-card" key={c.name}>
                <h3>{c.name}</h3>
                <p>{c.options}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec pb-sec" id="kits" data-screen-label="05 Starter kits">
        <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>Starter kits</b>Closest fit first
            </div>
            <h2 className="h-l">Start from the one that sounds like you.</h2>
          </div>
          <div className="tg-row two">
            {kits.map((k) => (
              <div className="tg-card" key={k.id}>
                <h3>{k.label}</h3>
                <p>{k.description}</p>
              </div>
            ))}
          </div>
          {kits.length > 0 && (
            <p className="tg-kit-cta">
              <a className="btn fq-iri-btn" href={startHref}>
                Start with {name}
              </a>
            </p>
          )}
        </div>
      </section>

      <section className="sec pb-sec" id="questions" data-screen-label="06 Questions">
        <div className="fq-aura" style={vars({ '--fq-aura-opacity': 0.22 })} />
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>Questions</b>Before you start
            </div>
            <h2 className="h-l">Good to know.</h2>
          </div>
          <div className="tg-row two">
            {THEME_KIT_FAQ.map((f) => (
              <div className="tg-card" key={f.q}>
                <h3>{f.q}</h3>
                <p>{f.a(name)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <KeepGoing
        title={`Start with ${name}.`}
        body="Free to start. Business when you charge."
        primary={{ href: startHref, label: `Use ${name} →` }}
        secondary={{ href: '/themes', label: 'See every theme' }}
      />
    </>
  )
}

