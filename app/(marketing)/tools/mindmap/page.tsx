import { StudioFeatures } from '@/components/frequency/site/pages/tools/feature-points'
import { getCachedViewerProfile } from '@/lib/auth'
import { GuestStudio } from '@/components/frequency/site/pages/tools/guest-studio'

export const metadata = {
  title: 'Mind Map Maker for Your Business or Project | Mindmap Studio',
  description:
    'Answer a few questions and watch your business, product or project draw itself as a map. Use your own colors and download it free, no account needed.',
  alternates: { canonical: '/tools/mindmap' },
}

export default async function PublicMapPage(props: { searchParams?: Promise<{ start?: string | string[] }> } = {}) {
  const [viewer, query] = await Promise.all([getCachedViewerProfile(), props.searchParams])
  const start = query?.start
  return (
    <GuestStudio
      start={start === 'notes' ? 'notes' : 'questions'}
      features={<StudioFeatures id="maps" />}
      owner={
        viewer
          ? {
              id: viewer.id,
              name: viewer.handle ? '@' + viewer.handle : viewer.display_name || 'Your Frequency account',
            }
          : null
      }
    />
  )
}
