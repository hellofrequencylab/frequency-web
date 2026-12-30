'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Input } from '@/components/ui/field'
import { staticTarget } from '@/lib/qr/static-target'
import css from './sales.module.css'

// Preview a typed address only. No device IDs, NFC access, requests or persistent state.
export function pilotTarget(raw: string) {
  const target = staticTarget(raw)
  if (!target) return null
  const url = new URL(target.href)
  try {
    const path = decodeURIComponent(url.pathname)
    if (
      url.port ||
      /(?:^|\/)(?:admin|manage|settings|auth|private|console|edit|feed)(?:\/|$)/i.test(path) ||
      /\/events\/calendar\//i.test(path) ||
      /[\u0000-\u001f\u007f\\]/.test(decodeURIComponent(target.href)) ||
      /(?:^|[?&#])(?:[\w-]*token|code|key|secret|password|email|signature|auth|session)=/i.test(
        decodeURIComponent(url.search + url.hash),
      )
    )
      return null
  } catch {
    return null
  }
  return target
}

// Start loading the encoder only after a valid address is entered. The
// module receives no address until the user requests a download.
const loadEncoder = () => import('@/lib/qr/stock-space')

export function DevicePreview() {
  const [raw, setRaw] = useState('')
  const [readback, setReadback] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [files, setFiles] = useState<{ png: string; svg: string } | null>(null)
  const target = pilotTarget(raw)
  const observed = pilotTarget(readback)
  function reset(value: string) {
    if (!target && pilotTarget(value)) void loadEncoder().catch(() => undefined)
    setRaw(value)
    setReadback('')
    setFiles(null)
    setError(false)
  }
  async function makeFallback() {
    if (busy || !target) return
    setBusy(true)
    setError(false)
    try {
      const { renderStockSpaceQr } = await loadEncoder()
      setFiles(await renderStockSpaceQr(target.href))
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section id="check-link" data-private="true" aria-label="Link preview" className={`${css.example} ${css.planner}`}>
      <div>
        <span className={css.kicker}>Local preview</span>
        <h2>Check a tap destination</h2>
        <p>
          Compare two addresses here in your browser. This preview cannot open the page, read a tag or write
          to it. Test the actual tag on a second phone before installation.
        </p>
        <label>
          Intended public HTTPS address
          <Input
            variant="seamless"
            type="url"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            disabled={busy}
            placeholder="https://example.org/guide"
            value={raw}
            onChange={(e) => reset(e.target.value)}
          />
        </label>
        <p role="status">
          {target ? (
            <>
              <strong dir="ltr">{target.host}</strong>
              <br />
              <bdi dir="ltr">{target.href}</bdi>
            </>
          ) : raw ? (
            'Enter a public HTTPS address without credentials or private access links.'
          ) : (
            'Anyone with the code can see the full link.'
          )}
        </p>
        <div className={css.actions}>
          <button type="button" className="btn hot" disabled={busy || !target} onClick={makeFallback}>
            {busy ? 'Making code…' : 'Make a QR fallback'}
          </button>
          <button
            type="button"
            className={css.link}
            disabled={busy}
            onClick={() => reset(raw ? '' : 'https://frequencylocal.com/tools')}
          >
            {raw ? 'Clear' : 'Try an example'}
          </button>
        </div>
        {error && <p role="alert">Could not make this code. Try a shorter link or make the code again.</p>}
      </div>
      <div>
        <h2>Compare with the tag</h2>
        <label>
          Address shown by your tag reader
          <Input
            variant="seamless"
            type="url"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            disabled={!target}
            placeholder="Paste the address here"
            value={readback}
            onChange={(e) => setReadback(e.target.value)}
          />
        </label>
        <p role="status">
          {!readback
            ? 'Paste the address exactly as read, before any redirects.'
            : !observed
              ? 'The second address is not a valid public HTTPS link.'
              : observed.href === target?.href
                ? 'The typed links match. Still test the tag on a second phone.'
                : 'These links differ. Check the domain, path and any extra parameters before installation.'}
        </p>
        {files && target && (
          <>
            <Image
              src={files.png}
              alt={'Static QR for ' + target.host}
              width={240}
              height={240}
              unoptimized
            />
            <div className={css.actions}>
              <a className={css.link} href={files.png} download="fallback.png">
                Download PNG
              </a>
              <a
                className={css.link}
                href={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(files.svg)}
                download="fallback.svg"
              >
                Download SVG
              </a>
            </div>
            <p>Print with the white border and the intended address. Test a scan at actual size.</p>
          </>
        )}
      </div>
    </section>
  )
}
