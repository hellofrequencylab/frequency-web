// TEAM ONBOARDING, the task list: every task of every track, in order (plan: "The onboarding index").
//
// FACTS HERE, WORDS IN THE JOURNEY. This file holds what the code needs to know about a task: its key, the
// feature it teaches, the real screen it tours and how it is checked off. scripts/sync-team-onboarding.mts
// writes those facts onto each lesson's settings.onboarding by key. The lesson's words are edited in the
// Journey editor and the sync never overwrites them, so the title and build line below are only the starter
// text a lesson is created with.
//
// TOUR LINKS ARE REAL ROUTES. Every tourHref resolves to a page under app/ (tasks.test.ts walks the tree).
// '' means the task has no screen of its own: a primer, an outside tool, or a control that lives in a menu
// rather than at an address. {sandbox} is the person's sandbox Space slug and {handle} their own handle; the
// task card fills both. Never point a tour at a /q or /s short link: opening one logs a scan.
//
// Type-only import on purpose: the sync script runs this file under node's type stripping, where the "@/"
// alias does not resolve, so nothing here may import a value.

import type { TaskDef, TrackSlug } from './contract'
import type { TaskSettings } from './lesson-task'

type Check = TaskDef['check']

const TRACK_BY_CODE: Record<string, TrackSlug> = {
  A: 'team-a-welcome',
  B: 'team-b-member',
  C: 'team-c-space',
  L1: 'team-l1-hosting',
  L2: 'team-l2-programs',
  L3: 'team-l3-sales',
  L4: 'team-l4-email',
  L5: 'team-l5-growth',
  L6: 'team-l6-money',
  L7: 'team-l7-support',
  L8: 'team-l8-platform',
  L9: 'team-l9-janitor',
}

/** The day the tour links below were last resolved against the app tree. */
const VERIFIED_ON = '2026-12-14'

/** 'C5' -> 'C', 'L3.12' -> 'L3'. */
function trackCode(key: string): string {
  return key.includes('.') ? key.slice(0, key.indexOf('.')) : key.slice(0, 1)
}

function t(
  key: string,
  title: string,
  feature: string,
  tourHref: string,
  build: string,
  check: Check,
  more: { play?: string; sandboxHref?: string } = {},
): TaskDef {
  return {
    key,
    track: TRACK_BY_CODE[trackCode(key)],
    title,
    feature,
    tourHref,
    ...(more.sandboxHref ? { sandboxHref: more.sandboxHref } : {}),
    build,
    ...(more.play ? { play: more.play } : {}),
    check,
    ...(check === 'auto' ? { proof: key } : {}),
    version: 1,
    verifiedOn: VERIFIED_ON,
  }
}

// The sandbox Space's own screens, by settings folder or console page.
const sb = (path = '') => `/spaces/{sandbox}${path}`
const set = (folder: string) => sb(`/settings/${folder}`)

export const TASKS: readonly TaskDef[] = [
  // ── Track A. Welcome and how we work ─────────────────────────────────────────────────────────────────────
  t('A1', 'Fill in your team profile', 'route:/team', '/team', 'Answer the six questions.', 'auto', { play: 'Add birth details if you want your reading.' }),
  t('A2', 'Why Frequency exists', 'route:/build', '/build/vision', 'Read Vision and Governance in the library.', 'self', { play: 'Write one line on why you joined.' }),
  t('A3', 'Words we use', 'primer:naming-and-voice', '', 'Rewrite a sample sentence in our voice, with no em dashes.', 'self'),
  t('A4', 'Privacy, consent and contact rules', 'primer:privacy-and-consent', '', 'Spot the problem in 4 short cases.', 'self'),
  t('A5', 'Your account and sign-in', 'route:/settings', '/settings#account', 'Sign in with Google and with a code.', 'auto', { play: 'Turn on push.' }),
  t('A6', 'The help center', 'route:/help', '/help', 'Find the article that answers a set question.', 'self', { play: 'Ask the help search the same question.' }),
  t('A7', 'Build your sandbox', 'route:/team/onboarding', '/team/onboarding', 'One tap: "Make my sandbox".', 'auto'),
  t('A8', 'Meet your buddy', 'route:/messages', '/messages', 'Send your buddy a hello and one question.', 'auto'),
  t('A9', 'Where work lives', 'admin:today', '/admin/today', 'Find the to-do assigned to you and finish it.', 'auto'),
  t('A10', 'How a change reaches the site', 'primer:how-a-change-ships', '', 'Report one thing you noticed in your first day.', 'self'),

  // ── Track B. Frequency as a member ───────────────────────────────────────────────────────────────────────
  t('B1', 'Finding your way around', 'route:/feed', '/feed', 'Reach five set screens without search.', 'self'),
  t('B2', 'Search', 'route:/search', '/search', 'Find a Space, an event and a person.', 'self'),
  t('B3', 'Your profile and settings', 'route:/settings/profile', '/settings/profile', 'Add a photo and your home town.', 'auto', { play: 'Set your notification choices.' }),
  t('B4', 'Your personal Spotlight', 'route:/settings/profile/spotlight', '/settings/profile/spotlight', 'Add 3 blocks.', 'auto', { play: 'Share the link with your buddy.' }),
  t('B5', 'Events and RSVP', 'route:/events', '/events', 'RSVP to the sandbox sample event.', 'auto', { sandboxHref: sb('/events'), play: 'Open the month view of the events calendar.' }),
  t('B6', 'Showing up: check-in and "made it"', 'route:/scan', '/scan', 'Check in to the sandbox event with its door code.', 'auto', { sandboxHref: sb('/events') }),
  t('B7', 'Circles', 'route:/circles', '/circles', 'Join the sandbox Circle.', 'auto', { sandboxHref: sb('/circles'), play: 'Post on its board.' }),
  t('B8', 'Journeys as a learner', 'route:/journeys', '/journeys', 'Finish one lesson of the sandbox sample Journey.', 'auto', { sandboxHref: sb('/journeys') }),
  t('B9', 'Practices and the timer', 'route:/practices', '/practices', 'Log one practice with the timer.', 'auto'),
  t('B10', 'The Quest: Gems, Zaps, seasons', 'route:/crew', '/crew', 'Finish one challenge.', 'auto'),
  t('B11', 'Leaderboard and achievements', 'route:/crew/leaderboard', '/crew/leaderboard', 'Find your rank.', 'self', { play: 'Pick one badge to earn next.' }),
  t('B12', 'Messages and rooms', 'route:/messages', '/messages', 'Post in the sandbox Circle room.', 'auto'),
  t('B13', 'Notifications and inbox', 'route:/inbox', '/inbox', 'Clear your inbox.', 'self', { play: 'Mute one kind of notification.' }),
  t('B14', 'Friends and connections', 'route:/friends', '/friends', 'Add your buddy as a friend.', 'auto'),
  t('B15', 'Your codes and Wallet', 'route:/codes', '/codes', 'Add your code to Wallet.', 'self', { play: 'Scan it.' }),
  t('B16', 'Short links', 'primer:short-links', '', 'Open one short link by hand.', 'self', { play: 'Learn why we never test them with scripts: each open logs a scan.' }),
  t('B17', 'Vera', 'primer:vera-chat', '', 'Ask Vera three questions about Frequency.', 'auto'),
  t('B18', 'Discover and the directory', 'route:/discover', '/discover', 'Find three Spaces near you.', 'self'),
  t('B19', 'A Space as a visitor', 'route:/spaces/[slug]', '/spaces/hq', 'Follow hq and read every tab.', 'auto', { play: 'Open its booking page.' }),
  t('B20', 'Crew and membership', 'route:/upgrade', '/upgrade', 'Read the Crew and Founding Year offers. Buy nothing.', 'self'),
  t('B21', 'Safety and reporting', 'route:/help/[category]', '/help/safety', 'Report the seeded test post in the sandbox.', 'auto', { sandboxHref: sb('/discussion') }),
  t('B22', 'Frequency on your phone', 'primer:install-the-app', '', 'Install the app.', 'self', { play: 'Repeat B5 to B7 on your phone.' }),

  // ── Track C. Running a Space (all in the sandbox) ────────────────────────────────────────────────────────
  t('C1', 'The doors into a Space', 'route:/create-a-space', '/create-a-space', 'Walk each door to its last screen: Create a Space, Launch Your Business, Post your event. Publish nothing.', 'self'),
  t('C2', 'The Space console', 'route:/spaces/[slug]/manage', sb('/manage'), 'Find five set screens in the console.', 'self'),
  t('C3', 'Space page and layout', 'route:/spaces/[slug]/manage/layout', sb('/manage/layout'), 'Set the name, tagline, cover and about.', 'auto', { play: 'Ask the Space copilot for a better tagline.' }),
  t('C4', 'Space Spotlight', 'route:/spaces/[slug]/manage/spotlight', sb('/manage/spotlight'), 'Add 3 links.', 'auto', { play: 'View it on your phone.' }),
  t('C5', 'Events and series', 'route:/events/new', '/events/new', 'Make one event with a capacity and one weekly series.', 'auto'),
  t('C6', 'Event day', 'route:/events/[slug]/manage', '/events/mine', 'Check your buddy in by hand.', 'auto', { play: 'Send the follow-up.' }),
  t('C7', 'Poster scan', 'route:/events/scan', '/events/scan', 'Turn a flyer photo into a draft event.', 'auto'),
  t('C8', 'Circles and Hosts', 'route:/spaces/[slug]/manage/circles', sb('/manage/circles'), 'Make a Circle and add your buddy as a Host.', 'auto'),
  t('C9', 'Circle templates and starters', 'route:/circles/templates', '/circles/templates', 'Start a second Circle from a template.', 'auto'),
  t('C10', 'Build a Journey', 'route:/journeys/new', '/journeys/new', 'Add 3 lessons, one check and one practice.', 'auto', { play: 'Publish it to the sandbox only.' }),
  t('C11', 'Practices as an author', 'route:/practices/new', '/practices/new', 'Make one practice with steps and a timer length.', 'auto'),
  t('C12', 'Calendars', 'space:calendar', set('calendar'), 'Add a Pencil and a Plan date.', 'auto', { play: 'Open the calendar feed.' }),
  t('C13', 'Projects, to-dos and Today', 'space:plans', set('plans'), 'Make one project with 3 to-dos.', 'auto', { play: 'Finish one from Today.' }),
  t('C14', 'Contacts', 'route:/spaces/[slug]/crm', sb('/crm'), 'Add 3 contacts by hand.', 'auto', { play: 'Import the 10-row sample file.' }),
  t('C15', 'Email to your people', 'space:email', set('email'), 'Send a campaign to a segment of sandbox contacts. It delivers to you only.', 'auto'),
  t('C16', 'Automations', 'space:automation', set('automation'), 'Turn on the win-back.', 'auto', { play: 'Run it once on a test contact.' }),
  t('C17', 'Bookings and services', 'space:offerings', set('offerings'), 'Make a 30-minute service.', 'auto', { play: 'Book it from the guest view.' }),
  t('C18', 'Getting paid, the tour', 'space:payments', set('payments'), 'Draft a ticket tier, a product and a membership tier. Checkout is off in sandboxes.', 'auto'),
  t('C19', 'Website and themes', 'space:websites', set('websites'), 'Switch the website on and pick a theme.', 'auto', { play: 'Edit the home hero and preview it.' }),
  t('C20', 'Space codes', 'space:qr', set('qr'), 'Make one editable door code.', 'auto', { play: 'Point it at your event.' }),
  t('C21', 'Space team and collaborators', 'space:members', set('members'), 'Give your buddy an editor seat.', 'auto', { play: 'Then remove it.' }),
  t('C22', 'Reach and images', 'space:reach', set('reach'), 'Upload 3 images to the image library.', 'auto', { play: 'Read the Reach receipt for your event.' }),

  // ── L1. Hosting and community ────────────────────────────────────────────────────────────────────────────
  t('L1.1', 'Host Training', 'route:/training', '/training', 'Finish the Host Training steps.', 'auto'),
  t('L1.2', 'The Lead hub', 'route:/lead', '/lead/inbox', 'Answer the seeded question in the sandbox Lead inbox.', 'auto'),
  t('L1.3', 'Circle roles', 'route:/spaces/[slug]/manage/circles', sb('/manage/circles'), 'Give a sandbox contact a co-host role.', 'auto'),
  t('L1.4', 'Run one gathering end to end', 'route:/events/mine', '/events/mine', 'On your sandbox event: a reminder, a check-in, a follow-up and a thank-you post.', 'auto'),
  t('L1.5', 'Dispatches', 'admin:dispatches', '/admin/dispatches', 'Send one Dispatch to your sandbox Circle.', 'auto'),
  t('L1.6', 'Channels and Hubs', 'admin:channels', '/channels', 'Read how Channels hold Program homes.', 'self', { play: 'Follow one.' }),
  t('L1.7', 'Crew tasks', 'admin:crew-tasks', '/admin/crew-tasks', 'Make and complete one Crew task.', 'auto'),
  t('L1.8', 'Moderation queue', 'admin:moderation', '/admin/moderation', 'Resolve the seeded sandbox report.', 'auto'),
  t('L1.9', 'Circles admin', 'admin:circles', '/admin/circles', 'Find a Circle by owner.', 'self', { play: 'Read its health.' }),
  t('L1.10', 'Events admin and import', 'admin:import', '/admin/import', 'Run a dry run of the chat import, then read what the Event Seeder would make.', 'auto'),
  t('L1.11', 'Claimed and unclaimed listings', 'route:/events/claim/[token]', '/admin/events', 'Walk a sandbox listing through claim.', 'auto'),
  t('L1.12', 'Safety at gatherings', 'primer:safety-at-gatherings', '/help/safety', 'Four cases: meeting safely, hosting with kids, incident steps.', 'self'),

  // ── L2. Programs and teaching ────────────────────────────────────────────────────────────────────────────
  t('L2.1', 'House programs', 'admin:program-library', '/admin/program-library', 'Read how the 6 house programs are built: Space, home Circle, Starter, kit, to-do.', 'self'),
  t('L2.2', 'Space Program and Chapters', 'space:program', set('program'), 'Turn on a Program in the sandbox.', 'auto', { play: 'Add one Chapter.' }),
  t('L2.3', 'Journey runs and cohorts', 'route:/spaces/[slug]/manage/circles', sb('/manage/circles'), 'Start a run of your C10 Journey tied to your Circle.', 'auto'),
  t('L2.4', 'Drips and pacing', 'route:/journeys/[slug]/edit', '/journeys/mine', 'Set a 7-day drip on your Journey.', 'auto', { play: 'Preview the schedule.' }),
  t('L2.5', 'Journey library and review', 'route:/journeys/library', '/journeys/library', 'Ask Vera to review your Journey.', 'auto', { play: 'Fix one note.' }),
  t('L2.6', 'Remix rules', 'route:/discover/journeys', '/discover/journeys', 'Remix a public Journey into the sandbox.', 'auto'),
  t('L2.7', 'Practice library and health', 'admin:content-practices-health', '/admin/content/practices/health', 'Find one practice with low health.', 'self', { play: 'Say why.' }),
  t('L2.8', 'Challenges and seasons', 'admin:content-challenges', '/admin/content/challenges', 'With your buddy, add a practice challenge, pause it, then delete it. A new challenge is live to members at once.', 'auto'),
  t('L2.9', 'Tips', 'admin:content-tips', '/admin/content/tips', 'Read how Vera writes tips and who can change them.', 'auto'),
  t('L2.10', 'Training curriculum', 'admin:content-training', '/admin/content/training', 'Read how help article tags build role training.', 'self'),
  t('L2.11', 'Launch School and Creator Lab', 'route:/launch-school', '/launch-school', 'Take Launch 101 lesson 1.', 'auto'),
  t('L2.12', 'Certificates and rewards', 'route:/journeys/mine', '/journeys/mine', 'Finish your sandbox Journey.', 'auto', { play: 'See the certificate.' }),

  // ── L3. Sales and CRM ────────────────────────────────────────────────────────────────────────────────────
  t('L3.1', 'Platform CRM', 'admin:crm-contacts', '/admin/crm/contacts', 'Find a contact by email.', 'self', { play: 'Read its timeline.' }),
  t('L3.2', 'Deals pipeline', 'admin:crm-pipeline', '/admin/crm/pipeline', 'Move a sandbox Deal through every stage.', 'auto'),
  t('L3.3', 'The Deal drawer', 'admin:plans', '/admin/plans', 'Draft a note to a sandbox Deal. Do not send it.', 'auto', { play: 'Try "Write with Vera".' }),
  t('L3.4', 'Client plans', 'route:/admin/crm/pipeline/[id]', '/admin/crm/pipeline', 'Turn the won Deal into a client plan.', 'auto'),
  t('L3.5', 'Conversations inbox', 'admin:crm-conversations', '/admin/crm/conversations', 'Reply to the seeded sandbox thread.', 'auto'),
  t('L3.6', 'Leads and lead doors', 'route:/spaces/[slug]/crm/doors', sb('/crm/doors'), 'Make an intro door.', 'auto', { play: 'Submit it as a guest.' }),
  t('L3.7', 'Segments', 'admin:segments', '/admin/segments', 'Build a segment of sandbox contacts tagged "yoga".', 'auto'),
  t('L3.8', 'Resonance and playbooks', 'admin:crm-intelligence', '/admin/crm/intelligence', 'Read the matches for a sandbox contact.', 'self'),
  t('L3.9', 'Import with AI mapping', 'route:/spaces/[slug]/crm', sb('/crm'), 'Import the messy sample file.', 'auto'),
  t('L3.10', 'Card and poster scan', 'route:/connections', '/connections', 'Scan a business card into sandbox contacts.', 'auto'),
  t('L3.11', 'Walkthroughs', 'route:/walkthrough', sb('/book'), 'Book a slot on your sandbox Book page. The real walkthrough page books a real slot and tells the host.', 'auto', { play: 'Cancel it.' }),
  t('L3.12', 'Find a time', 'route:/find-a-time/[token]', set('calendar'), 'Run a date vote with your buddy.', 'auto'),
  t('L3.13', 'Never contact and consent', 'space:email', set('email'), 'Add a sandbox address to suppression.', 'auto', { play: 'Try to email it.' }),
  t('L3.14', 'Outreach lanes', 'primer:outreach-lanes', '', 'Read who each lane mails and its daily limit.', 'self'),

  // ── L4. Email and automation ─────────────────────────────────────────────────────────────────────────────
  t('L4.1', 'Email Studio', 'admin:crm-marketing', '/admin/crm/marketing', 'Build a sandbox email from a saved section.', 'auto'),
  t('L4.2', 'Sent, Waiting on you, Drafts', 'admin:crm-marketing', '/admin/crm/marketing', 'Find what sent this week.', 'self', { play: 'Find what waits on Daniel.' }),
  t('L4.3', 'Control panel', 'admin:marketing-control-panel', '/admin/marketing/messaging/control-panel', 'Read every line of the ledger and what it guards. Nothing here is a switch.', 'self'),
  t('L4.4', 'Automations', 'admin:marketing-automations', '/admin/marketing/automations', 'Build a 2-step automation on a condition that is never true, then set it to Disabled. Rules here run for the whole platform.', 'auto'),
  t('L4.5', 'Nurture', 'admin:marketing-nurture', '/admin/marketing/nurture', 'Read one nurture path end to end.', 'self'),
  t('L4.6', 'Onboarding sequences', 'route:/onboarding/sequence-preview', '/onboarding/sequence-preview', 'Preview the new-member sequence.', 'self'),
  t('L4.7', 'The email check gate', 'admin:crm-marketing', '/admin/crm/marketing', 'Write an email that fails the check.', 'auto', { play: 'Then fix it.' }),
  t('L4.8', 'Send windows and spacing', 'primer:send-windows-and-spacing', '', 'Five scheduling cases.', 'self'),
  t('L4.9', 'Deliverability', 'admin:marketing-deliverability', '/admin/marketing/deliverability', 'Read the outbox queue here, then the bounce and complaint rates on Marketing.', 'self'),
  t('L4.10', 'Space email style and domain', 'space:email-style', set('email-style'), 'Style the sandbox email.', 'auto', { play: 'Read the domain steps.' }),
  t('L4.11', 'Funnels and splash pages', 'admin:onboarding-sequences', '/admin/growth/funnels', 'Build a practice funnel with a splash page.', 'auto'),
  t('L4.12', 'Unsubscribe and email choices', 'route:/manage-emails', '/manage-emails', 'Unsubscribe a sandbox contact.', 'auto', { play: 'See it stick.' }),

  // ── L5. Growth, codes and numbers ────────────────────────────────────────────────────────────────────────
  t('L5.1', 'QR Studio and scans', 'admin:qr', '/admin/qr', 'Make a sandbox code.', 'auto', { play: 'Read its scans.' }),
  t('L5.2', 'Entry points', 'admin:entry-points', '/admin/entry-points', 'Read where each entry point sends people.', 'self'),
  t('L5.3', 'Short links on frequ.co', 'admin:growth-links', '/admin/growth/links', 'Mint a sandbox short link with UTM tags.', 'auto'),
  t('L5.4', 'Referrals', 'admin:referrals', '/admin/referrals', 'Read how a referral is credited.', 'self'),
  t('L5.5', 'Insights', 'admin:insights', '/admin/insights', 'Answer three set questions from the screens.', 'self'),
  t('L5.6', 'Density', 'admin:keystone-density', '/admin/keystone/density', 'Find the strongest and weakest town.', 'self'),
  t('L5.7', 'Site Watch', 'route:/admin/site-watch', '/admin/site-watch', "Read today's report.", 'self', { play: 'Name the top issue.' }),
  t('L5.8', 'Activity feed', 'admin:activity', '/admin/activity', 'Find the last sale and the last new Space.', 'self'),
  t('L5.9', 'Google Analytics, Ads, Search Console', 'primer:google-read-only-seats', '', 'Read sign-ups by source for last week.', 'self'),
  t('L5.10', 'Clean numbers', 'primer:clean-numbers', '', 'Four cases: staff and sandbox traffic, bot traffic, never script real links.', 'self'),
  t('L5.11', 'Seeders', 'admin:listing-seeder', '/admin/listing-seeder', 'Paste one practice listing and take it as far as In review. Do not publish it. Delete it once the task is checked off.', 'auto'),
  t('L5.12', 'Hubs and Nexuses', 'admin:hubs', '/admin/hubs', 'Read how a Hub groups Circles in a town.', 'self'),
  t('L5.13', 'The growth funnels map', 'route:/admin/growth', '/admin/growth', 'Trace one visitor from ad to RSVP.', 'self'),

  // ── L6. Money and commerce ───────────────────────────────────────────────────────────────────────────────
  t('L6.1', 'Plans and prices', 'admin:pricing', '/pricing', "Name each plan's job and price.", 'self'),
  t('L6.2', 'Founding Year and price lock', 'primer:founding-year-price-lock', '/pricing', 'Five price-lock cases. Only a paid Founding Year locks the price.', 'self'),
  t('L6.3', 'Space billing', 'space:billing', set('billing'), "Read the sandbox's plan and what it would cost.", 'self'),
  t('L6.4', 'Payouts (Stripe Connect)', 'space:payments', set('payments'), 'Read the steps a host takes to get paid.', 'self'),
  t('L6.5', 'Tickets, tiers and refunds', 'route:/events/[slug]/manage', '/events/mine', 'Walk a refund on a past real order, read-only.', 'self'),
  t('L6.6', 'Memberships', 'route:/spaces/[slug]/memberships', '/spaces/hq/memberships', 'Read the tier and benefit setup on a live Space.', 'self'),
  t('L6.7', 'Shop, gift cards, digital delivery', 'space:shop', set('shop'), 'Finish your C18 product with a digital file.', 'auto'),
  t('L6.8', 'Donations and tips', 'space:offerings', set('offerings'), 'Read how a donation is receipted.', 'self'),
  t('L6.9', 'Deposits on bookings', 'space:offerings', set('offerings'), 'Add a deposit to your C17 service.', 'auto'),
  t('L6.10', "Finder's fee", 'primer:finders-fee', '', 'Three fee cases.', 'self'),
  t('L6.11', 'Market back office', 'admin:marketplace', '/admin/marketplace', 'Find the 5 live items.', 'self', { play: 'Find the last order.' }),
  t('L6.12', 'Store, Vault and Gem store', 'admin:store', '/admin/store', 'Read how a Gem reward is stocked.', 'self'),
  t('L6.13', 'Non Profit verification', 'admin:nonprofit-verifications', '/admin/nonprofit-verifications', 'Read the pending queue and what a decision needs.', 'self'),
  t('L6.14', 'Platform payments view', 'admin:payments', '/admin/payments', "Read last month's money in and out.", 'self'),

  // ── L7. Support and trust ────────────────────────────────────────────────────────────────────────────────
  t('L7.1', 'Support tickets', 'admin:support', '/admin/support', 'Answer the seeded sandbox ticket.', 'auto'),
  t('L7.2', 'Help gaps', 'admin:vera-help-gaps', '/admin/vera-ai?tab=help-gaps', 'Pick one gap.', 'self', { play: 'Name the article it needs.' }),
  t('L7.3', 'Writing help', 'primer:writing-help', '/help', 'Draft one help fix as a suggestion.', 'self'),
  t('L7.4', 'Members admin', 'admin:members', '/admin/members', 'Find a member.', 'self', { play: 'Read their Spaces and roles.' }),
  t('L7.5', 'Sign-in help', 'admin:members', '/admin/members', 'Send a magic link to your own sandbox test member.', 'auto'),
  t('L7.6', 'View as', 'primer:view-as', '', 'View the site as a member and as a Host.', 'self'),
  t('L7.7', 'Acting as a member', 'primer:acting-as-a-member', '', 'Four cases on when it is allowed, and the audit trail it leaves.', 'self'),
  t('L7.8', 'Audit log', 'admin:audit', '/admin/audit', 'Find your own last three actions.', 'self'),
  t('L7.9', 'Reports and safety calls', 'admin:moderation', '/admin/moderation', 'Two cases: remove, warn or escalate.', 'self'),
  t('L7.10', 'Partner verification', 'admin:personas', '/admin/personas', 'Read one approval and one rejection.', 'self'),
  t('L7.11', 'Never-contact requests', 'space:email', set('email'), 'Handle a sandbox never-contact request end to end.', 'auto'),

  // ── L8. Platform admin ───────────────────────────────────────────────────────────────────────────────────
  t('L8.1', 'Staff roles and the access grid', 'admin:roles', '/admin/roles', 'Read what each staff role can read and write.', 'self'),
  t('L8.2', 'Menus', 'admin:menu', '/admin/menu', 'Read which items are hidden and why.', 'self'),
  t('L8.3', 'Pages and page layout', 'admin:pages', '/pages', 'Draft a sandbox page in the page editor.', 'auto'),
  t('L8.4', 'Appearance and elements', 'admin:appearance', '/admin/appearance', 'Read the rule: themes style websites only, the core look never changes.', 'self'),
  t('L8.5', 'Themes and theme kits', 'route:/themes', '/themes', 'Preview three themes on your sandbox site.', 'self'),
  t('L8.6', 'Onboarding controls', 'admin:onboarding-controls', '/admin/onboarding-controls', 'Read each switch and who it affects.', 'self'),
  t('L8.7', 'Vera and AI controls', 'admin:vera-ai-controls', '/admin/vera-ai?tab=ai', "Read today's AI spend and the caps.", 'self'),
  t('L8.8', 'Connections', 'primer:outside-services', '', 'Name what breaks if Google, Zoom, Stripe or Resend disconnects.', 'self'),
  t('L8.9', 'Spaces admin', 'admin:spaces', '/admin/spaces', 'Find a Space by owner, plan and status.', 'self'),
  t('L8.10', 'Parked areas and flags', 'admin:marketplace', '/admin/marketplace', 'List what is parked and how it is hidden.', 'self'),
  t('L8.11', 'Library access', 'admin:build-access', '/admin/build-access', 'Give a practice person access, then replace their link.', 'auto', { play: 'Revoke it.' }),
  t('L8.12', 'Platform Today, Activity, Calendar, Plans', 'admin:today', '/admin/today', 'Assign yourself a platform to-do and finish it.', 'auto'),
  t('L8.13', 'The Team page', 'admin:team', '/admin/team', 'Read your own profile and one pair page.', 'self'),
  t('L8.14', 'Library and gamification', 'admin:gamification', '/admin/gamification', 'Read how levels and badges are set.', 'self'),
  t('L8.15', 'How code ships', 'primer:how-code-ships', '', 'Five cases on what may go live and who approves.', 'self'),

  // ── L9. Janitor and governance ───────────────────────────────────────────────────────────────────────────
  t('L9.1', 'Governance and the COO role', 'route:/build/governance', '/build/governance', 'Read decision levels 1 to 3.', 'self'),
  t('L9.2', 'Granting roles', 'admin:roles', '/admin/roles', 'Grant a sandbox role.', 'auto', { play: 'Remove it.' }),
  t('L9.3', 'Assigning onboarding', 'admin:team', '/admin/team', 'Assign a layer to a sandbox teammate.', 'auto', { play: 'Copy the link.' }),
  t('L9.4', 'Reading progress', 'admin:team', '/admin/team', 'Find who is stuck and why.', 'self'),
  t('L9.5', 'Team and HR view', 'admin:team', '/admin/team', 'Write one note on how to support a teammate.', 'auto'),
  t('L9.6', 'Dashboards on Today', 'admin:today', '/admin/today', 'Read each dashboard you can see.', 'self'),
  t('L9.7', 'Money ownership', 'primer:money-ownership', '', 'Read who can move money and how.', 'self'),
  t('L9.8', 'Owner-only actions', 'primer:owner-only-actions', '', 'Six cases: who must say yes for production data, migrations, deletes and outside email.', 'self'),
]

/** What the sync script writes onto a task's lesson (settings.onboarding). Words stay in the lesson itself. */
export function taskSettings(task: TaskDef): TaskSettings {
  return {
    key: task.key,
    feature: task.feature,
    tourHref: task.tourHref,
    ...(task.sandboxHref ? { sandboxHref: task.sandboxHref } : {}),
    ...(task.play ? { play: task.play } : {}),
    check: task.check,
    ...(task.proof ? { proof: task.proof } : {}),
    version: task.version,
  }
}
