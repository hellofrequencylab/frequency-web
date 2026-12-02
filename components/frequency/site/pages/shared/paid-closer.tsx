// The kit's one-paid-step closer (owner 2026-12-02): the same `.closer` section the home page ends on, so a
// route file that ends on a paid step composes this instead of writing section markup (check:marketing-kit).
// Members are sent to Join Crew, hosts to See Founding Year pricing; both go to /pricing, which reads the
// catalog, so no price is typed here. Free stays a quiet text link under the button.
import Link from 'next/link'
import type { ReactNode } from 'react'
import { aura } from './parts'
import { SITE } from './links'

type Audience = 'member' | 'host'

const STEP: Record<Audience, { label: string; cta: string; free: string; freeHref: string }> = {
  member: { label: 'Crew', cta: 'Join Crew', free: 'Or join free', freeHref: SITE.join },
  host: { label: 'Founding Year', cta: 'See Founding Year pricing', free: 'Or open your Space free', freeHref: SITE.createSpace },
}

export function PaidCloser({
  audience,
  heading,
  accent,
  body,
  screenLabel,
}: {
  audience: Audience
  heading: string
  accent: string
  body: ReactNode
  screenLabel: string
}) {
  const step = STEP[audience]
  return (
    <section className="closer" id="membership" data-time="night" data-night="uv" data-energy="flow" data-screen-label={screenLabel}>
      <div className="bg" />
      <div className="fq-aura" style={aura(0.3)} />
      <div className="shade" />
      <div className="fq-grain" />
      <div className="wrap">
        <p className="label" style={{ justifyContent: 'center', color: 'var(--fq-text-muted)' }}>
          {step.label}
        </p>
        <h2 className="h-xl" style={{ marginTop: 22 }}>
          {heading} <em className="fq-iri-text">{accent}</em>
        </h2>
        <p style={{ color: 'var(--fq-text-body)', fontSize: 'clamp(var(--fq-text-h4),1.7vw,var(--fq-text-h3))', lineHeight: 1.55, maxWidth: '44ch', margin: '28px auto 0' }}>
          {body}
        </p>
        <div className="ctas">
          <Link className="btn fq-iri-btn" href={SITE.pricing}>
            {step.cta}
          </Link>
        </div>
        <p style={{ margin: '18px 0 0', fontSize: 'var(--fq-text-body-s)', color: 'var(--fq-text-muted)' }}>
          <Link href={step.freeHref}>{step.free}</Link>
        </p>
      </div>
    </section>
  )
}
