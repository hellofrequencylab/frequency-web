// The themes the block audit renders (LIVE-3098). Read from the registries, never a hand list: every site theme the renderer
// knows (SITE_THEME_DEFS), its editor id (EDITOR_THEME_OF) and the skin sheet the live site sends for it (SITE_SKIN_NAMES, the
// same table components/sites/site-skin-css.ts and the editor canvas read). Before this the audit hard-coded nine skins and
// never saw New World, Services, CyberWitch, Mindless, Honey or Aiden Tyack. PURE.
import { SITE_THEME_DEFS, isPrivateTheme, type SiteThemeId } from '@/lib/theme/site-style'
import { EDITOR_THEME_OF } from '@/lib/sites/site-render-style'
import type { WebsiteTheme } from '@/lib/sites/editor/state'

interface AuditTheme {
  /** The site theme id (the one saved on a Space). */
  id: SiteThemeId
  /** The editor's id: `data-website-theme` and the websiteThemeVars key. */
  ed: WebsiteTheme
  /** The public skin the site root wears (`data-house-theme`), null for Frequency and private editor-only themes. */
  skin: string | null
  /** The register a two-register theme opens on (`data-th`), as SiteChrome writes it. */
  register: 'night' | 'day' | null
  /** Whether owners can pick it (false for the private themes drawn for one site). */
  offered: boolean
}

/** The public skin name site-page.tsx gives each theme. Private preview themes never use a public skin sheet. */
const skinOf = (id: SiteThemeId): string | null =>
  id === 'frequency' || isPrivateTheme(id) ? null : id === 'bold' ? 'menswork' : id

const registerOf = (id: SiteThemeId): AuditTheme['register'] =>
  id === 'new-world' || id === 'services' || id === 'mindless' || id === 'hearts-on-fire' || id === 'alloy' ? 'night' : id === 'aiden-tyack' || id === 'craftsman' || id === 'jack-up-the-vibe' || id === 'travel' || id === 'meld' || id === 'cowork' || id === 'celestial-table' || id === 'shear' || id === 'boutique' || id === 'celestial' ? 'day' : null

export const AUDIT_THEMES: readonly AuditTheme[] = SITE_THEME_DEFS.map((t) => ({
  id: t.id,
  ed: EDITOR_THEME_OF[t.id],
  skin: skinOf(t.id),
  register: registerOf(t.id),
  offered: !isPrivateTheme(t.id),
}))
