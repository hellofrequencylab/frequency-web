import type { WebsiteVeraChange } from './vera-layout'

// Only the validator's fixed findings and verified section names go back into
// the second pass. Never echo untrusted model prose or rejected fields.
const ACTIONS = new Set(['RoleBooking', 'RoleContact', 'RoleCta', 'RoleMembership', 'RoleLetter', 'RoleShop', 'RoleGatherings', 'Contact', 'CallToAction', 'SpaceBooking'])
const HEROES = new Set(['Hero', 'PhotoHero', 'RoleHero'])

export function reviewPagePlan(plan: { changes: WebsiteVeraChange[]; refused: string[] }, offered: readonly string[]): string[] {
  const findings = new Set<string>()
  if (plan.refused.length) findings.add('Use only the offered sections, without copy or extra fields.')
  let hero = false
  let action = false
  for (const [index, change] of plan.changes.entries()) {
    if (change.kind !== 'add' || !offered.includes(change.blockType)) {
      findings.add('A new page takes additions only. Leave site settings alone.')
      continue
    }
    if (change.toPosition !== index + 1) findings.add('List the sections in reading order, starting at position 1.')
    if (HEROES.has(change.blockType)) {
      if (hero || index !== 0) findings.add('Use at most one opening hero, in the first position.')
      hero = true
    }
    if (ACTIONS.has(change.blockType)) action = true
  }
  if (plan.changes.length >= 3 && offered.some(type => ACTIONS.has(type)) && !action) {
    findings.add('Include one clear next step from the available sections, such as contact or booking.')
  }
  return [...findings]
}
