import { notFound } from 'next/navigation'
import { newWorldBlocks } from '@/components/page-editor/blocks/new-world'
import { NEW_WORLD_FONT_CLASS } from '@/components/sites/new-world-fonts'
import { SiteChrome } from '@/components/sites/site-chrome'
import { SiteDesignReset } from '@/components/sites/site-design-reset'
import { WebsiteDocument } from '@/components/sites/website-document'
import { AccentScope } from '@/components/spaces/accent-scope'
import type { Config } from '@/lib/page-editor/types'
import { websiteThemeVars, WEBSITE_TOKEN_CSS } from '@/lib/sites/editor/theme'
import { readWebThemeSegment, webThemeFrame, type WebThemeFrame } from '@/lib/sites/new-world-web-theme'
import { requireAdmin } from '@/lib/admin/guard'
import { mensworkSeason } from '@/lib/theme/menswork'
import { newWorldAccentVars } from '@/lib/theme/new-world'

// THE WEB THEME FRAME (BLD-214E). One New World website page as a published Space website draws it (components/sites/site-page.tsx):
// the root put back on DAWN (app/sites/[slug]/layout.tsx), the accent scope, the website token sheet, the real site chrome with the New World skin and its dials on the root, and the page doc
// through WebsiteDocument. The only config it carries is New World's own block family, so this route does not pull every theme's
// blocks. No Space and no Supabase: every list shows the rows the kit wrote, as a new Space's site does before its own data lands.

const CONFIG: Config = { components: newWorldBlocks }
const LIVE = { events: [], circles: [], journeys: [] }

export const newWorldBlockDefaults = (type: string) => newWorldBlocks[type]?.defaultProps as Record<string, unknown> | undefined

export function NewWorldWebThemeFrame({ frame }: { frame: WebThemeFrame }) {
  return (
    <AccentScope vars={newWorldAccentVars(frame.accent)}>
      <SiteDesignReset />
      <div data-website-theme="NewWorld" style={websiteThemeVars('NewWorld', frame.accent)} className={NEW_WORLD_FONT_CLASS}>
        <style>{WEBSITE_TOKEN_CSS}</style>
        <SiteChrome
          brandName={frame.name}
          homeHref={frame.homeHref}
          links={frame.nav}
          cta={frame.cta}
          themeFonts
          skin={frame.skin}
          tagline={frame.tagline}
          showBrandFooter={frame.fullFooter}
          look={frame.look}
        >
          <WebsiteDocument doc={frame.page.doc} theme="NewWorld" config={CONFIG} metadata={{}} live={LIVE} links={frame.links} origin={frame.links.origin} title={frame.page.label} />
        </SiteChrome>
      </div>
    </AccentScope>
  )
}

/** The frame route's whole body: staff only, and a 404 for a state the screen never writes or a page the kit does not ship. */
export async function NewWorldWebThemeFramePage({ segment, page }: { segment: string; page: string }) {
  await requireAdmin('janitor')
  const state = readWebThemeSegment(segment)
  const frame = state ? webThemeFrame(state, page, newWorldBlockDefaults, mensworkSeason(new Date())) : null
  if (!frame) notFound()
  return <NewWorldWebThemeFrame frame={frame} />
}
