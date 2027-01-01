import { redirect } from 'next/navigation'
import { getCachedViewerProfile } from '@/lib/auth'
import { StudioLibrary } from '@/components/frequency/site/pages/tools/studio-library'

export const metadata = { title:'My private library', robots:{index:false,follow:false}, referrer:'no-referrer' as const }
export default async function LibraryPage({searchParams}: {searchParams:Promise<{resume?:string}>}) {
  const [viewer, query] = await Promise.all([getCachedViewerProfile(),searchParams])
  const resume = query.resume === 'qr'
  if (!viewer) redirect('/sign-in?next=' + encodeURIComponent(resume ? '/tools/library?resume=qr' : '/tools/library'))
  return <StudioLibrary key={viewer.id} profile={viewer.id} name={viewer.handle ? '@'+viewer.handle : viewer.display_name || 'Your Frequency account'} resume={resume}/>
}
