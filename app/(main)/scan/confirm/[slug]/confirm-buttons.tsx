'use client'

import { useState, useTransition } from 'react'
import { Button, buttonClasses } from '@/components/ui/button'
import { confirmScan } from './actions'

/** The yes and the no, side by side. "Not now" is a plain link: it calls nothing and records nothing. */
export function ConfirmButtons({ slug, medium, yes, onward }: { slug: string; medium: string | null; yes: string; onward: string }) {
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState(false)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-center gap-3">
        <Button disabled={pending} onClick={() => start(async () => {
          setFailed(false)
          // A full load on purpose: the next address may be another site or a file the app router cannot open.
          try { window.location.assign((await confirmScan(slug, medium)).to) } catch { setFailed(true) }
        })}>{pending ? 'One moment…' : yes}</Button>
        <a className={buttonClasses('secondary')} href={onward}>Not now</a>
      </div>
      {failed && <p role="alert" className="text-body-sm text-danger">That did not go through. Check your connection and try again.</p>}
    </div>
  )
}
