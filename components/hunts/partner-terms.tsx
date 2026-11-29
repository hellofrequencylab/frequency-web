import { HelpMarkdown } from '@/components/help/help-markdown'
import { PARTNER_TERMS_BODY } from '@/lib/hunts/partner-terms-text'

/**
 * The full partner terms, shown to the named steward before they accept (FH-029T). Server-rendered.
 * The text is pinned to docs/hunts/PARTNER-AGREEMENT.md by lib/hunts/partner-terms-text.test.ts.
 */
export function PartnerTerms({ version }: { version: string | null }) {
  return (
    <section aria-labelledby="partner-terms-heading" className="space-y-2 rounded-card border border-border bg-surface p-4">
      <h3 id="partner-terms-heading" className="text-body font-medium">The partner terms</h3>
      <p className="text-body-sm text-muted">
        Read these before you accept. They are the terms your venue agrees to for this Hunt.
        {version ? ` Version ${version.slice(0, 12)}.` : ''}
      </p>
      <HelpMarkdown>{PARTNER_TERMS_BODY}</HelpMarkdown>
    </section>
  )
}
