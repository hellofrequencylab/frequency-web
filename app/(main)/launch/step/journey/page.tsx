import { StepScreen } from '@/components/launch/step-screen'
import { DashboardTemplate } from '@/components/templates'
import { loadStepScreen } from '@/lib/launch/step-screen-io'

export const metadata = { title: 'Your launch: Journey' }

// /launch/step/journey (SCAN-1211): this step's own screen. It says what the step is for and opens the real tool. Read under
// the person's own session. Dark while LAUNCH_SYSTEM_ENABLED is off.
export default async function LaunchStepJourneyPage() {
  const data = await loadStepScreen('journey')
  return (
    <DashboardTemplate eyebrow={data.eyebrow} title={data.title} description={data.description} adminBar={false} width="default">
      <StepScreen data={data} />
    </DashboardTemplate>
  )
}
