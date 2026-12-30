'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Illustration } from './illustration'
import { intentHref } from '@/lib/apps/intent'
import type { ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { resultCounter } from '@/lib/apps/tool-result'
import { observe } from '@/lib/analytics/observe'
import { staticTarget } from '@/lib/qr/static-target'
import { Input } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import style from './tools.module.css'

function record(
  kind: 'tool_view' | 'task_start' | 'result_ready',
  sample: boolean,
  format: 'entry' | 'png' | 'svg' = 'entry',
) {
  observe(kind, { tool: 'qr', sample, format }, { path: '/tools/qr', surface: 'tools' })
}
export function StaticCode({ features }: { features?: ReactNode }) {
  const [raw, edit] = useState('')
  // Validate the existing field once if a visitor pasted while the scripts loaded.
  const attachDestination = useCallback((el: HTMLInputElement | null) => {
    if (el?.value) edit(el.value)
  }, [])
  const [sample, example] = useState(false)
  const [busy, wait] = useState(false)
  const [error, say] = useState('')
  const [files, show] = useState<{
    href: string
    png: string
    svg: string
    recordDownload: ReturnType<typeof resultCounter>
  } | null>(null)
  const dest = staticTarget(raw)
  const seen = useRef(false)
  useEffect(() => {
    if (!seen.current) {
      seen.current = true
      record('tool_view', false)
    }
  }, [])
  function change(value: string, demo = false) {
    edit(value)
    example(demo)
    show(null)
    say('')
  }
  async function generate() {
    if (!dest || busy) return
    record('task_start', sample)
    wait(true)
    try {
      const qr = await import('qrcode')
      const options = { errorCorrectionLevel: 'M' as const, margin: 4, width: 1024 }
      const png = await qr.toDataURL(dest.href, options)
      const svg = await qr.toString(dest.href, { ...options, type: 'svg' })
      show({
        href: dest.href,
        png,
        recordDownload: resultCounter('qr', sample),
        svg: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
      })
      record('result_ready', sample)
    } catch {
      say('Could not make this code. Try a shorter address or reload the tool.')
    } finally {
      wait(false)
    }
  }
  return (
    <section className={style.wrap + ' ' + style.workspace} data-private="true">
      <Link className="label" href="/tools">
        All tools
      </Link>
      <h1 className="h-l">QR Studio</h1>
      <p className="body-l">Make a free static code. Your link stays in this browser. No account required.</p>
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
              required
            />
          </label>
          <p role="status">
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
            This destination is permanent. Anyone with the code can read the full address. Leave out passwords
            and private links.
          </p>
          <div className={style.row}>
            <Button disabled={busy || !dest} type="submit">
              {busy ? 'Making code…' : 'Make my code'}
            </Button>
            <Button
              type="button"
              disabled={busy}
              className="btn-ghost"
              onClick={() => change('https://frequencylocal.com/tools', true)}
            >
              Try an example
            </Button>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
        <div className={style.card}>
          {files && dest?.href === files.href ? (
            <>
              <h2>{sample ? 'Example code' : 'Ready to test'}</h2>
              <Image src={files.png} alt={'QR code for ' + dest.host} width={300} height={300} unoptimized />
              <div className={style.row}>
                {(['svg', 'png'] as const).map((f) => (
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
              <p>
                Keep the white border. Print one copy at actual size and check it with a phone. Add the typed
                address underneath.
              </p>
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
          <Link className="btn btn-ghost" href={intentHref('qr')}>
            Find managed codes in My apps
          </Link>
        </div>
      </div>
      <Link href="/help">Get help</Link>
      {features}
    </section>
  )
}
