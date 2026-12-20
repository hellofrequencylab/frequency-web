// authz-delegated: the Frequency host must check current owner access to this exact Space
// before each call and again before returning or storing the review. This is a private
// server helper, never a server action or a webhook. The pages table denies session
// reads and listPages loads full drafts without SEO fields. Request only scoped counts
// outside the Space check and the short list of verified public calendar entries.
import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'
import { SANDBOX_COLUMN } from '@/lib/spaces/sandbox'
import { getSpaceProfileEvidence } from '@/lib/spaces/analytics'
import { eventInstant, formatEventWhen } from '@/lib/time/zone'
import { RECIPES } from './recipes-catalog'

export { RECIPES }

type Result = { ok: true; title: string; lines: string[] } | { ok: false; error: string }
type Db = ReturnType<typeof createAdminClient>
const DAY = 86_400_000
const HEAD = { count: 'exact', head: true } as const
const ROUNDUP_LIMIT = 200

function known(value: number | null): number {
  if (value === null || !Number.isSafeInteger(value) || value < 0) throw new Error('Count unavailable')
  return value
}

async function count(query: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
  const result = await query
  if (result.error) throw new Error('Count unavailable')
  return known(result.count)
}

// Public calendar entries only. No contact, venue, address, organizer or description fields.
// A published title is still untrusted. Keep plain short names and same-site paths only.
function eventLine(row: { title: string; slug: string; starts_at: string | null; time_zone: string | null }): string {
  const when = formatEventWhen(row.starts_at, row.time_zone)
  const safeTitle = typeof row.title === 'string' && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ,!?'’&():-]{0,89}$/u.test(row.title)
    && row.title.replace(/[^\p{N}]/gu, '').length < 7
  const safeSlug = safeTitle && typeof row.slug === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(row.slug) && !/\d(?:-?\d){6}/.test(row.slug)
  return [when, safeTitle ? row.title : 'Public event', safeSlug ? '/events/' + row.slug : 'See calendar'].join(' · ')
}

async function localPulse(db: Db, spaceId: string, spaceType: string, now: number): Promise<string[]> {
  // Event timestamps store local wall-clock parts as UTC. Pad the query for all offsets,
  // then trim and order by actual instants. Never report a truncated window as complete.
  const end = now + 14 * DAY
  const { data, count: total, error } = await db.from('events')
    .select('title, slug, starts_at, time_zone, spaces!space_id!inner(id)', { count: 'exact' })
    .eq('space_id', spaceId)
    .eq('spaces.type', spaceType)
    .eq('spaces.visibility', 'network')
    .eq('spaces.status', 'active')
    .eq('spaces.is_sandbox', false)
    .eq('status', 'published')
    .eq('visibility', 'public')
    .eq('is_cancelled', false)
    .is('removed_at', null)
    .gte('starts_at', new Date(now - DAY).toISOString())
    .lt('starts_at', new Date(end + DAY).toISOString())
    .order('starts_at')
    .limit(ROUNDUP_LIMIT)
  if (error || !data || total !== data.length || total > ROUNDUP_LIMIT) throw new Error('Incomplete calendar')
  const events = data.map(row => {
    const start = eventInstant(row.starts_at, row.time_zone)
    if (!start) throw new Error('Invalid event time')
    return { row, at: start.getTime() }
  }).filter(item => item.at >= now && item.at < end).sort((a, b) => a.at - b.at)
  return [
    'Public events starting in the next 14 days: ' + events.length + '.',
    events.length ? 'Check the public calendar before sharing a roundup.' : 'Add a public event before preparing a roundup.',
    ...events.slice(0, 5).map(item => eventLine(item.row)),
    ...(events.length > 5 ? ['See the calendar for the remaining dates.'] : []),
  ]
}

export async function runRecipe(spaceId: string, id: string): Promise<Result> {
  const recipe = RECIPES.find(item => item.id === id)
  if (!recipe || typeof spaceId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(spaceId)) {
    return { ok: false, error: 'Choose a Space and an available workflow.' }
  }
  const done = (...lines: string[]): Result => ({ ok: true, title: recipe.title, lines })
  try {
    const db = createAdminClient()
    // The public renderer uses the published snapshot, not the legacy pages table.
    // Project only its inputs for this review. Never fetch editor history or draft data.
    const scoped = db.from('spaces')
    const site = recipe.id === 'site-improvement'
      ? await scoped.select('id,type,visibility,slug,pageThemes:preferences->siteStyle->pages,websitePublished:preferences->websitePublished,published:preferences->websiteEditor->published,wornTheme:preferences->siteStyle->>theme,mega:preferences->megaTheme->>theme,theme:preferences->>theme')
        .eq('id', spaceId).eq('status', 'active').eq(SANDBOX_COLUMN, false).maybeSingle()
      : null
    const { data: space, error } = site ?? await scoped.select('id, type, visibility').eq('id', spaceId).eq('status', 'active').eq(SANDBOX_COLUMN, false).maybeSingle()
    if (error || !space || space.id !== spaceId) return { ok: false, error: 'This Space is unavailable.' }
    // Calendar tenancy at root also holds personal events. It cannot establish a Space-only list.
    if ((recipe.id === 'local-pulse' || recipe.id === 'host-moments') &&
        (space.type === 'root' || space.visibility !== 'network')) {
      return { ok: false, error: 'This review needs a public calendar for one Space.' }
    }

    const now = Date.now()
    const at = (days: number) => new Date(now + days * DAY).toISOString()
    const campaigns = () => db.from('campaigns').select('id', HEAD).eq('space_id', spaceId)
    switch (recipe.id) {
      case 'today': {
        const tasks = () => db.from('crm_tasks').select('id', HEAD).eq('space_id', spaceId).in('status', OPEN_TASK_STATUSES)
        const [late, due, failed] = await Promise.all([
          count(tasks().lt('due_at', at(0))),
          count(tasks().gte('due_at', at(0)).lt('due_at', at(1))),
          count(campaigns().eq('status', 'failed')),
        ])
        return done(
          'Overdue open tasks: ' + late + '. Due in the next 24 hours: ' + due + '.',
          'Campaigns marked failed: ' + failed + '.',
          late ? 'Start with the oldest overdue task. Close it or set a new deadline.'
            : failed ? 'Check delivery history before considering a retry.'
              : due ? 'Review the next deadline and confirm who owns it.' : 'No deadlines or delivery failures surfaced in these checks.',
        )
      }
      case 'email-queue': {
        const [drafts, scheduled, failed] = await Promise.all([
          count(campaigns().eq('status', 'draft')),
          count(campaigns().eq('status', 'scheduled').gte('scheduled_for', at(0)).lt('scheduled_for', at(1))),
          count(campaigns().eq('status', 'failed')),
        ])
        return done(
          'Draft campaigns: ' + drafts + '. Scheduled in the next 24 hours: ' + scheduled + '. Marked failed: ' + failed + '.',
          failed ? 'Check delivery history for partial sends before retrying.' : 'Review the next scheduled campaign or draft.',
          'Check consent, exclusions, links and the unsubscribe option before approving a campaign.',
        )
      }
      case 'host-moments': {
        const events = () => db.from('events').select('id', HEAD).eq('space_id', spaceId)
          .eq('is_cancelled', false).is('removed_at', null)
        const [fresh, drafts] = await Promise.all([
          count(events().eq('status', 'published').eq('visibility', 'public').gte('published_at', at(-7)).lt('published_at', at(0))),
          count(events().eq('status', 'draft').lt('updated_at', at(-7))),
        ])
        return done(
          'Public events published in the last seven days: ' + fresh + '. Drafts untouched for over a week: ' + drafts + '.',
          fresh ? 'Check the newest event details and prepare a share link for its host.'
            : drafts ? 'Review an older draft with its host and identify the missing step.' : 'No recent launches or older drafts surfaced.',
        )
      }
      case 'local-pulse':
        return done(...await localPulse(db, spaceId, space.type, now))
      case 'local-saturation': {
        const codes = () => db.from('qr_codes').select('id', HEAD).eq('space_id', spaceId).eq('active', true)
        const [enabled, scanned] = await Promise.all([count(codes()), count(codes().gt('scan_count', 0))])
        if (scanned > enabled) throw new Error('QR totals changed')
        return done(
          'Enabled QR codes: ' + enabled + '. With at least one recorded scan: ' + scanned + '.',
          'Lifetime scans do not establish local reach. Check the destination and dates before printing.',
          !enabled ? 'Plan a separate code for each placement.' : scanned < enabled ? 'Test a code with no scans before expanding.' : 'Compare placements before choosing another venue.',
        )
      }
      case 'neighborhood-activation': {
        const follows = (from: number, to: number) => count(db.from('space_follows').select('id', HEAD)
          .eq('space_id', spaceId).gte('created_at', at(from)).lt('created_at', at(to)))
        const [recent, prior] = await Promise.all([follows(-7, 0), follows(-14, -7)])
        return done(
          'Current follows started in the last seven days: ' + recent + '. In the previous seven days: ' + prior + '.',
          'Follows do not establish location or permission to email.',
          recent > prior ? 'Review which public listings changed before repeating a local promotion.' : 'Check the Follow button on mobile and make the next local event easy to find.',
        )
      }
      case 'paid-ads': {
        if (space.visibility !== 'network') return { ok: false, error: 'A public Space profile is required to review a landing page.' }
        const evidence = await getSpaceProfileEvidence(spaceId, 14)
        const views = known(evidence.profileViews)
        const clicks = known(evidence.ctaClicks)
        return done(
          'Space profile activity over 14 days, all sources: ' + views + ' recorded views and ' + clicks + ' main button clicks.',
          'Ad costs and attributed conversions are unavailable here.',
          !views ? 'Verify page tracking before budgeting for ads.' : !clicks ? 'Check the main button and click tracking on mobile.' : 'Test the destination and verify conversion tracking in the ad account.',
        )
      }
      case 'site-improvement': {
        let published: number, titles: number, descriptions: number
        const activeSite = site?.data
        if (activeSite?.websitePublished === true) {
          if (activeSite.wornTheme === 'daniel-tyack') {
            const { mayWearTheme, readSitePageStyle } = await import('@/lib/theme/site-style')
            if (!mayWearTheme('daniel-tyack', activeSite.slug)) return { ok: false, error: 'The active site theme could not be verified.' }
            const { DANIEL_TYACK_PAGES, danielTyackMeta } = await import('@/components/sites/daniel-tyack-pages')
            const style = { siteStyle: { theme: activeSite.wornTheme, pages: activeSite.pageThemes } }
            const meta = DANIEL_TYACK_PAGES.filter(slug => readSitePageStyle(style, slug).theme === activeSite.wornTheme).map(danielTyackMeta)
            if (!meta.length) return { ok: false, error: 'No published theme pages could be verified.' }
            const emptyTitles = meta.filter(page => !page.title.trim()).length
            const emptyDescriptions = meta.filter(page => !page.description.trim()).length
            return done(
              'Theme pages: ' + meta.length + '. Empty search titles: ' + emptyTitles + '. Empty search descriptions: ' + emptyDescriptions + '.',
              'This checks the active theme’s built-in pages. Check other pages separately.',
              emptyTitles || emptyDescriptions ? 'Review the missing search fields.' : 'Check the main links on mobile.',
            )
          }
          const { publishedWebsiteSnapshot } = await import('@/lib/sites/editor/state')
          const website = publishedWebsiteSnapshot({
            websiteEditor: { published: activeSite.published }, siteStyle: { theme: activeSite.wornTheme },
            megaTheme: { theme: activeSite.mega }, theme: activeSite.theme,
          })
          if (!website) return { ok: false, error: 'No published website pages could be verified for the active theme.' }
          published = website.pages.length
          titles = website.pages.filter(page => !page.seo.title.trim()).length
          descriptions = website.pages.filter(page => !page.seo.description.trim()).length
        } else {
          const pages = () => db.from('pages').select('id', HEAD).eq('space_id', spaceId).not('published_data', 'is', null)
          ;[published, titles, descriptions] = await Promise.all([
            count(pages()), count(pages().or('seo_title.is.null,seo_title.eq.""')),
            count(pages().or('seo_description.is.null,seo_description.eq.""')),
          ])
        }
        if (!published) return { ok: false, error: 'No published page editor records are available for this Space.' }
        if (titles > published || descriptions > published) throw new Error('Page totals changed')
        return done(
          'Editor pages with a published version: ' + published + '. Empty search titles: ' + titles + '. Empty search descriptions: ' + descriptions + '.',
          titles ? 'Start with a specific title on each page.' : descriptions ? 'Summarize what a visitor can do on each page.' : 'Check for duplicate titles and test the main links on mobile.',
          'Check the public pages too. Search previews can use fallback text.',
        )
      }
    }
  } catch {
    return { ok: false, error: recipe.source + ' could not be verified. Try again later.' }
  }
}
