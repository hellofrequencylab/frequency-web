'use client'

import { useState } from 'react'

// The listing gallery (design §4): a 5:4 main photo (1:1 on phone) and up to five square thumbnails;
// the selected thumb wears a 2px ink ring over a 2px canvas gap. "Sold out" sits on the main photo.

export function FqGallery({ images, title, soldOut }: { images: string[]; title: string; soldOut?: boolean }) {
  const [i, setI] = useState(0)
  const shown = images.slice(0, 5)
  const main = shown[i] ?? null
  return (
    <div className="mk-gal">
      <div className={soldOut ? 'mk-gal-main out' : 'mk-gal-main'}>
        {main ? (
          // eslint-disable-next-line @next/next/no-img-element -- a stored upload at its own size, never the paid optimizer (PERF-012)
          <img src={main} alt={title} />
        ) : (
          <span className="mk-initial" aria-hidden>
            {title.trim().charAt(0).toUpperCase()}
          </span>
        )}
        {soldOut && <span className="fe-tag mk-gal-tag">Sold out</span>}
      </div>
      {shown.length > 1 && (
        <div className="mk-thumbs" role="group" aria-label="Photos">
          {shown.map((src, n) => (
            <button key={src} type="button" className={n === i ? 'mk-thumb on' : 'mk-thumb'} aria-pressed={n === i} aria-label={`Photo ${n + 1} of ${shown.length}`} onClick={() => setI(n)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a stored upload at its own size (PERF-012) */}
              <img src={src} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The phone's sticky bottom bar (design §4): price and title, and the panel's primary action.
 *  Tapping scrolls to the buy panel. Hidden on desktop by CSS. */
export function FqBuyBar({ price, title, label }: { price: string; title: string; label: string }) {
  return (
    <div className="mk-bar" role="region" aria-label="Buy">
      <div>
        <strong>{price}</strong>
        <span>{title}</span>
      </div>
      <button
        type="button"
        className="btn pa"
        onClick={() => document.getElementById('buy')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      >
        {label}
      </button>
    </div>
  )
}
