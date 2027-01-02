'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { Illustration } from './illustration'
import { intentHref } from '@/lib/apps/intent'
import { beginStudioTransfer } from '@/lib/apps/studio-client'
import { resultCounter } from '@/lib/apps/tool-result'
import { observeTool as observe } from '@/lib/apps/tool-observation'
import { staticTarget } from '@/lib/qr/static-target'
import { checkStaticPng, printWidths, readStaticDesign, renderStaticDesign, type StaticDesign } from '@/lib/qr/static-design'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import style from './tools.module.css'
import qrStyle from './static-code.module.css'

const demoUrl = 'https://frequencylocal.com/tools'

function record(
  kind: 'tool_view' | 'task_start' | 'result_ready',
  sample: boolean,
  format: 'entry' | 'png' | 'svg' = 'entry',
) {
  observe(kind, { tool: 'qr', sample, format }, { path: '/tools/qr', surface: 'tools' })
}

function ScanCheck({ png, href }: { png: string; href: string }) {
  const [state, set] = useState<'idle' | 'checking' | 'verified' | 'failed'>('idle')
  async function check() {
    set('checking')
    try {
      set((await checkStaticPng(png, href)) ? 'verified' : 'failed')
    } catch {
      set('failed')
    }
  }
  return (
    <div className={qrStyle.panel}>
      <Button type="button" className="btn-ghost" disabled={state === 'checking'} onClick={check}>
        {state === 'checking' ? 'Checking image…' : 'Check this PNG'}
      </Button>
      <p role="status">
        {state === 'verified'
          ? 'The image reads back the exact address above. Scan your print to check the live page.'
          : state === 'failed'
            ? 'We could not verify this image. Try a larger PNG and check the destination on your phone.'
            : 'Read the QR image in this browser without opening the link.'}
      </p>
    </div>
  )
}

function PrivateSave({ design, libraryOwner }: { design: StaticDesign; libraryOwner?: string }) {
  const [confirm, ask] = useState(false)
  const [message, say] = useState('')
  function transfer() {
    ask(false)
    try {
      beginStudioTransfer('qr', design, libraryOwner)
      say('Continue in the new tab. If it didn’t open, allow pop-ups and try again. Your design stays here.')
    } catch {
      say('Could not open your Frequency account. Download the editable file or try again.')
    }
  }
  return (
    <div className={qrStyle.panel}>
      {confirm ? (
        <>
          <p>Send the full address and image size to Frequency? Review the design in a new tab before saving a private copy.</p>
          <div className={style.row}>
            <Button type="button" onClick={transfer}>Continue to Frequency</Button>
            <Button type="button" variant="secondary" className="btn-ghost" onClick={() => ask(false)}>Cancel</Button>
          </div>
        </>
      ) : (
        <Button type="button" onClick={() => { say(''); ask(true) }}>Save privately</Button>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  )
}

type Props = {
  features?: ReactNode
  apex?: string
  libraryOwner?: string
  initialDesign?: StaticDesign
}

export function StaticCode({ features, apex = '', libraryOwner, initialDesign }: Props) {
  const [raw, edit] = useState(initialDesign?.href ?? '')
  const destination = useRef<HTMLInputElement | null>(null)
  const importReview = useRef<HTMLParagraphElement>(null)
  // Validate the existing field once if a visitor pasted while the scripts loaded.
  const attachDestination = useCallback((el: HTMLInputElement | null) => {
    destination.current = el
    if (el?.value) edit(el.value)
  }, [])
  const [sample, example] = useState(initialDesign?.href === demoUrl)
  const [busy, wait] = useState(false)
  const [error, say] = useState('')
  const [width, resize] = useState<StaticDesign['width']>(initialDesign?.width ?? 1024)
  const [incoming, review] = useState<StaticDesign | null>(null)
  const [files, show] = useState<{
    href: string
    png: string
    svg: string
    json: string
    recordDownload: ReturnType<typeof resultCounter>
  } | null>(null)
  const dest = staticTarget(raw)
  const seen = useRef(false)
  const result = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!seen.current) {
      seen.current = true
      record('tool_view', false)
    }
  }, [])
  useEffect(() => {
    if (files) result.current?.focus()
  }, [files])
  useEffect(() => {
    if (incoming) importReview.current?.focus()
  }, [incoming])

  function change(value: string, demo = false) {
    edit(value)
    example(demo)
    show(null)
    review(null)
    say('')
  }

  async function load(file: File) {
    review(null)
    say('')
    wait(true)
    try {
      if (file.size > 4096) throw new Error()
      const design = readStaticDesign(JSON.parse(await file.text()))
      if (!design) throw new Error()
      review(design)
    } catch {
      say('Choose an editable QR Studio file (.json) with a public HTTPS address.')
    } finally {
      wait(false)
    }
  }

  async function generate() {
    if (!dest || busy || incoming) return
    record('task_start', sample)
    wait(true)
    say('')
    show(null)
    try {
      const images = await renderStaticDesign({ kind: 'frequency-static-qr', version: 1, href: dest.href, width })
      show({ href: dest.href, ...images, recordDownload: resultCounter('qr', sample) })
      record('result_ready', sample)
    } catch {
      say('Could not make this code. Try a shorter address or reload the tool.')
    } finally {
      wait(false)
    }
  }
  return (
    <section className={style.wrap + ' ' + style.workspace} data-private="true">
      <a className="label" href={apex + '/tools'}>
        All tools
      </a>
      <h1 className="h-l">QR Studio</h1>
      <p className="body-l">Make a free static QR code for your flyer, menu or event. Download a PNG or SVG without signing in.</p>
      <a href={apex + '/tools/library'}>My saved work</a>
      <div className={style.split}>
        <form
          className={style.card}
          onSubmit={(e) => {
            e.preventDefault()
            void generate()
          }}
        >
          <h2>Where should the scan go?</h2>
          <label>
            Public HTTPS link
            <Input
              ref={attachDestination}
              disabled={busy}
              type="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://example.org/events"
              value={raw}
              onChange={(e) => change(e.target.value)}
              aria-invalid={!!raw && !dest}
              aria-describedby="qr-address-hint"
              required
            />
          </label>
          <p role="status" id="qr-address-hint">
            {dest
              ? 'Check the destination domain before printing.'
              : raw
                ? 'Use a public https:// address without spaces or login details.'
                : 'Use the full address of your event, menu or page.'}
          </p>
          {dest && (
            <>
              <strong dir="ltr">{dest.host}</strong>
              <p dir="ltr">{dest.href}</p>
            </>
          )}
          <p>
            You can generate and download this code without saving the link to your account.{' '}
            Anyone with the code can read the full address. Leave out passwords and private links.
          </p>
          <label>
            Image size
            <Select variant="seamless" disabled={busy} value={width} onChange={(e) => {
              const size = printWidths.find((w) => String(w) === e.target.value)
              if (size) {
                resize(size)
                change(raw, sample)
              }
            }}>
              {printWidths.map((w) => (
                <option key={w} value={w}>{w} × {w} px</option>
              ))}
            </Select>
          </label>
          <p>At 300 pixels per inch, this PNG prints about {(width / 300).toFixed(1)} inches wide. Use SVG to resize for a poster.</p>
          <div className={style.row}>
            <Button disabled={busy || !dest || !!incoming} type="submit">
              Make my code
            </Button>
            <Button
              type="button"
              disabled={busy}
              className="btn-ghost"
              onClick={() => change(demoUrl, true)}
            >
              Try an example
            </Button>
            {raw && (
              <Button type="button" disabled={busy} className="btn-ghost" onClick={() => change('')}>
                Clear
              </Button>
            )}
          </div>
          <details className={qrStyle.panel}>
            <summary>Open a saved design</summary>
            <label>
              QR Studio file (.json)
              <Input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void load(file)
              }} />
            </label>
          </details>
          {incoming && (
            <div className={qrStyle.panel}>
              <p ref={importReview} tabIndex={-1}>Replace your current link and image size with this design?</p>
              <p dir="ltr">{incoming.href} · {incoming.width} px</p>
              <div className={style.row}>
                <Button type="button" onClick={() => {
                  resize(incoming.width)
                  change(incoming.href, incoming.href === demoUrl)
                  destination.current?.focus()
                }}>Use this design</Button>
                <Button type="button" className="btn-ghost" onClick={() => {
                  review(null)
                  destination.current?.focus()
                }}>Cancel</Button>
              </div>
            </div>
          )}
          {busy && <p role="status">Preparing your design…</p>}
          {error && <p role="alert">{error}</p>}
        </form>
        <div className={style.card}>
          {!busy && !incoming && files && dest?.href === files.href ? (
            <>
              <h2 tabIndex={-1} className={qrStyle.result} ref={result}>{sample ? 'Example code' : 'Ready to test'}</h2>
              <p dir="ltr">{files.href}</p>
              <Image className={qrStyle.preview} src={files.png} alt={'QR code for ' + dest.host} width={300} height={300} unoptimized />
              <div className={style.row}>
                {(['png', 'svg'] as const).map((f) => (
                  <a
                    key={f}
                    className="btn"
                    href={files[f]}
                    download={'qr-code.' + f}
                    onClick={() => files.recordDownload(f)}
                  >
                    Download {f.toUpperCase()}
                  </a>
                ))}
              </div>
              {!incoming && !busy && (
                <PrivateSave
                  libraryOwner={libraryOwner}
                  design={{ kind: 'frequency-static-qr', version: 1, href: files.href, width }}
                />
              )}
              <ScanCheck png={files.png} href={files.href} />
              <div className={qrStyle.panel}>
                <a href={files.json} download="qr-design.json" onClick={() => files.recordDownload('json')}>
                  Save editable design (.json)
                </a>
                <p>Open this file here to change the address or size. A new address needs a new printed code.</p>
              </div>
              <details className={qrStyle.panel}>
                <summary>Before you print</summary>
                <ol>
                  <li>Keep the square shape and the white border. Add the typed address below the code.</li>
                  <li>Print one copy at actual size. Scan it with a phone from the distance people will use it.</li>
                  <li>Compare the scan with the address above. Open the page and check it works while signed out.</li>
                </ol>
              </details>
            </>
          ) : (
            <>
              <div className={style.print}>
                <Illustration id="qr" />
              </div>
              <h2>Will the link change?</h2>
              <p>
                For an event flyer, a static link goes straight to your event. If the address changes, print a
                new code.
              </p>
              <p>
                For a reusable table tent, a managed code can point to a new menu without reprinting. Managed
                codes use your Space allowance and can report scans.
              </p>
            </>
          )}
          <a className="btn btn-ghost" href={apex + intentHref('qr')}>
            Find managed codes in My apps
          </a>
        </div>
      </div>
      <a href={apex + '/help'}>Get help</a>
      {features}
    </section>
  )
}
