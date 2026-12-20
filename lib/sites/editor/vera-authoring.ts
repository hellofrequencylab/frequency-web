// Private to the local authoring form. An AI proposal never enters this path.
export type AuthorWords = { title: string; lead: string; story: string; invite: string; button: string; page: string }
export const AUTHOR_LAYOUTS = { theme: 'Follow theme', quiet: 'Centered', bold: 'Bold' }
type Layout = keyof typeof AUTHOR_LAYOUTS
type Section = { role: 'hero' | 'statement' | 'story' | 'cta'; props: Record<string, unknown> }
type Outline = { sections: Section[] } | { error: string }

export function outlineFromWords(words: AuthorWords, layout: Layout, options: { first: boolean; destinations: string[] }): Outline {
  const { title, lead, story, invite, button, page } = words
  if (!title.trim() || title.length > 120) return { error: 'Give the opening a heading of up to 120 characters.' }
  if (lead.length > 280) return { error: 'Keep the introduction to 280 characters.' }
  const lines = story.split(/\r?\n/).filter(line => line.trim())
  if (lines.length > 5 || lines.some(line => line.length > 320)) return { error: 'Use up to five paragraphs, each on one line with at most 320 characters.' }
  if (invite.length > 120) return { error: 'Keep your closing line to 120 characters.' }
  if (button.trim() || page) {
    if (!button.trim() || button.length > 60 || !invite.trim()) return { error: 'Add a closing line and button text, or clear the button and destination.' }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page) || !options.destinations.includes(page)) return { error: 'Choose another page on this site for the button.' }
  }
  const pick = (quiet: string, bold: string) => layout === 'theme' ? {} : { variant: layout === 'quiet' ? quiet : bold, variantSet: true }
  const sections: Section[] = [
    options.first
      ? { role: 'hero', props: { title, lead, ...pick('center', 'glow') } }
      : { role: 'statement', props: { title, lead, ...pick('pull', 'band') } },
  ]
  if (lines.length) sections.push({ role: 'story', props: { items: lines.map(text => ({ text })), ...pick('center', 'split') } })
  if (invite.trim()) sections.push({ role: 'cta', props: {
    title: invite, ...pick('center', 'band'),
    ...(page ? { primaryLabel: button, primaryHref: page === 'home' ? '~/' : '~/' + page } : {}),
  } })
  return { sections }
}
