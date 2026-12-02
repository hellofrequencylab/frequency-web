#!/usr/bin/env node
// SCAN-1445: a Space's Email is ONE page with three tabs (Campaigns, Design, Style). Fails when one of the
// three email pages stops rendering the shared tab strip, when a page goes back to its own title, or when
// a tab's address changes (saved links must keep opening the same view).
import { readFileSync } from 'node:fs'

const fails = []
const tabs = readFileSync('components/spaces/email/space-email-tabs.tsx', 'utf8')
for (const [path, label] of [['/settings/email`', 'Campaigns'], ['/marketing`', 'Design'], ['/settings/email-style`', 'Style']]) {
  if (!new RegExp(`\\$\\{base\\}${path.replace(/[/`-]/g, (c) => '\\' + c)}, label: '${label}'`).test(tabs)) fails.push(`the ${label} tab does not point at ${path.slice(0, -1)}`)
}
for (const page of ['settings/email', 'marketing', 'settings/email-style']) {
  const src = readFileSync(`app/(main)/spaces/[slug]/${page}/page.tsx`, 'utf8')
  if (!/<SpaceEmailTabs slug=/.test(src)) fails.push(`${page} does not render the Email tabs`)
  if (!/title: 'Email',/.test(src)) fails.push(`${page} has its own browser title, want Email`)
  if (/title="(Marketing|Email style|Email design)"/.test(src)) fails.push(`${page} still heads the page with its old name`)
}

if (fails.length) {
  console.error('SCAN-1445 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1445 ok: Email is one page with Campaigns, Design and Style tabs')
