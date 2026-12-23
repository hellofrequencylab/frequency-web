commit 7276ffac7b3003874bfa140f9e7e75835017b9a2
Author: Daniel Tyack <danieltyack@gmail.com>
Date:   Wed Dec 23 02:44:55 2026 -0800

    Take a design switch back out of the shared page heading, and correct search patterns in my ledger rows (SCAN-1127, LIVE-954)
    
    Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

diff --git a/app/(main)/spaces/[slug]/network/page.tsx b/app/(main)/spaces/[slug]/network/page.tsx
index 4d53f7b65..f0083ba4c 100644
--- a/app/(main)/spaces/[slug]/network/page.tsx
+++ b/app/(main)/spaces/[slug]/network/page.tsx
@@ -57,7 +57,7 @@ export default async function CollectiveNetworkPage({ params }: { params: Promis
   const chapters = isNetworkPlan(parent.plan) && caller?.id ? await networkToolsAccess(parent.id, caller.id) : null
   // A Network's member Spaces are its chapters (NAMING: a Network is one owner running chapters); a
   // Collective's are member Spaces. The tab keeps its name, the words on the page follow the plan.
-  const noun = isNetworkPlan(parent.plan) ? { one: 'chapter', plural: 'Chapters', description: 'Chapters and their events, together.', empty: 'Chapters appear here when they are ready to welcome visitors.' }
+  const noun = isNetworkPlan(parent.plan) ? { plural: 'Chapters', one: 'chapter', description: 'Chapters and their events, together.', empty: 'Chapters appear here when they are ready to welcome visitors.' }
     : { one: 'member Space', plural: 'Member Spaces', description: 'Member Spaces and their events, together.', empty: 'Member Spaces appear here when they are ready to welcome visitors.' }
   const management = chapters
     ? (
diff --git a/components/templates/page-heading.tsx b/components/templates/page-heading.tsx
index add20b778..263f0d39f 100644
--- a/components/templates/page-heading.tsx
+++ b/components/templates/page-heading.tsx
@@ -8,7 +8,6 @@
 import Link from 'next/link'
 import { ChevronLeft } from 'lucide-react'
 import { PageAdminBar } from '@/components/layout/page-admin-bar'
-import { SITE_DESIGN } from '@/lib/theme/design'
 import { accentTitle } from './accent-title'
 
 export { accentTitle }
@@ -18,8 +17,6 @@ export { accentTitle }
 // the right and wrapping under on a phone. The design draws no rule under a head. The operator Settings
 // control sits with the actions, so a page never opens with an empty row holding one small link. A page that
 // passes `headingLead` keeps the row, because its own line fills it.
-const CONTROL_IN_HEAD = SITE_DESIGN === 'frequency'
-
 export function PageHeading({
   eyebrow,
   title,
@@ -72,7 +69,7 @@ export function PageHeading({
    *  wizards included, so every member page's title reads as one design. A client's own site passes false. */
   accent?: boolean
 }) {
-  const inHead = adminBar && CONTROL_IN_HEAD && !headingLead
+  const inHead = adminBar && !headingLead
   return (
     <>
       <div className="head" data-visual-mask={visualMask}>
diff --git a/docs/ledger/rows/LIVE-4701.json b/docs/ledger/rows/LIVE-4701.json
index 6c2194a5c..6a9ad1832 100644
--- a/docs/ledger/rows/LIVE-4701.json
+++ b/docs/ledger/rows/LIVE-4701.json
@@ -11,8 +11,8 @@
     },
     "detail": "The page drew the Classifieds, Housing, Market row a second time under its title, because the shared row above every marketplace page already shows it. The page now leaves its own row out and gains a link back to Housing.",
     "verify": {
-        "kind": "grep-present",
-        "pattern": "SITE_DESIGN === 'frequency' ? undefined",
+        "kind": "grep-absent",
+        "pattern": "MarketplaceFacets",
         "paths": [
             "app/(main)/(marketplace)/housing/roommates/page.tsx"
         ],
diff --git a/docs/ledger/rows/LIVE-4703.json b/docs/ledger/rows/LIVE-4703.json
index 68517a86a..d4447c9a6 100644
--- a/docs/ledger/rows/LIVE-4703.json
+++ b/docs/ledger/rows/LIVE-4703.json
@@ -12,7 +12,7 @@
     "detail": "Someone asking about a listing showed the seller 'wrote in a thread you follow', with no word of which one. The bell now names the listing or thread. The All your listings link on a seller's own page also goes to their listings instead of the Market.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "wrote about ${ctx.about}",
+        "pattern": "wrote about \\$\\{ctx\\.about\\}",
         "paths": [
             "lib/notifications/registry.ts"
         ],
diff --git a/docs/ledger/rows/LIVE-4705.json b/docs/ledger/rows/LIVE-4705.json
index 4f11ac9e5..f23af0fca 100644
--- a/docs/ledger/rows/LIVE-4705.json
+++ b/docs/ledger/rows/LIVE-4705.json
@@ -12,7 +12,7 @@
     "detail": "The danger zone on every event opened with 'We could not check whether this event is the first date of a series' while the check was still running. It now says it is checking, and keeps the failure sentence for a real failure. The delete itself still treats an unanswered check as unsafe.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "setChecking(false)",
+        "pattern": "setChecking\\(false\\)",
         "paths": [
             "app/(main)/events/[slug]/manage/event-danger-zone.tsx"
         ],
diff --git a/docs/ledger/rows/LIVE-4736.json b/docs/ledger/rows/LIVE-4736.json
index 69b95a8e6..de4ab5550 100644
--- a/docs/ledger/rows/LIVE-4736.json
+++ b/docs/ledger/rows/LIVE-4736.json
@@ -12,7 +12,7 @@
     "detail": "The server builds a Space page at /full while the browser shows /spaces/slug, so the two drew different breadcrumbs and the page threw a hydration error and redrew itself on load.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "a === 'full'",
+        "pattern": "all\\[0\\] === 'full'",
         "paths": [
             "lib/spaces/owner-nav.ts"
         ],
diff --git a/docs/ledger/rows/LIVE-4745.json b/docs/ledger/rows/LIVE-4745.json
index 89f5dc3af..d4aca3a34 100644
--- a/docs/ledger/rows/LIVE-4745.json
+++ b/docs/ledger/rows/LIVE-4745.json
@@ -12,7 +12,7 @@
     "detail": "After LIVE-4725 hid a member's address from the inviter, accepting compared the signed-in address with that hidden value, so every invite sent by name was refused. The invited person also got no notice in the app, and neither did the other owner when a collaborator request was sent, answered or ended.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "address !== normalizeEmail(row?.email)",
+        "pattern": "address !== normalizeEmail\\(row\\?\\.email\\)",
         "paths": [
             "lib/spaces/invites.ts"
         ],
diff --git a/docs/ledger/rows/LIVE-4759.json b/docs/ledger/rows/LIVE-4759.json
index ecae3cd5a..b0a2159e9 100644
--- a/docs/ledger/rows/LIVE-4759.json
+++ b/docs/ledger/rows/LIVE-4759.json
@@ -12,7 +12,7 @@
     "detail": "Event times are stored as the clock on the wall. Around You and the admin event list read them in the server's zone, so a 5 AM event showed on the day before, and Today and Tomorrow were wrong.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "dayInZone(now)",
+        "pattern": "dayInZone\\(now\\)",
         "paths": [
             "app/(main)/nearby/page.tsx"
         ],
diff --git a/docs/ledger/rows/LIVE-4762.json b/docs/ledger/rows/LIVE-4762.json
index db535e993..4032ee054 100644
--- a/docs/ledger/rows/LIVE-4762.json
+++ b/docs/ledger/rows/LIVE-4762.json
@@ -12,7 +12,7 @@
     "detail": "A one-word title is plain, as the design draws Settings; the italic accent is for the last of two or more words. Empty covers wear the brand wash instead of beige, streak tiles keep the number on one line.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "if (cut <= 0) return t",
+        "pattern": "if \\(cut <= 0\\) return t",
         "paths": [
             "components/frequency/members/shared/members-body.tsx"
         ],
diff --git a/docs/ledger/rows/LIVE-4767.json b/docs/ledger/rows/LIVE-4767.json
index 818c23db3..ec3180aea 100644
--- a/docs/ledger/rows/LIVE-4767.json
+++ b/docs/ledger/rows/LIVE-4767.json
@@ -12,7 +12,7 @@
     "detail": "The outline button rule caught multi-line cards and clipped their words on the curve; it now leaves cards alone. A question that draws its own arrow no longer gets a second one.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "not(:has(>svg))",
+        "pattern": "not\\(:has\\(>svg\\)\\)",
         "paths": [
             "app/themes/frequency/members-ui.css"
         ],
diff --git a/docs/ledger/rows/LIVE-4797.json b/docs/ledger/rows/LIVE-4797.json
index e20a68227..bf2ab2f48 100644
--- a/docs/ledger/rows/LIVE-4797.json
+++ b/docs/ledger/rows/LIVE-4797.json
@@ -12,7 +12,7 @@
     "detail": "Practice, Journey, trail, product, listing, service and event draft wizards saved and then showed nothing while the next page opened. A dropped connection replaced the wizard and everything typed with an error page. A new service refused by a full Shop or a missing permission looked saved. The shared shell now has one saved line that holds the buttons, each wizard explains a lost connection, and the service wizard shows the refusal.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "progress?: string",
+        "pattern": "progress\\?: string",
         "paths": [
             "components/studio/spark/spark-shell.tsx"
         ],
diff --git a/docs/ledger/rows/LIVE-4834.json b/docs/ledger/rows/LIVE-4834.json
index 8ee18922c..4c64961cb 100644
--- a/docs/ledger/rows/LIVE-4834.json
+++ b/docs/ledger/rows/LIVE-4834.json
@@ -12,7 +12,7 @@
     "detail": "Ticket types and staff edits held the owner's 3 dollar minimum but creating or editing an event did not. A stored lower price still keeps selling. Roommate budgets and ticket quantities gained limits.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "sellingPriceError(priceCents, 'ticket', previousCents)",
+        "pattern": "sellingPriceError\\(priceCents, 'ticket', previousCents\\)",
         "paths": [
             "app/(main)/events/actions.ts"
         ],
diff --git a/docs/ledger/rows/LIVE-4836.json b/docs/ledger/rows/LIVE-4836.json
index 24ce0410a..552b8e62f 100644
--- a/docs/ledger/rows/LIVE-4836.json
+++ b/docs/ledger/rows/LIVE-4836.json
@@ -12,7 +12,7 @@
     "detail": "The box showed yoursite.com as its example but the browser refused it without https, while a script address was stored. Any plain address now works, a bad one is explained, and the partner, team and contact pages only link a real web address.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "safeWebsite(typedWebsite)",
+        "pattern": "safeWebsite\\(typedWebsite\\)",
         "paths": [
             "app/(main)/settings/profile/actions.ts"
         ],
diff --git a/docs/ledger/rows/LIVE-4837.json b/docs/ledger/rows/LIVE-4837.json
index 5e8c6143d..0c572ef62 100644
--- a/docs/ledger/rows/LIVE-4837.json
+++ b/docs/ledger/rows/LIVE-4837.json
@@ -12,7 +12,7 @@
     "detail": "The save dropped any link or social row it could not use and said Saved. The editor now names the link and keeps what was typed.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "unusableAddress(page)",
+        "pattern": "unusableAddress\\(page\\)",
         "paths": [
             "components/spotlight/spotlight-page-editor.tsx"
         ],
diff --git a/docs/ledger/rows/LIVE-4843.json b/docs/ledger/rows/LIVE-4843.json
index f1b19e0e8..d37823267 100644
--- a/docs/ledger/rows/LIVE-4843.json
+++ b/docs/ledger/rows/LIVE-4843.json
@@ -12,7 +12,7 @@
     "detail": "A slipped key could save a deal worth trillions or a stock count too large to store, which failed without a reason. Shop boxes now stop at the Shop's own ceiling, and deals and Journeys name the limit.",
     "verify": {
         "kind": "grep-present",
-        "pattern": "setError(DEAL_VALUE_TOO_BIG)",
+        "pattern": "setError\\(DEAL_VALUE_TOO_BIG\\)",
         "paths": [
             "app/(main)/spaces/[slug]/settings/plans/deal-drawer.tsx"
         ],
