import type { AppId } from './app-overviews'

export const stages = {
  Build: 'Needs development',
  Verify: 'Needs verification',
  Hardware: 'Hardware check',
  Hold: 'On hold',
}

export type Stage = keyof typeof stages
type Review = {
  stage: Stage
  member: string
  memberRoute: string
  admin: string
  adminRoute: string
  second: string
  check: string
  checks: number
  files: number
}

// Dec 21, 2026. Selected passing test counts include adjacent coverage.
// A route is a source reference, never a permission grant or a release sign-off.
export const reviews: Record<AppId, Review> = {
  "events": {
    "stage": "Verify",
    "member": "Find a gathering and reserve a place",
    "memberRoute": "/events/[slug]",
    "admin": "Manage attendance and the waitlist",
    "adminRoute": "/events/[slug]/manage",
    "second": "/admin/events",
    "check": "Fill the last seat, cancel it, then confirm one waitlist promotion, one notice and a valid ticket.",
    "checks": 93,
    "files": 14
  },
  "circles": {
    "stage": "Verify",
    "member": "Join a group and see its next meetup",
    "memberRoute": "/circles/[slug]",
    "admin": "Invite, moderate and remove members",
    "adminRoute": "/circles/[slug]/members",
    "second": "/admin/circles",
    "check": "Remove a member from a private Circle and check that posts, events and saved links all respect the new access.",
    "checks": 93,
    "files": 8
  },
  "market": {
    "stage": "Hold",
    "member": "Browse and inquire about local listings",
    "memberRoute": "/market",
    "admin": "Manage posts and moderate reports",
    "adminRoute": "/market/manage",
    "second": "/admin/marketplace/reports",
    "check": "The current local /market route returned a storefront. Keep Classifieds on hold. Verify that listings, private replies and reporting remain gated before enabling discovery.",
    "checks": 89,
    "files": 7
  },
  "messages": {
    "stage": "Build",
    "member": "Receive a reply to a conversation",
    "memberRoute": "/messages",
    "admin": "Assign threads and follow a deal",
    "adminRoute": "/spaces/[slug]/crm/conversations",
    "second": "/spaces/[slug]/crm",
    "check": "Send replies to real mailboxes and check that they thread. Repeat with Inbox-only and Sales Flow-only operators on separate accounts.",
    "checks": 78,
    "files": 14
  },
  "qr": {
    "stage": "Build",
    "member": "Open a printed code and follow its destination",
    "memberRoute": "/q/[slug]",
    "admin": "Manage dynamic links, batches and scan totals",
    "adminRoute": "/spaces/[slug]/settings/qr",
    "second": "/admin/qr",
    "check": "Make batch quotas safe under concurrent creation and verify that retargeting keeps a printed code valid after a downgrade.",
    "checks": 22,
    "files": 4
  },
  "maps": {
    "stage": "Build",
    "member": "Create and edit a private map",
    "memberRoute": "/apps/mindmap-studio",
    "admin": "Manage private maps, exports and versions",
    "adminRoute": "/apps/mindmap-studio",
    "second": "",
    "check": "Personal storage is owner-managed. View links are opaque and revocable. To-do handoff is built and waits for a Calendar receiver. Space collaboration still needs a permission model.",
    "checks": 20,
    "files": 5
  },
  "cards": {
    "stage": "Hardware",
    "member": "Manage personal QR and tap destinations",
    "memberRoute": "/apps/membership-card",
    "admin": "Provision a badge with authorized staff",
    "adminRoute": "/admin/cyberunicorn",
    "second": "/crew/card",
    "check": "Test a physical badge through write, first tap, retarget, loss and replacement. Space-issued benefits must stay separate from the personal QR.",
    "checks": 74,
    "files": 12
  },
  "spot": {
    "stage": "Verify",
    "member": "Preview a personal public profile",
    "memberRoute": "/spotlight/[handle]",
    "admin": "Publish a separate Space profile",
    "adminRoute": "/spaces/[slug]/manage/spotlight",
    "second": "/settings/profile/spotlight",
    "check": "Publish and unpublish both profiles. Verify that a scan always resolves to the right identity and preserves the intended attribution.",
    "checks": 30,
    "files": 7
  },
  "staff": {
    "stage": "Verify",
    "member": "Accept an invitation to a Space",
    "memberRoute": "/spaces/invite/[token]",
    "admin": "Manage roles and independent collaborators",
    "adminRoute": "/spaces/[slug]/settings/members",
    "second": "/spaces/[slug]/settings/collaborators",
    "check": "Invite, change a role and offboard a teammate. Check previously open tabs and direct links with both accounts.",
    "checks": 94,
    "files": 12
  },
  "time": {
    "stage": "Build",
    "member": "Read the public schedule",
    "memberRoute": "/spaces/[slug]/calendar",
    "admin": "Manage availability, projects and tasks",
    "adminRoute": "/spaces/[slug]/settings/calendar",
    "second": "/spaces/[slug]/settings/todos",
    "check": "Test simultaneous changes to a series, moves outside the loaded range and direct edits. Reassign a task across a daylight change and verify notifications.",
    "checks": 105,
    "files": 14
  },
  "learn": {
    "stage": "Verify",
    "member": "Enroll and resume the current lesson",
    "memberRoute": "/journeys/[slug]/learn",
    "admin": "Create and publish a course",
    "adminRoute": "/journeys/[slug]/edit",
    "second": "/spaces/[slug]/journeys",
    "check": "Publish a draft and enroll a second account. Resume on another device and verify that expiration removes access without losing progress.",
    "checks": 36,
    "files": 5
  },
  "chart": {
    "stage": "Verify",
    "member": "Explore your full chart across four traditions, then download or print a private report",
    "memberRoute": "/apps/onesky",
    "admin": "Prepare a separate client report after you confirm the person's permission",
    "adminRoute": "/spaces/[slug]/onesky",
    "second": "/profile/chart",
    "check": "Verify that revoking a role blocks reports, session data clears and printing works in two browsers. Keep client history off until consent and retention are specified.",
    "checks": 23,
    "files": 5
  },
  "shop": {
    "stage": "Build",
    "member": "Browse inventory and view orders",
    "memberRoute": "/spaces/[slug]/shop",
    "admin": "Manage inventory, sales and fulfillment",
    "adminRoute": "/spaces/[slug]/settings/shop",
    "second": "/orders",
    "check": "Test search across a high-volume sales archive. Reconcile a multi-seller order with a partial refund, stock recovery and payout.",
    "checks": 32,
    "files": 5
  },
  "book": {
    "stage": "Verify",
    "member": "Choose and confirm an appointment",
    "memberRoute": "/spaces/[slug]/book",
    "admin": "Configure services and availability",
    "adminRoute": "/spaces/[slug]/settings/offerings?tab=bookings",
    "second": "/spaces/[slug]/manage-booking",
    "check": "Race two reservations for the same practitioner and room. Verify time zones, deposits, cancellation, refund and payout in test mode.",
    "checks": 21,
    "files": 6
  },
  "members": {
    "stage": "Verify",
    "member": "Explore tiers and benefits",
    "memberRoute": "/spaces/[slug]/memberships",
    "admin": "Manage tiers and member access",
    "adminRoute": "/spaces/[slug]/settings/offerings?tab=memberships",
    "second": "/spaces/[slug]/settings/offerings?tab=memberships&view=members",
    "check": "Run a failed renewal, recovery and cancellation. Check discounts, ticket access and Circle membership after each change.",
    "checks": 113,
    "files": 10
  },
  "web": {
    "stage": "Verify",
    "member": "Visit a published website",
    "memberRoute": "/sites/[slug]",
    "admin": "Edit layout and publish changes",
    "adminRoute": "/spaces/[slug]/manage/layout",
    "second": "/spaces/[slug]/settings/websites",
    "check": "Compare draft, preview and published Event, product and booking changes. Verify both hosted and connected domain behavior.",
    "checks": 60,
    "files": 9
  },
  "program": {
    "stage": "Build",
    "member": "Explore a Space program",
    "memberRoute": "/spaces/[slug]/-/program",
    "admin": "Adopt or edit a starter",
    "adminRoute": "/spaces/[slug]/settings/program",
    "second": "/admin/program-library",
    "check": "Complete chapters and enrollment. Verify that both a Frequency Journey and a creator Journey advance The Quest and award each reward once.",
    "checks": 43,
    "files": 7
  },
  "audio": {
    "stage": "Build",
    "member": "Listen to saved recordings",
    "memberRoute": "/apps/listen",
    "admin": "Publish shows and episodes",
    "adminRoute": "/spaces/[slug]/settings/airwaves",
    "second": "/spaces/[slug]/podcasts",
    "check": "Finish the RSS authorization review. Retest saved episodes and previously shared feeds after a refund, expiration or withdrawal.",
    "checks": 94,
    "files": 10
  },
  "insight": {
    "stage": "Verify",
    "member": "Review reach for a Space",
    "memberRoute": "/spaces/[slug]/settings/reach",
    "admin": "Compare results with tracked links",
    "adminRoute": "/spaces/[slug]/settings/qr",
    "second": "/admin/insights",
    "check": "Check date boundaries, anonymous visits, return windows and the 25,000-row cutoff. Incomplete reports must never read as zero activity.",
    "checks": 62,
    "files": 9
  },
  "give": {
    "stage": "Verify",
    "member": "Find a fund on a Space page",
    "memberRoute": "/spaces/[slug]",
    "admin": "Set up funds and suggested gifts",
    "adminRoute": "/spaces/[slug]/settings/offerings?tab=donations",
    "second": "/spaces/[slug]/settings/payments",
    "check": "Reconcile a test gift through receipt, settlement and refund. Confirm that the public campaign total corrects itself.",
    "checks": 85,
    "files": 9
  },
  "drive": {
    "stage": "Build",
    "member": "Control email preferences",
    "memberRoute": "/manage-emails",
    "admin": "Choose an audience and schedule a campaign",
    "adminRoute": "/spaces/[slug]/settings/email",
    "second": "/spaces/[slug]/marketing",
    "check": "Send one approved campaign from a regular Space with a real mail provider. Check opt-outs, bounces and attribution against what arrived.",
    "checks": 64,
    "files": 7
  },
  "hunt": {
    "stage": "Verify",
    "member": "Follow stops on a trail",
    "memberRoute": "/hunts/[slug]/play",
    "admin": "Build a route and assign checkpoints",
    "adminRoute": "/hunts/edit",
    "second": "/hunts/moderation",
    "check": "Complete a two-business route with weak signal and a printed fallback. A repeated checkpoint or reward claim must count once.",
    "checks": 115,
    "files": 11
  },
  "door": {
    "stage": "Hardware",
    "member": "Present an event ticket",
    "memberRoute": "/events/[slug]/ticket",
    "admin": "Run the door and manage repeat visits",
    "adminRoute": "/spaces/[slug]/settings/offerings?tab=checkin",
    "second": "/scan/door/[slug]",
    "check": "Scan the same ticket on two stations, then go offline. Reconcile manual admission, expired staff access, loyalty rewards and reversal.",
    "checks": 104,
    "files": 10
  },
  "partner": {
    "stage": "Verify",
    "member": "See shared partner events",
    "memberRoute": "/spaces/[slug]/calendar",
    "admin": "Review partners and listing invitations",
    "adminRoute": "/spaces/[slug]/partners",
    "second": "/spaces/[slug]/settings/cross-listing",
    "check": "Approve and revoke cross-listing between independent owners. Verify no access leaks and keep inherited memberships limited to supported ownership.",
    "checks": 77,
    "files": 11
  },
  "network": {
    "stage": "Verify",
    "member": "Visit a network and its local chapters",
    "memberRoute": "/spaces/[slug]/network",
    "admin": "Manage chapters and local leads",
    "adminRoute": "/spaces/[slug]/settings/chapters",
    "second": "/admin/spaces",
    "check": "Test parent and local roles in an isolated database. Check that overrides survive parent changes and one chapter cannot edit another.",
    "checks": 66,
    "files": 8
  },
  "guide": {
    "stage": "Build",
    "member": "Search a Space’s FAQs and ask the team in the local pilot",
    "memberRoute": "/spaces/[slug]/contact",
    "admin": "Review a source and hand off a question in Relay",
    "adminRoute": "/spaces/[slug]/crm/conversations",
    "second": "",
    "check": "Unanswered questions reach an assigned Relay queue. Verify delivery, responses and closure with a separate account and real email.",
    "checks": 22,
    "files": 3
  },
  "device": {
    "stage": "Hardware",
    "member": "Use a programmed check-in point",
    "memberRoute": "/n/[nodeId]?s=[signature]",
    "admin": "Staff set up a USB board. Space owners can register a counter scanner or write a link from a supported phone.",
    "adminRoute": "/admin/cyberunicorn",
    "second": "/spaces/[slug]?panel=checkin",
    "check": "The USB console is staff-only. Customer self-service for a kit remains a proposal. Test supported hardware, readback and recovery after disconnect.",
    "checks": 38,
    "files": 6
  }
}
