import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import '@/app/themes/active/kit-email'
import '@/app/themes/active/email-pages'
import { EmailFrame } from '@/components/frequency/email/frame'
import { emailNeedsFor, resolveEmailApp } from '@/lib/spaces/email-app'

// THE EMAIL APP (EMAIL-190): its own full-screen frame (icon rail, Email nav, Space switcher, phone tabs), from
// the handoff canvas. The member shell steps aside here (lib/nav/console-route.ts). Behind EMAIL_APP_ENABLED:
// off, every page under it is a 404 and the old Email pages carry on. Owner and staff only, never indexed.
export const metadata: Metadata = {
  title: 'Email',
  robots: { index: false, follow: false },
}

export default async function EmailAppLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const app = await resolveEmailApp(slug)
  if (!app) notFound()
  const needs = app.locked ? 0 : await emailNeedsFor(app.space.id)
  return (
    <EmailFrame slug={app.space.slug} spaces={app.spaces} needs={needs}>
      {children}
    </EmailFrame>
  )
}
