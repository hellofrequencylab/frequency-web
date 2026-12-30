import { ToolDirectory } from '@/components/frequency/site/pages/tools/directory'

export const metadata = {
  title: 'Tools for your projects and community | Frequency',
  description: 'Make a mind map, collect RSVPs or start a profile. Find a Frequency app by the job you want to do.',
  alternates: {canonical: '/tools'},
}

export default function ToolsPage() {
  return <ToolDirectory />
}
