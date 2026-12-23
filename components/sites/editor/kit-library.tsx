'use client'

import { useState } from 'react'
import { ALLOY_KIT_INDEX, BOUTIQUE_KIT_INDEX, CELESTIAL_KIT_INDEX, COWORK_KIT_INDEX, CRAFTSMAN_KIT_INDEX, CYBERWITCH_KIT_INDEX, DESIGNER_PROFILE_KIT_INDEX, KIT_INDEX, MINDLESS_KIT_INDEX, NETWORK_KIT_PROFILE_KIT_INDEX, NEW_WORLD_KIT_INDEX, SERVICES_KIT_INDEX, TEMPLE_KIT_PROFILE_KIT_INDEX, TRAVEL_KIT_INDEX } from '@/lib/sites/kits/registry'
import { FREE_HUMAN_PROFILE_KIT_INDEX } from '@/lib/sites/kits/free-human-profile-index'
import type { KitChanges } from '@/lib/sites/kits/apply'
import type { KitApplyMode, KitNiche, SiteKit } from '@/lib/sites/kits/types'
import { k } from './skin'

const NOT_LOADED = 'That kit could not be loaded. Check your connection and try again.'
const MODES: { mode: KitApplyMode; label: string; help: string }[] = [
  { mode: 'add', label: 'Add its pages', help: 'Keeps every page you have and adds the kit’s pages next to them.' },
  { mode: 'replace', label: 'Replace my pages', help: 'Swaps all your pages for the kit’s. You can undo this.' },
  { mode: 'theme', label: 'Look only', help: 'Takes the kit’s theme and leaves your pages alone.' },
]

/** The starter kits offered for a theme (every kit when none is named). The earlier Temple's kits (Royal Temple's) are
 *  offered nowhere, so they never list; the Temple Theme Kit lists its thirteen. The kit for the door this Space came in
 *  through (its saved niche) leads the list; the rest keep their order. */
// The themes whose kits live in their own index rather than KIT_INDEX. New World (the default look), Services, CyberWitch,
// Mindless and Honey (FreeHuman) had loaders for every kit but were never listed here, so their Theme tab showed no starter
// kits at all (LIVE-3436).
type KitRow = { id: string; niche: KitNiche; theme: SiteKit['theme']; label: string; description: string }
const OWN_INDEX: Partial<Record<string, readonly KitRow[]>> = {
  Designer: [...KIT_INDEX, ...DESIGNER_PROFILE_KIT_INDEX],
  NetworkKit: NETWORK_KIT_PROFILE_KIT_INDEX,
  TempleKit: TEMPLE_KIT_PROFILE_KIT_INDEX,
  NewWorld: NEW_WORLD_KIT_INDEX as readonly KitRow[],
  Services: SERVICES_KIT_INDEX,
  CyberWitch: CYBERWITCH_KIT_INDEX as readonly KitRow[],
  Mindless: MINDLESS_KIT_INDEX as readonly KitRow[],
  FreeHuman: FREE_HUMAN_PROFILE_KIT_INDEX,
  CoWork: COWORK_KIT_INDEX,
  Celestial: CELESTIAL_KIT_INDEX,
  Craftsman: CRAFTSMAN_KIT_INDEX,
  Alloy: ALLOY_KIT_INDEX,
  Boutique: BOUTIQUE_KIT_INDEX,
}

export function starterKits(theme?: SiteKit['theme'], suggestedNiche?: KitNiche | null) {
  return (theme === 'Travel' ? TRAVEL_KIT_INDEX : ((theme && OWN_INDEX[theme]) || KIT_INDEX)).filter((kit) => (!theme || kit.theme === theme) && kit.theme !== 'Temple').sort((a, b) => Number(b.niche === suggestedNiche) - Number(a.niche === suggestedNiche))
}

/** The Theme tab's starter kits. A kit is a starting point written into the draft once: it is one undo step,
 *  its words are placeholders, and nothing reaches the live site until the owner publishes. */
export function KitLibrary({ onApply, onPreview, suggestedNiche, theme }: { theme?: SiteKit['theme']; onApply: (id: string, mode: KitApplyMode) => Promise<string>; onPreview?: (id: string) => Promise<KitChanges | string>; suggestedNiche?: KitNiche | null }) {
  const [open, setOpen] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [changes, setChanges] = useState<KitChanges | string | null>(null)

  async function look(id: string) { setChanges(onPreview ? await onPreview(id).catch(() => NOT_LOADED) : null) }
  const list = (pages: string[] | string) => typeof pages === 'string' ? pages : pages.join(', ')

  async function run(id: string, mode: KitApplyMode) {
    if (mode === 'replace' && !confirm) { setConfirm(true); return }
    setBusy(true)
    setMessage(await onApply(id, mode).catch(() => NOT_LOADED))
    setBusy(false); setConfirm(false); setOpen(null); setChanges(null)
  }

  const kits = starterKits(theme, suggestedNiche)

  if (!kits.length) return null
  return <>
    <div className={k('we-caption')}>Starter kits</div>
    <p className={k('we-note')}>A kit gives you pages with sample words to rewrite. Nothing goes live until you publish, and undo takes it back.</p>
    {kits.map((kit) => <div key={kit.id}>
      <button type="button" className={k('we-row')} aria-expanded={open === kit.id} onClick={() => { setOpen(open === kit.id ? null : kit.id); setConfirm(false); setChanges(null) }}><span>{kit.label}{kit.niche === suggestedNiche && <em> · Suggested for your Space</em>}<small>{kit.description}</small></span></button>
      {open === kit.id && onPreview && <button type="button" className={k('we-action secondary')} onClick={() => void look(kit.id)}>See what changes</button>}
      {open === kit.id && changes && (typeof changes === 'string' ? <p className={k('we-note')}>{changes}</p> : <div className={k('we-note')}>
        <p><strong>Now:</strong> {list(changes.now)}</p>
        <p><strong>Add its pages:</strong> {list(changes.add)}</p>
        <p><strong>Replace my pages:</strong> {list(changes.replace)}</p>
        <p><strong>Theme:</strong> {changes.theme}. Look only keeps your pages and takes this theme.</p>
      </div>)}
      {open === kit.id && <div className={k('we-actions')}>
        {MODES.map(({ mode, label, help }) => <button type="button" key={mode} className={k('we-action secondary')} disabled={busy} title={help} onClick={() => void run(kit.id, mode)}>{mode === 'replace' && confirm ? 'Yes, replace my pages' : label}</button>)}
      </div>}
    </div>)}
    {message && <p role="status" className={k('we-note')}>{message}</p>}
  </>
}
