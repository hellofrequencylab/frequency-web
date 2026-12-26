// Enrollment retired (ADR-2041, LIVE-4857): Chapter is an automatic badge, so no Program opens or
// closes to new Chapters and nothing waits for approval. The route stays so an old link or
// bookmark still lands somewhere useful: the read-only Chapters list, which applies the access gate.

import { redirect } from 'next/navigation'

export default async function ProgramEnrollmentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  redirect(`/spaces/${slug}/settings/program/chapters`)
}
