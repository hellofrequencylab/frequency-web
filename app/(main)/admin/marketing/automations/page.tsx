import { listRules, AUTOMATION_TRIGGERS } from '@/lib/automations'
import { RuleForm } from './rule-form'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { EmptyState } from '@/components/ui/empty-state'
import { AutomationsTable } from './automations-table'

export const metadata = { title: 'Automations · Admin' }

export const dynamic = 'force-dynamic'

export default async function AutomationsPage() {
  const rules = await listRules()

  return (
    <AdminTemplate
      eyebrow="People & Messages"
      title="Marketing"
      description="Send an email or a push when a member does something, like checking in or joining a Circle. Consent is checked before anything goes out."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/marketing/automations" />

      <AdminSection title="New automation">
        <RuleForm triggers={AUTOMATION_TRIGGERS} />
      </AdminSection>

      <AdminSection title="Your automations" description={`${rules.length} rule${rules.length === 1 ? '' : 's'}.`}>
        {rules.length === 0 ? (
          <EmptyState
            variant="first-use"
            title="No automations yet."
            description="Add a rule above and it starts working right away."
          />
        ) : (
          <AutomationsTable rules={rules} triggers={AUTOMATION_TRIGGERS} />
        )}
      </AdminSection>
    </AdminTemplate>
  )
}
