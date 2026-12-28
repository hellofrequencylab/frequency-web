'use client'

import { Icon } from '@/components/frequency/email/icons'
import { EmailRetry } from '@/components/frequency/email/retry'

// EMAIL APP, COULD NOT LOAD (EMAIL-190, canvas D1 / P1 "Could not load"). Nothing was lost and nothing was sent.
export default function EmailAppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="main">
      <section className="card">
        <div className="v em-err">
          <span className="ic"><Icon name="refresh" /></span>
          <h2 className="h2">We could not load this page</h2>
          <p>Nothing was lost and nothing was sent. Check your connection, then try again.</p>
          <div className="f w"><EmailRetry reset={reset} /></div>
        </div>
      </section>
    </main>
  )
}
