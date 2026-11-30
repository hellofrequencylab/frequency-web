'use client'

// THE NEW WORLD TRY-ON (BLD-214B; the handoff's Theme Feature Page): pick one of the seven kits, switch Night and Day, and
// choose a Look. The kit line, the function chips and the four surface previews follow. The previews are drawn live in the
// theme's own tokens (the page prints lib/theme/new-world.ts once, above this island), so Night, Day and every Look are real:
// no stored picture stands in for a register that has none. Frequency chrome (the pickers, the captions, the Space frame)
// never wears the theme; only the elements carrying data-house-theme do. Server markup shows the first kit on the theme's own
// look, so the section reads without script. Styles: new-world-feature.css, tokens only.
import Image from 'next/image'
import { useState } from 'react'
import type { NewWorldRegister, NewWorldTryKit, NewWorldTryLook } from '@/lib/themes/new-world-try-on'

interface Own { register: NewWorldRegister; corners: string; type: string; image: string }

const REGISTERS: { id: NewWorldRegister; label: string }[] = [
  { id: 'night', label: 'Night' },
  { id: 'day', label: 'Day' },
]

export function NewWorldTryOn({
  kits,
  looks,
  own,
  photo,
  initial,
}: {
  kits: NewWorldTryKit[]
  looks: NewWorldTryLook[]
  own: Own
  photo: { src: string; alt: string }
  /** Where the try-on opens. The page leaves it out: the first kit on the theme's own look. */
  initial?: { kit?: string; register?: NewWorldRegister; look?: string }
}) {
  const startLook = looks.find((l) => l.id === initial?.look) ?? null
  const [kitId, setKitId] = useState(initial?.kit ?? kits[0]!.id)
  const [register, setRegister] = useState<NewWorldRegister>(startLook?.register ?? initial?.register ?? own.register)
  const [lookId, setLookId] = useState<string | null>(startLook?.id ?? null)
  const kit = kits.find((k) => k.id === kitId) ?? kits[0]!
  const look = looks.find((l) => l.id === lookId) ?? null
  // A Look sets every dial; with none chosen the previews wear the theme's own, in the register picked.
  const dials = { corners: look?.corners ?? own.corners, type: look?.type ?? own.type, image: look?.image ?? own.image }
  const themed = { 'data-house-theme': 'new-world', 'data-th': register, 'data-site-corners': dials.corners, 'data-type': dials.type, 'data-image': dials.image }
  const s = kit.sample

  return (
    <div className="nwf-tryon" data-kit={kit.id} data-register={register} data-look={look?.id ?? 'own'}>
      <div className="nwf-trybar">
        <div className="nwf-kitpick" role="radiogroup" aria-label="Kit">
          {kits.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={k.id === kit.id} onClick={() => setKitId(k.id)}>
              {k.name}
            </button>
          ))}
        </div>
        <div className="nwf-daynight" role="radiogroup" aria-label="Night or Day">
          {REGISTERS.map((r) => (
            <button key={r.id} type="button" role="radio" aria-checked={r.id === register} onClick={() => { setRegister(r.id); setLookId(null) }}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <p className="nwf-kitline" aria-live="polite">
        <b>{kit.name}</b>
        <span>{kit.who}</span>
      </p>
      <ul className="nwf-fns" aria-label={`What ${kit.name} switches on`}>
        {kit.functions.map((f) => (
          <li key={f.id}>{f.label}</li>
        ))}
      </ul>

      <p className="nwf-cap">Four surfaces, one profile · sample content</p>
      <div className="nwf-surf">
        <figure className="nwf-sf">
          <figcaption>Website</figcaption>
          <div className="nwf-th nwf-sfv" {...themed}>
            <div className="nwf-sfbar">
              <i aria-hidden="true" />
              {s.name}
            </div>
            <div className="nwf-sfbody">
              <p className="nwf-pvh">
                {s.title} <em>{s.em}</em>
              </p>
              <span className="nwf-pvb">{s.cta}</span>
              <span className="nwf-sfphoto">
                <Image src={photo.src} alt={photo.alt} width={640} height={360} sizes="(max-width: 900px) 92vw, 280px" />
              </span>
            </div>
          </div>
        </figure>
        <figure className="nwf-sf">
          <figcaption>Spotlight</figcaption>
          <div className="nwf-th nwf-sfv nwf-sfv--spot" {...themed}>
            <i className="nwf-sfmark" aria-hidden="true" />
            <p className="nwf-sfname">{s.name}</p>
            {s.doors.map((d) => (
              <span className="nwf-sfdoor" key={d}>
                {d}
              </span>
            ))}
            <span className="nwf-pvb nwf-pvb--wide">{s.cta}</span>
          </div>
        </figure>
        <figure className="nwf-sf">
          <figcaption>Space page</figcaption>
          {/* Frequency keeps its frame: only the name's face, the accent and the corners come from the theme. */}
          <div className="nwf-sfv nwf-sfv--space">
            <small>Your page on Frequency</small>
            <div className="nwf-thx nwf-spin" data-house-theme="new-world" data-site-corners={dials.corners} data-type={dials.type}>
              <p className="nwf-sfname">{s.name}</p>
              <p className="nwf-sftabs">
                <b>Home</b>
                {s.tabs.map((t) => (
                  <span key={t}>{t}</span>
                ))}
                <span>About</span>
              </p>
              <p className="nwf-sfline">{s.line}</p>
              <span className="nwf-pvb">{s.cta}</span>
            </div>
          </div>
        </figure>
        <figure className="nwf-sf">
          <figcaption>Email</figcaption>
          <div className="nwf-th nwf-sfv nwf-sfv--mail" {...themed}>
            <div className="nwf-sfmail">
              <small>{s.name}</small>
              <p className="nwf-pvh">
                {s.title} <em>{s.em}</em>
              </p>
              <p className="nwf-sfline">{s.line}</p>
              <span className="nwf-pvb">{s.cta}</span>
            </div>
          </div>
        </figure>
      </div>

      <div className="nwf-lookhd">
        <h3>Four Looks</h3>
        <p>A Look sets every dial in one tap. Pick one and the four surfaces above follow. Pick it again to return to the theme&rsquo;s own.</p>
      </div>
      <div className="nwf-looks" role="radiogroup" aria-label="Look">
        {looks.map((l) => {
          const on = l.id === look?.id
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={on}
              className="nwf-look"
              onClick={() => {
                if (on) return setLookId(null)
                setLookId(l.id)
                setRegister(l.register)
              }}
            >
              <span className="nwf-th nwf-lookpv" data-house-theme="new-world" data-th={l.register} data-site-corners={l.corners} data-type={l.type}>
                <span className="nwf-pvh">
                  Gather <em>here.</em>
                </span>
                <span className="nwf-pvb">Book</span>
              </span>
              <span className="nwf-lookft">
                <b>{l.label}</b>
                <small>{on ? 'Chosen' : l.register === 'day' ? 'Day' : 'Night'}</small>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
