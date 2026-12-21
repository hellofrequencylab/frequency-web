import { MessageCircleQuestion, ShieldX, CheckCircle2 } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminSection } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/admin/status'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAllArticles } from '@/lib/help/content'

// The "Help gaps" tab of the consolidated Vera & AI workspace (ADR-265) — formerly
// /admin/help-gaps. The demand side of the living-docs loop (docs/SUPPORT-SYSTEM.md §6):
// what members ask Vera that she can't confidently answer, ranked. JANITOR-ONLY — the
// gate is re-asserted here, and the workspace hides this tab from non-janitor staff.
// The label lib/ai/usage.ts logHelpQuery stores in place of a private deflected search.
const REDACTED_MISSING = 'Help answer missing'

export async function HelpGapsTab() {
  await requireAdmin('janitor')

  const admin = createAdminClient()
  const since = new Date()
  since.setDate(since.getDate() - 30)
  const { data } = await admin
    .from('ai_help_queries')
    .select('question, deflected, confidence, created_at, top_category, top_slug')
    .gte('created_at', since.toISOString())
    .order('created_at', { ascending: false })
    .limit(2000)
  const rows = (data ?? []) as {
    question: string
    deflected: boolean
    confidence: number
    top_category: string | null
    top_slug: string | null
  }[]
  // Private help searches are stored without their text (LIVE-4551), only the closest guide.
  // Group those by that guide so the list still ranks what to write next.
  const titles = new Map((await getAllArticles()).map((a) => [`${a.category}/${a.slug}`, a.title]))

  const total = rows.length
  const deflected = rows.filter((r) => r.deflected)
  const deflectRate = total === 0 ? 0 : Math.round((deflected.length / total) * 100)

  const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ')
  const grouped = new Map<string, { sample: string; count: number }>()
  for (const r of deflected) {
    const redacted = r.question === REDACTED_MISSING
    const guide = r.top_category && r.top_slug ? `${r.top_category}/${r.top_slug}` : null
    const key = redacted ? `guide:${guide ?? 'none'}` : norm(r.question)
    const sample = redacted
      ? guide
        ? `Search with no sure answer, closest guide: ${titles.get(guide) ?? guide}`
        : 'Search with no matching guide'
      : r.question.trim()
    const e = grouped.get(key) ?? { sample, count: 0 }
    e.count += 1
    grouped.set(key, e)
  }
  const gaps = [...grouped.values()].sort((a, b) => b.count - a.count).slice(0, 50)

  return (
    <>
      <AdminSection>
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <StatCard bordered label="Questions asked" value={total.toLocaleString()} icon={MessageCircleQuestion} />
          <StatCard bordered label="Deflected (no sure answer)" value={`${deflectRate}%`} icon={ShieldX} />
        </div>
      </AdminSection>

      <AdminSection
        title="To write"
        description="Deflected questions, grouped and ranked by how often they're asked. Help searches are kept private, so they are grouped by the closest guide and only counted for signed-in members who allow analytics."
      >
        {total === 0 ? (
          <EmptyState
            variant="first-use"
            icon={MessageCircleQuestion}
            title="No questions logged yet"
            description="Once AI search is live (see SUPPORT-SYSTEM §13), unanswered questions show up here, ranked by how often they're asked."
          />
        ) : gaps.length === 0 ? (
          <EmptyState
            variant="cleared"
            icon={CheckCircle2}
            title="Nothing deflected"
            description="Vera answered everything from the help center. No gaps to write."
          />
        ) : (
          <ul className="divide-y divide-border/60 overflow-hidden rounded-card border border-border bg-surface">
            {gaps.map((g, i) => (
              <li key={i} className="flex items-start justify-between gap-3 px-4 py-3">
                <span className="min-w-0 text-body-sm text-text">{g.sample}</span>
                <Badge>×{g.count}</Badge>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </>
  )
}
