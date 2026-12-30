// The plan a visitor asked to have sent to themselves (owner 2026-12-30). One requested email, not a nurture step:
// their own answers, what is still to decide, and one button, Keep building, that opens the app page with the plan
// filled back in. The answers ride in the link's #fragment, which no server, log or analytics tag ever receives, so
// the plan needs no table and the link works in any browser. PURE.

import { emailButton, emailShell, escapeHtml, EMAIL_H1, EMAIL_INK, EMAIL_MUTED, EMAIL_P, EMAIL_RULE, type EmailPayload } from '@/lib/email'
import { SITE_URL } from '@/lib/site'
import { planHref } from './link'
import { answered, planText, readable, starterPlan, type Answers, type StarterAppId } from './plans'

export function buildStarterPlanEmail(input: { to: string; app: StarterAppId; answers: Answers; pagePath: string; appName: string }): EmailPayload {
  const plan = starterPlan(input.app)
  const href = planHref(input.pagePath, input.answers, SITE_URL)
  const done = plan.prompts.filter((p) => answered(p, input.answers))
  const open = plan.prompts.filter((p) => !answered(p, input.answers))
  const subject = `Your ${plan.title.toLowerCase()} for ${input.appName}`
  const heading = `Your ${plan.title.toLowerCase()} is saved.`
  const lead = open.length
    ? `Here is what you have so far. ${open.length === 1 ? 'One thing is' : `${open.length} things are`} still to decide, and you can pick up right where you left off.`
    : 'Here is your whole plan. When you are ready, the button below turns it into the real thing.'
  const why = `You got this one email because this address asked for a copy of a ${plan.title.toLowerCase()} on Frequency. If that was not you, you can ignore it.`
  const row = (label: string, value: string) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid ${EMAIL_RULE};"><div style="font-size:13px;line-height:1.4;color:${EMAIL_MUTED};">${escapeHtml(label)}</div><div style="font-size:16px;line-height:1.5;color:${EMAIL_INK};white-space:pre-line;">${escapeHtml(value)}</div></td></tr>`
  const table = done.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 24px;">${done.map((p) => row(p.label, readable(p, input.answers[p.key]))).join('')}</table>`
    : ''
  const still = open.length
    ? `<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};"><strong>Still to decide</strong><br>${open.map((p) => escapeHtml(p.label)).join('<br>')}</p>`
    : ''
  return {
    to: input.to,
    subject,
    html: emailShell(
      [
        `<h1 data-fq="fq-h1" style="${EMAIL_H1}">${escapeHtml(heading)}</h1>`,
        `<p data-fq="fq-p" style="${EMAIL_P}color:${EMAIL_INK};">${escapeHtml(lead)}</p>`,
        table,
        still,
        emailButton(escapeHtml(plan.keepBuilding), escapeHtml(href)),
      ].join('\n'),
      { text: escapeHtml(why), unsubscribe: false },
      { title: subject, preheader: open.length ? `${done.length} of ${plan.prompts.length} done. Pick up where you left off.` : 'Your whole plan, ready to build.' },
    ),
    text: [heading, '', lead, '', planText(input.app, input.answers), '', `${plan.keepBuilding}: ${href}`, '', why].join('\n'),
  }
}
