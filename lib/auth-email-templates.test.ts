import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { authEmailTemplates } from './auth-email-templates'

// SCAN-1372: supabase/templates/*.html are this module's output, checked in so the first email anyone gets
// can be reviewed. Rebuild them with `WRITE_AUTH_TEMPLATES=1 pnpm exec vitest run lib/auth-email-templates.test.ts`.
const dir = 'supabase/templates'

describe('the Supabase auth email templates', () => {
  const templates = authEmailTemplates()

  if (process.env.WRITE_AUTH_TEMPLATES === '1') for (const t of templates) writeFileSync(`${dir}/${t.file}`, t.html)

  it.each(templates.map((t) => [t.file, t] as const))('%s matches its checked-in file', (_file, t) => {
    expect(existsSync(`${dir}/${t.file}`)).toBe(true)
    expect(readFileSync(`${dir}/${t.file}`, 'utf8')).toBe(t.html)
  })

  it('every template carries the confirmation link and follows the copy rules', () => {
    for (const t of templates) {
      expect(t.html).toContain('{{ .ConfirmationURL }}')
      expect(`${t.subject} ${t.html}`).not.toMatch(/—/) // no em dash in brand copy
      expect(t.html).not.toMatch(/unsubscribe/i) // transactional: nothing to unsubscribe from
    }
  })

  it('config.toml points each auth email at its file, with the same subject', () => {
    const toml = readFileSync('supabase/config.toml', 'utf8')
    for (const t of templates) {
      expect(toml).toContain(`content_path = "./supabase/templates/${t.file}"`)
      expect(toml).toContain(`subject = "${t.subject}"`)
    }
  })
})
