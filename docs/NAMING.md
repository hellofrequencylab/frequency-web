# Frequency Naming Canon: 2026 (single source of truth)

> **FINAL and locked (June 2026).** Repo is canonical over Notion. Supersedes all prior
> naming decisions (see ADR-208). If a term or case isn't covered here, it goes to
> OPEN QUESTIONS in the canon report, never guess.

## The Quest (the game)

- **The Quest** = the ongoing year-round game (brand name; never in schema).
- **A Quest** = one season's 13-week instance. Schema/code `quest` always means the
  season instance. "Seasonal Quest" is retired phrasing.
- Hierarchy: **The Quest → a Quest (season) → Journey → Practice** (no "Act" layer).
- A Quest ships **exactly three Journeys**, one each for **Mind, then Body, then Spirit**,
  run in sequence (~4 weeks each), each **capped by one Expression Challenge**.
- **Seasons:** Stretch (Summer) · Shed (Autumn) · Sit (Winter) · Sprout (Spring): 13 weeks
  each, natural calendar. (Schema seasons were numeric; named per this canon.)
- **Practice** = core atomic real-world act.
- **Challenge** = the **Expression capstone** that completes each Journey (a `season_challenges`
  row typed `expression`, linked to its Journey via `journey_id`). The season-wide
  **15-Challenge outreach engine is DORMANT** (kept, not seeded): not in active play.
- **Trophy** = the award minted when a member **finishes a Journey**. Rewards Economy v3
  (ADR-305): finishing a Journey mints a **Pillar Trophy** (Mind / Body / Spirit) and pays
  **+75 Zaps**. (Supersedes the v2 escalating-Gem-by-rank journey reward and the older flat
  30-Gem reward. See Economy below.)
- **Certificate** (Rewards Economy v3, ADR-305) = the **season capstone**: finishing **all
  three Journeys** in a Quest mints it alongside **Master** rank. It grants a **unique
  cosmetic + 100 Gems** (no extra Zaps). One per member per season. Distinct from the
  per-Journey Pillar Trophies (collect three Trophies, then the Certificate caps the set).
  **Member-facing name: "the Seal," PROPOSED, not yet locked** (a short, plain, on-canon
  proper noun that sits cleanly beside Trophy and the Vault). Until locked, schema/code may
  use `certificate`; any member copy that ships the name must flag it as proposed.
- **Validated creation** (Rewards Economy v3, ADR-305) = the canon term for the creation
  payout. A member who **publishes** a Journey / event / practice earns a small **Gem
  creation token** at publish; the **large payout** (Zaps + a Gem bonus) lands only when the
  asset is **first used by a distinct, established member** (email-verified, not the creator,
  not invited by the creator). *Use* = adopt a Journey, log a practice, RSVP to an event.
  Paid **once per asset** (idempotency key `creation_validated:{type}:{id}`), **uncapped**
  (the validation gate is the throttle), carrying an **actor** (the member who used it) and a
  **beneficiary** (the creator who is paid). Never "creation bounty."

- **Task** = volunteer assignment issued by central admin or a Circle
  (implemented by `crew_tasks`: global rows = central, `circle_id` rows = circle-issued, ADR-205).
- **Per-practice intensity tiers: RETIRED (June 2026).** The Initiate / Adept / Master
  practice-CONTENT tier system is removed (`practice_tiers` table + `default_tier` /
  `tier_override` / `default_intensity_tier` columns dropped); a Practice now carries a
  **weight class only** (below). The words **Initiate / Adept / Master are now SEASON RANKS**
  (see Season ranks), never a practice setting. The two no longer coexist.
- **Practice weight classes: light / standard / heavy** (`practices.weight_class`,
  Rewards Economy v2) = the per-log Zap payout **fallback** (8/12/15), used when a practice
  has no explicit `reward_zaps`. A property of the PRACTICE, distinct from the member's depth
  tier above. The two never mix. The explicit per-log VALUE is **`reward_zaps`** when set; the
  Quest library values it by CADENCE (Daily 10 / 3x-week 15 / Weekly 25, ADR-303).
- **Adopting for a term (ADR-920, Aug 2026): plain words, no new proper noun.** A member
  **adopts** a practice (the verb stays Adopt) **for a set stretch or ongoing**: member copy
  says "**a 2-week / 4-week / 8-week commitment**" (lowercase, descriptive) or "**ongoing**".
  Progress copy is "**Week N of M**" / "**Day N of M**". The end of a term is
  "**Practice complete**" (plain, never "graduated"/"expired"); the re-offer verb is
  "**Go again**" and the convert-to-ongoing verb is "**Keep it**". The optional
  when-will-you-do-it line is a "**cue**" internally (`member_practices.cue`); member copy
  asks the question ("When will you do it?") and never says the word cue. Schema:
  `term_weeks` / `starts_on` / `ends_on` / `retired_at` / `retired_reason` / `source` on
  `member_practices`. **Never** "subscription," "enrollment" (that is Journeys), or "streak"
  for the term itself.
- **Amplitude** = lifetime XP: cumulative Zaps ever earned, hosting-class acts at 2×.
  Never resets, never spent, never gates play. Levels derive from
  `50 · L · (L+1)`; displayed beside the season rank ("Beacon · 14,200").
  Supersedes the lifetime-rank DISPLAY (ADR-037); the `lifetime_rank` column stays
  (retro reward rules read it). Gem tiers (New→Legend) are RETIRED.
- **Practice Shelf: RETIRED (Rewards Economy v3, ADR-305).** The profile module of
  per-practice consistency/depth ladders (In Motion / Groove / Deep Groove / Full Cycle;
  N Deep) is cut. Achievements are the lean core set only (firsts, streak milestones,
  amplitude milestones, the 3 Pillar Trophies, the Certificate). The Deep Groove / N Deep
  award proper nouns are removed from the exceptions list below.
- **On Air** (ADR-229) = the practice timer mini-app at `/on-air`: the fullscreen
  sit (breath visualizer + timer), then the reveal (rewards → streak → stats →
  Dispatch). INTERNAL name only (code, routes, schema, git docs). Member-facing
  the app is **Mindless** and the verb is **"tune out"** ("tune back in" = done):
  the setup title and CTA, the Zap menu door (subtitle "Tune out"), the lotus
  buttons beside practices, the live-screen title (lotus mark, softly pulsing),
  the PWA shortcut, help and changelog. "Going on air" / "off air" are retired
  from member copy; "Connecting" was rejected (collides with the **Connect**
  tile). **Airtime** = timed practice minutes (`practice_sessions`): the stat
  keeps its name.
- **Mindless = THE one timer; Be Still / Get Moving = its two modes (ADR-360).**
  There is now **one** member-facing practice timer, **Mindless**, tagline
  **"Get out of your head, and into your life."** It carries two modes the member
  toggles between:
  - **Be Still** = the quiet sit (the former Mindless sit). Sub-modes: Meditate /
    Breathe / Stillness / Ritual / Journal / Just Log.
  - **Get Moving** = the moving timer (the former Movement timer). Sub-modes: Walk
    / Run / Yoga / Strength / Stretch / Play.

  Mode labels are EXACTLY `Be Still` and `Get Moving`. The mode auto-selects from
  the launching practice's `timer_kind` (`mindless` → Be Still · `movement` → Get
  Moving · `none` → Be Still, defaulting to Just Log); a generic open lands on Be
  Still and remembers the last mode used. The two former engines are reused under
  one door. **"Movement" is RETIRED as a separate member-facing timer name** (it
  is now the **Get Moving** mode; see Retired). Scoring stays INTERNAL: a practice
  may develop more than one Pillar via the existing `focus_details` map (e.g.
  breathwork = Body + Spirit, yoga = Body + Spirit), but this is never surfaced as
  a visible rubric, and there is **ONE Zap reward per session** (the "On Air is a
  stage, never a second economy" invariant holds). **"On Air" remains the internal
  name**; routes, schema, and `timer_kind` are unchanged.
- **The Zap button** (ADR-230) = the raised center action button (the engraved ⚡)
  and its menu of earning tools. Live row: share, Event, Contact, **Connect**
  (your personal code, /codes). Coming-soon row: Check In, Ghost Node, Partners.
  Member-facing name is **Zap**; the BACKEND keeps the Capture naming
  (`open-capture`, `captures`, capture flows): Zap is the function that captures.
  Menu heading: "Capture a moment." **Mindless** (the On Air timer's door,
  subtitle "Tune out", lotus art) sits in the menu as a full-width row
  BETWEEN the live and coming-soon rows: a door to the timer app, not a
  capture tile. On Air's other entries are the home JourneyBoard, practice
  pages, /on-air, the PWA shortcut, and a desktop-only header lotus (MindlessLaunch in app-shell; off on phone by owner directive, pinned in header-fit.test.ts).
  ⚠️ **There is no "Create button" in this canon.** LIVE-247 renamed this disc to Create on
  2026-09-14 and demoted the Zap menu to a row in its sheet; the owner reverted it the next
  day (ADR-1362). The raised centre button is the Zap button, and it opens the Zap menu in
  one tap. The desktop feed's **Create menu** (a dropdown, `CREATE_ITEMS`) is a different
  thing and keeps its name.
- **Dispatch / Dispatches** = the host-and-above wider announcement (`dispatches`, route
  `/nearby`). **This is the sole member-facing name; every visible label, help article,
  notification topic, and admin heading says Dispatch.** "Broadcast" is **retired from member
  copy and RESERVED** for a future feature, so it must not appear in any user-facing string;
  it now survives ONLY where a member never sees it: schema, `featureKeys: [broadcast]`, and the
  design token (`text-broadcast-*`). The verb "broadcast" as plain English (a contact is "never
  broadcast") is fine; the product noun is always Dispatch.
  - **The route used to be the fourth survivor, and it is gone (ADR-1020).** `/broadcast` became
    **`/nearby`** on 2026-08-12. A URL is not internal: a member reads it in the address bar,
    types it from memory, and pastes it into a message, so it was the one place the retired word
    was still reaching people. A permanent 308 in `next.config.ts` carries old links, already-sent
    notification emails, and bookmarks across.
- **`/nearby` is the ROUTE; "Around You" is the LABEL, and they are meant to differ (ADR-1020).**
  This pairing is deliberate. **A URL wants one short lowercase token** that survives being read
  aloud, typed from memory, and truncated in a link preview. **A label wants the voice**, in the
  reader's words, and may be more than one. `/around-you` would spend a hyphen and a second word
  on nothing a member gains; "Nearby" in the nav would spend the voice on a tidiness nobody sees.
  So: `key: 'nearby'`, `href: '/nearby'`, `label: 'Around You'` in `lib/nav-areas.ts`.
  **Do not "fix" the mismatch.** Where a route and its label diverge on purpose, say so at the
  registry row, and the same rule applies to any future pair.
- **Dispatch from Vera** (ADR-229) = Vera's daily personal assignment, shown at the
  end of an On Air session (`vera_dispatches`; one per member per day, cached:
  replays never regenerate). **Collision guard:** distinct from the leader-ladder
  **Dispatches** (`dispatches`, /nearby) above. Both are transmissions in the same
  radio family; "Dispatch from Vera" / "Vera Dispatch" always carries the qualifier.
- **Event Dispatch** (ADR-255) = a host's update about one event. The base action is
  **post an update to the event page**; at post time the host may also **send it as a
  Dispatch** and/or **text the group** (SMS, gated on A2P 10DLC). When sent as a
  Dispatch it rides the existing `dispatches` rail and renders **in the feed as a
  Dispatch with an event badge** (event-scoped, never the /nearby leader ladder).
  Third member of the Dispatch family; always carries the "event" qualifier. This
  supersedes the never-built `event_blasts` concept named in EVENTS-SYSTEM.md.
- **Season ranks (completion-based): Ghost → Initiate → Adept → Master** (4 values).
  Rank = **how many Journeys the member finished this season**: 0 → Ghost, 1 → Initiate,
  2 → Adept, 3 → Master. It advances **automatically the moment a Journey is finished**:
  no Zap threshold, no manual promotion, no challenge gate. `rankForCompletion(journeysFinished)`
  replaces `rankForZaps`. **RETIRED:** the old 6-rank Zap-threshold ladder
  (Echo / Signal / Beacon / Conduit / Luminary, 0/100/300/750/1500/3000) and the **Luminary
  double-gate** (`season_challenges_complete` no longer gates rank). The recruiter-ladder apex
  that reused "Luminary" is renamed **Catalyst** to avoid the collision.
- **Economy:**
  - **Zaps**: earned for completing in-person Quest activity (Practices, Challenges,
    Tasks), solo or with others. Everyone earns at full rate (the free game is the
    principle; ADR-141 visibility gating is the membership value; the old
    `MEMBER_ZAP_RATE` throttle is deleted).
  - At season end, **Zaps roll into Gems FLAT at 5:1** (floor division, `ZAP_TO_GEM_RATIO = 5`).
    Finishing a Journey pays **+75 Zaps + a Pillar Trophy** (Rewards Economy v3, ADR-305).
    Finishing all three caps the set with the **Certificate** (Master + a unique cosmetic +
    100 Gems). The Expression Challenge that caps a Journey pays **+50 Zaps in person at a
    Circle, or +30 Gems posted solo online**, and is required to finish the Journey.
    **RETIRED:** the v2 escalating per-Journey Gem bonus (Initiate 25 / Adept 50 / Master 100)
    and the older one-time final-rank Gem bonus. Recognition rides Trophies + the Certificate.
  - **Gems**: earned from online activity + the Zap rollover; spendable. **Gems model
    (Rewards Economy v3, ADR-305):** `lifetime_gems` is **monotonic** (= total Gems ever
    earned, only ever increases) and the **spendable balance = `lifetime_gems` minus the sum
    of redemptions**. "Earned" (lifetime) and "spendable" (after spends) are two reads of one
    monotonic total, never a single decrementing counter.
  - **Classifier (Rewards Economy v3, ADR-305):** one source of truth returns a payout
    profile `{ zaps, gems }` per act. Real-world act → Zaps · online act → Gems · creation →
    both. Two-question test: (1) did they do something real/durable? → Zaps; (2) is the online
    participation valuable in itself? → Gems. Logging a practice is **Zaps only** (the log is
    the record, not the point).
  - **Vault Store** = where Gems are spent. **The Vault** = the member treasury
    holding Gems, Zaps, and Awards (Awards = Trophies, the Certificate, achievements).
    New Gem sinks (v3): **gift Gems** to another member, and **buy a streak freeze**.
  - Never "points," always Zaps/Gems. Full spec: [REWARDS-ECONOMY.md](REWARDS-ECONOMY.md).
- **Vera** = the ONE system voice (ADR-231): the assistant, the Dispatch writer,
  AND the system account (`profiles.is_system`, callsign **@moderation**, kept
  per the owner, after a brief @vera detour: 20260615400000 renamed it,
  20260615500000 renamed it back; every lookup keys on `is_system`, never the
  handle). Her member-facing role chip is **Moderator** (a VIRTUAL chip off
  `is_system`; the `community_role` enum is never extended). "Frequency
  Moderation" is retired as a display name. Her join notices are **system
  lines** (`post_type 'system'`): one centered feed line, never a card; the
  newcomer also gets a personal welcome notification. Vera is FULLY VISIBLE
  (directory card, search, mentions, owner call); she sits out only the
  leaderboard, suggestions, and operator assignment lists.
- **Pillars** = Mind / Body / Spirit / Expression ("Domains" retired as the member word;
  schema stays `pillars` + the `domain_id` FK, same four values). **Three Pillars carry
  Journeys (Mind, Body, Spirit); Expression is woven in as the Challenge capstone on every
  Journey**, not a fourth Journey. Pillars are NEVER called Channels.
- **Co-op / Run** = a Circle going through a Journey together as a cohort, a **Run** (ADR-252;
  supersedes the v1 "3+ on the same Journey" framing). Cooperative framing stays; the
  **circle-collaborative REWARD mechanics are RETIRED** (Rewards Economy v3, ADR-305): Co-op
  Pulse, Co-op Synchrony, Carrier Wave, and Circle Current pay nothing. A Run still reads as a
  shared, non-competitive thing (the leaderboard is cooperative + local only), but there is no
  group reward payout and never a global leaderboard. **Member/host copy always says
  "Run," never "cohort"** (cohort is internal/research framing only), and the person who holds
  a Run is the **Host, never a "facilitator."**
- **Anchor practice** (NOUN, ADR-307) = the one practice a Journey runs **daily, all month,
  unchanged**: the keystone-habit through-line of the Master Template. STRONGLY RECOMMENDED,
  not required: the builder prompts the creator to set one and warns on save when it is missing,
  but lets them publish without it. **Collision guard:** distinct from the existing VERB "anchor
  a practice" / "anchor to a daily routine" (tying any practice to a moment in the day). The
  Anchor practice is the single practice you anchor every day; the verb applies to any practice.
  Stored on `journey_plan_items.settings.anchor` (no migration).
- **Circle Meetup** and **Weekend Gathering** (ADR-307) = the Master Template's two standing
  weekly touchpoints, the group's to purpose. **Circle Meetup** = the mid-week connect-and-process
  session (in person or virtual). **Weekend Gathering** = the weekend in-person social event that
  fits the group's vibe. Both ride the existing Events system; both stored under a widened
  `journey_runs.meeting` jsonb (no migration). Capitalized as proper nouns in member/host copy.
- **Expression Challenge, per-week vs capstone (collision guard, ADR-307/ADR-299).** The
  Expression Pillar shows up each week as the **weekly Expression Challenge**: the active/social
  *doing*, never a fourth quiet practice. The weekly version is **LIGHT** (small or no Zaps). The
  **capstone Expression Challenge** is the **HEAVY** one at the Journey's Close that carries the
  Journey-completion reward (the `season_challenges.journey_id` capstone, +50 Zaps in person /
  +30 Gems solo). Both are "Expression Challenge"; copy carries the qualifier (**weekly** vs
  **capstone**) when the distinction matters. Same Pillar, two weights, one name family.
- **No game object named "Mission."** A Journey week carries plain **lesson** content (a hook,
  one open/essential question, a short teaching, a reach-back). There is **no object called a
  "Mission."** **Mission** stays the **movement's** word (the mission: help people heal /
  community connection, per CONTENT-VOICE §1, §6d). Never name a Journey block, slot, or feature
  "Mission." It collides with the movement's mission.
- Internal-only timers: **rhythm clock** (rolling streak/cadence) and **quest clock**
  (13-week season). Never member-facing: UI says "streak" and "season."

## Community structure

- **Circle → Hub → Nexus** (place-tree tables still exist). Member URLs fold into Space: a Hub or Nexus is a Space that contains other Spaces ([ADR-1439](DECISIONS.md), LIVE-242). Staff geography editors stay at `/admin/hubs` and `/admin/nexuses`.
- **Circle** = the community CONTAINER, **local or online** ([ADR-1013](DECISIONS.md), amending
  ADR-088). It has a roster, a feed, and a door. ⚠️ A Circle is **not** defined by meeting in person:
  a Circle that meets on a call is still a Circle, and `circles.type` carries that distinction
  ("In Person" / "Online") as a property of one Circle, never as the line between Circles and
  something else. The retired formula, still widely remembered, was "Circles are the local,
  real-world unit; Channels are the global, topical unit" — say **container vs topic axis** instead.
- **Space Circle** = **RETIRING** ([ADR-1938](DECISIONS.md)): a Space gets a Community wall instead, and this entry stays only until the retire wave (LIVE-2081) removes the code. New copy never says it. The one primary Circle every Space always had ([ADR-1391](DECISIONS.md)). It
  is **hosted by the Space** ("Hosted by Royal Temple"), never by the person who owns the Space, holds
  up to 300 members, and can be **turned on or off** but never deleted, moved or handed off. Staff copy
  says "Space Circle"; member-facing pages just show the Circle, named for the Space. **Not "flagship
  circle"**, **not "main circle"**, **not "primary circle"** in UI (`is_space_primary` is internal).
  It is a Space's **communications hub and info board**, which is what its shape is for
  ([ADR-1393](DECISIONS.md)): it ships **open but unlisted** (anyone who reaches it may join; it is in
  no directory, map or search), it lists **its Space's own events** alongside its own, and it carries
  an **About the Space** board. Its door offers two settings and only two: open, or membership gated.
  A Space's **members are enrolled in it automatically** ([ADR-1395](DECISIONS.md)) — `space_memberships`,
  the people who joined or bought a membership, never the `space_members` staff ladder and never
  followers. ⚠️ **Enrolment is one-way and leaving is permanent**: a lapsed membership never evicts
  anybody, and somebody who leaves (or is removed) is never put back, so copy must never promise a
  member that their Space membership keeps them in the hub.
  ⚠️ **The cover pill still reads "Circle", not "Space Circle"** — the pill names what the page is and
  the Space's name rides beside it, because "Space Circle" is the staff word, per the rule above.
- **Community** = a Space's wall and public communications hub ([ADR-1938](DECISIONS.md), owner
  2026-11-03, superseding ADR-1091, ADR-1469 and ADR-1534). Every Space has a **Community** tab: a
  wall of posts, replies and reactions scoped to the Space itself (`posts.scope_space_id`), read
  by anyone or by members only at the owner's choice, posted to by the Space team and members, with the
  owner choosing whether followers may reply and react. **Circles** is a second tab beside it that lists
  the topic Circles the Space started. A Space no longer has a built-in Circle: **Space Circle** and
  `is_space_primary` are retired words (the column goes last, LIVE-2081), and the old name for the
  conversation, **Discussion**, is retired with them. `/spaces/<slug>/discussion` stays a reserved slug
  and forwards to the Community tab. The stored block TYPE KEY `SpaceCommunity` is an internal
  identifier and is deliberately not renamed: it keeps rendering the topic Circles list, and the wall
  gets its own block key. "Community" keeps its other canon uses in this doc (the community structure
  tree, `community_role`, Community Resonance, the brand's Community Collective).
- **Outpost** = the brick-and-mortar home base of a Nexus; one per Nexus; the seed
  toward a Lab. Circles meet in homes/public spaces, never Outposts.
- **Frequency Lab** = standalone for-profit venue; when a Lab exists in a Nexus, the
  Outpost HQ lives there.
- **The model, in one line ([ADR-2041](DECISIONS.md), owner 2026-12-26):** **Circles are the hub;
  everything else is something a Circle picks up.** A Circle follows **Channels** (online topics),
  runs a **Program** (a ready-made format), runs **Journeys** together and shares a **Practice**. A
  Circle with none of them is still a whole Circle. Public story, word for word where it fits: *"Find
  your people in a Circle. Follow the topics you care about in Channels. When your Circle wants a plan,
  pick up a Program, a Journey or a Practice."*
- **Channels** = an ONLINE TOPIC (the `topical_channels` table): posts, questions and the Circles that
  care about it. A Circle follows up to three (`circle_channels`). The founding topics (Spirituality,
  Movement, Holistic Health, Human Relating, Activism, Creative, Business Support) stay
  platform-curated. Verb: **"follow"** in new public copy ("tune in" still reads on the Channel page
  button). A Channel sorts under a Pillar via `topical_channels.pillar_id`; Pillars sort the Channels
  page and never lead a first explanation. **"Interest" / "Interests" is RETIRED** as a member-facing
  word for these: say **Channel**. (Broadened from "forum feature only" by ADR-864.)
- **Program** = a READY-MADE FORMAT a Circle runs: a guide, a kit and a first-meetup plan, made by
  Frequency or by a business Space. Stored as a Channel with a blueprint (`topical_channels.template_id`),
  so it is listed on the Channels page in its own **Programs** group with a **Program** label (owner
  2026-12-26), never mixed in with the topics. A Circle runs **at most one** Program. Verb: **"run"**;
  the button is **"Start a [Program] Circle"**. Examples: Mindless, MoFlow, Meld. Never "Collective",
  never "Hub", never "Franchise".
- **Chapter** = a BADGE, not a kind of group (owner 2026-12-26). **Every published Circle that runs a
  Program is a Chapter of it, automatically**: no listing, no approval, no hand-linking (this replaces
  the 2026-12-01 hand-link rule). The badge reads "[Program] Chapter" beside the Circle's name. A
  Chapter is a Circle everywhere; drop the Program and the badge goes, the Circle stays as it was.
  **"Chapter" has this one meaning only:** the Network plan's member Spaces are **Locations**, never
  chapters.
- **Pillars vs Channels (locked, June 2026):** the FOUR (Mind / Body / Spirit /
  Expression) are **Pillars**, never "Channels" and never "Domains". The SEVEN topics
  are **Channels**, never "Interests". Two distinct layers: Pillar > Channel > Circle.
  Copy that calls the four "channels" or the seven "interests" is wrong and is corrected.

## Roles: two independent axes (+ billing as a third)

- **community_role: member | crew | host | guide | mentor**
  - Member = signed up, attended a circle/event
  - Crew = paid member; participation + leadership training tracks.
    **Assignment rule (locked):** `community_role='crew'` is AUTO-SET when a member's
    billing goes paid (the billing webhook applies it); `membership_tier` remains the
    payment source of truth. "Crew = paid" is this business rule, not a schema coupling.
  - Host = Crew volunteering as a Circle host · Guide = oversees local hosts ·
    Mentor = oversees Guides in a Nexus
  - "host+" = host or above WITHIN community_role only.
- **web_role: admin (Site Admin) | janitor (Executive Admin) | moderator (Platform moderator) | none**: operational,
  not aspirational. **Locked decision:** web_role is the coarse axis (who may enter
  admin surfaces, and the janitor-only crown jewels). **`moderator` is granted, not
  staff** (OWN-054 / ADR-1466): it may moderate the feed, the library, and
  achievements without opening `/admin`, and it is never a side effect of publishing
  a Circle. The **`team_members` staff matrix (ADR-127) stays side-by-side** as the
  fine-grained per-domain capability layer for scoped staff hires.
- **Billing (`membership_tier`)** is a third independent attribute.
- Design tokens: community ladder apexes on plum; web roles get no rank color;
  season ranks apex on gold.

## Connection layer

- **Members** = the member directory (`/network`), the sidebar row included (ADR-868; the row
  was previously labeled "Community", which collided with the section header above it and with
  the brand's "The Community"). "Members" names the directory of people; it is not a synonym
  for the community itself, and the generic lowercase "member" (a person on the platform)
  is unchanged. My Contacts (`/network/contacts`) stays its own row.
- **People** (on a Space) = who belongs there (`/spaces/<slug>/people`, LIVE-420 / ADR-1471).
  Active `space_memberships` only, visible to fellow members and managers. **Your people**
  stays the staff roster (`space.people` → `/settings/members`). Never call the member
  directory Members on a Space: that word is `/network` and the staff settings title.
- Resonance, Inner/Middle/Outer orbit, Pulse, Near Misses, Frequency Signature: unchanged.
- **Circle Current: RETIRED as a reward mechanic (Rewards Economy v3, ADR-305).** It was a
  circle's collective, non-competitive seasonal standing (internal column
  `circles.season_current`). The column may persist as data, but it pays nothing and is no
  longer a member-facing economy construct. (See the Retired list and the cut
  circle-collaborative mechanics under Co-op / Run.)

## CRM / messaging surfaces (ADR-827, July 2026)

One CRM engine, four scoped surfaces; each has ONE operator-facing name and a locked audience:

- **People & Messages** (owner card 2026-11-30, was Resonance CRM and Community Resonance) = the platform's CRM and messaging console (`/admin/crm`, everyone in the network). Code key `admin-crm`, URL unchanged.
- **Contacts** (owner card 2026-12-29, [ADR-2051](DECISIONS.md), was People & Messages) = a Space's people tab (the Space's members + followers, the pipeline, lead capture). It sits in the Space menu's **Your people** group beside **Email** (the Email app) and **Messages** (the one inbox). Code key `resonance` and URLs are unchanged. The Space's **Marketing** tab is gone from the menu: it opened the Email app, so the row is **Email**, and QR codes, Your reach and Collective listings are the **Reach** row.
- **Message Attendees** = an event's CRM/messaging surface: everyone RSVP'd **going or
  maybe** (not waitlist, not declined, not invited-only guests).
- **Message Circle** = a Circle's CRM/messaging surface: the Circle's active members.

Never "resident CRM" (no "resident" entity exists), never "Event CRM" / "Circle CRM" in
operator-facing copy (internal shorthand only).

- **Deal** = one item on a Pipeline board (`crm_deals`, ADR-1992): a pipeline item is a Deal in
  every line people read, never a "card", "lead", "prospect" or "Who".

## Events: Cohosts (people) vs Collaborators (Spaces) (ADR-834/ADR-835, July 2026, owner-ruled)

Two distinct RELATIONS, one shared member-facing label. They must never blur underneath, and
they must read as one idea on the event page:

- **"Co Host" (two words, capital H) is the member-facing label for BOTH** (owner ruling, July
  2026 — it supersedes the display halves of ADR-834/835). On the event page the Host and every
  Co Host live in ONE card, "Host & Co Hosts": the Host leads, Spaces co-hosting are named
  under it on the same surface, and people co-hosting sit in a recessed panel inside the same
  card. There is no separate "Collaborators" box and no separate public Cohosts list.
  **Cohost / Collaborator remain the internal nouns** for the two relations — in code, schema,
  ADRs, docs, and operator settings surfaces (the Collaborators share field, the Collective
  capability "Collaborator hosting"). Never show the word "Collaborator" as an event-page
  credit heading.
- **Cohost** (one word, always a PERSON) = a member the host invites to help RUN an event
  (`event_cohosts`). Gets management access (the `isEventCohost` action gates). Credited in the
  people panel of the Host & Co Hosts card (round avatar + @handle), never featured. The
  host's invite / remove / transfer controls are a separate host-only module. Never a Space,
  never hyphenated as the noun.
- **Collaborator** (always a SPACE) = a Business or Non Profit Space co-hosting an event
  through an ACCEPTED `event_space_shares` row (Events EC3). Gets calendar visibility (the
  event appears on that Space's calendar) plus a FEATURED credit on the event page (a logo row
  directly under the Host, same surface, same shape) and a "with …" mention on the hosted-by
  line. Gets NO management access, ever. A pending row is still "Pending their approval" on the
  host's settings surface.
- **The label merge is display only.** The relations, the gates, and the capabilities are
  untouched: a Space Co Host still has zero management access, a person Co Host still holds
  `isEventCohost` rights. Anyone reading "Co Host" in the UI cannot infer which relation it is;
  anyone reading code must use the internal noun.
- **Relationship to ADR-799 "collaborator spaces" (deliberate extension, same brand):**
  `space_collaborations` = the STANDING space↔space relation (a venue hosting collaborator
  businesses); an event Collaborator = the PER-EVENT share. Same word on purpose, two grains.
  When the grain matters, qualify: "venue collaborator" vs "event Collaborator". Neither ever
  means a person.
- **The person/Space line is structural, never name-based (ADR-835).** A personal ACCOUNT (a
  profile) can only ever be a cohost; a SPACE (Business / Non Profit) can only ever be a
  Collaborator, and that includes a Space named after its owner (the owner's own "Daniel
  Tyack" business Space is a valid Collaborator). Nothing rejects a Space for mirroring its
  owner's name; instead the picker results and Collaborator rows always show the Space's logo
  plus a type badge, "Business Space" / "Non Profit", so an owner-named Space never reads as a
  person. BEING a Collaborator is free for any Business / Non Profit Space; HOSTING an event
  with Collaborators is the host Space's plan capability (Business floor; see next bullet).
- **"Event hub" is not a name; the capability is "Collaborator hosting" (ADR-835).** The
  owner's informal "event hub" concept (a Space whose event brings on Collaborator Spaces)
  maps to the **Collaborator hosting** capability on the Business plan (feature
  `space_collaborators`, LIVE-430). Never write "Event Hub" / "hub" in UI or member copy for this:
  **Hub** is the locked community-structure term (Circle → Hub → Nexus) and must not collide.
  A member-hosted event has no host Space, so it can never take on Collaborators at all
  (individuals have Cohosts; their business Space can collaborate on a Space-hosted event).
- **Hyphenation guard:** "co-host" (hyphenated) survives only as the VERB ("co-hosting this
  event", "invited you to cohost this event"). The member-facing NOUN is "Co Host" / "Co Hosts";
  the internal person noun is "cohost" (one word) and the internal Space noun is "Collaborator".
  Never "Cohost" as a display heading, never "Co-Host".

## Events: Venue is the fourth role, and Host is the one that gets paid (ADR-911, July 2026)

Four roles, named by **what each one controls** rather than by how prominent it is. The one-line
rule: **money follows the Host, calendars follow the Venue and Collaborators, rights follow the Host
and Cohosts.**

| Role | Internal noun / column | Controls | May be |
|---|---|---|---|
| **Venue** | `events.space_id` | Where it lives; whose calendar calls it home. No money, no rights. | Any Space |
| **Host** | `events.host_space_id` | The money and the liability: registrations, payouts, refunds, attendee CRM. | A Space only |
| **Collaborator** | `event_space_shares` | Reach: their calendar, a featured credit. No money, no rights. | Business / Non Profit Space |
| **Cohost** | `event_cohosts` | Labour: management access to run it. | A person only |

- **The Host is a Space because the Host is the PAYEE.** Only a Space has a Connect payout account,
  so a person cannot hold the role — that, not prominence, is why hosting is Business / Non Profit
  only. Use this reason in operator copy; "business accounts only" invites an argument that "the
  Space is who the money pays" ends.
- **Venue reads as "at <Space>" on the host line**, never as a "Part of" chip and never on the WHERE
  line. "Hosted by Audrey DeWitt · at Royal Temple" is how a person says it out loud. The WHERE line
  belongs to the PHYSICAL venue name + street address; a Space is an account, not a place.
- **A Venue is not a credit.** No logo, no card, not bold. A venue that wants brand presence on the
  event card becomes a **Collaborator** — an existing relation, so that is a data choice, never a
  code change.
- **The Venue disappears when it IS the Host,** which is nearly every event. `venueSpaceId` returns
  null in that case, so the page names one Space and the duplicate is structurally impossible rather
  than something a conditional has to remember (ADR-911).
- **"Part of" now means Circle and Journey only.** It used to carry a Space chip resolved from the
  HOST axis, so "Part of Royal Temple" and "Hosted by Royal Temple" printed the same name twice.
- **Handing hosting over is a two-sided handshake**, because accepting means accepting the payout
  liability and the refund obligation for other people's ticket sales. The side that raised an offer
  can never answer it. Refused while an UPCOMING event has settled tickets; allowed once it is over.
- **This changes no display label from ADR-834/835.** "Co Host" remains the member-facing label for
  both Cohosts and Collaborators, and "Collaborator" still never appears as an event-page credit
  heading. Venue is a new role with a new word, not a rename of an existing one.

## Events: a repeating event is a series of dates (ADR-897, July 2026)

Recurrence is materialised: every date is a real event row with its own page, its own RSVP, and its
own guest list (ADR-007). That is an implementation truth members never need, so the words split
cleanly by audience and this section pins which is which.

- **Member-facing, the only two nouns.** A repeating event is a **series**; one occasion in it is a
  **date**. Both stay lowercase common nouns, never capitalised as product names: a series is not a
  Frequency object a member manages, it is the plain word for "the weekly one". Shipped copy:
  `Upcoming dates` (the rail heading on an event page), `Part of a series` (the card line for one
  date of a repeating event), and the "Browsing shows the next few dates, not all of them" wording in
  `content/help/groups/events.md`.
- **The cadence line stays a sentence, not a noun.** ⚠️ **The three fixed sentences are gone**
  ([ADR-1299](DECISIONS.md), 2026-09-10). `Repeats weekly` / `Repeats daily` / `Repeats monthly`, and
  the `recurrenceLabel` that produced them, were deleted when the repeat model became a bounded RRULE
  subset: a four-value enum cannot say "every 2 weeks" or "the third Thursday", and a line that
  flattened both to `Repeats monthly` told a member something untrue. The sentence is now built from
  the rule by `describeRepeat` (`lib/events/repeat-rule.ts`) and reaches every surface through
  `recurrenceLineFor` (`lib/events/recurrence.ts`): `Weekly on Wednesday`, `Every 2 weeks on
  Wednesday`, `Monthly on the third Wednesday`, `Every weekday`, `Annually on March 4`, plus
  `, 6 times` when the host ended the run by count. The short form for a card, chip or strip is
  `repeatChipLabel`: `Every 2 weeks`, `Thursdays`, `Third Thursday`. What did NOT change is the rule
  itself: it is a sentence in member words, never a noun. Never "Weekly Series" as a label, never
  "Recurrence" as a member-facing heading; recurrence is the internal word for the mechanism. The
  range stays OUT of the sentence and beside it, because `recurrence_until` has its own column and its
  own control (ADR-807), so a surface reads "Weekly on Wednesday, until 30 December" rather than
  folding the end date into the cadence.
- **`occurrence` and `anchor` are INTERNAL ONLY** — code, schema, ADRs, docs, operator surfaces.
  `occurrence` is a materialised child row (`parent_event_id` set); the `anchor` is the row carrying
  the cadence, which is also a real date and is NOT "the parent event" in member terms. Neither word
  may appear in member copy: an anchor whose own date has passed is simply gone from browse, and a
  member being told about "the anchor" of a thing they think of as "the Tuesday sit" learns nothing.
- **Never "recurring event" as a member-facing noun phrase.** Say "a repeating event" in prose, or
  name the thing: "the weekly sit". "Recurring" survives in code (`recurrence_type`, `isRecurring`)
  and in the help center's existing section heading, which predates this row.
- **Collision guard: `date`.** The word already means a calendar day everywhere else in the product,
  and it means a romantic meeting in the Marketplace's matching surfaces (see Marketplace & Commerce).
  In events copy, a "date" is always one occasion of a series and always sits next to its series or
  its event, never alone as a standalone noun. When the grain is ambiguous, write "this date" or name
  the day.
- **Collision guard: `series`.** Distinct from a **Journey** (an authored multi-step program members
  enrol in) and from a **Program** (Community structure). A series is nothing but the same event
  repeating; it has no curriculum, no enrolment, and no page of its own. The repeating event's own
  page IS the series home, which is why there is no `/series/` route and must not be one.

## Calendar: Unavailable, Private entry, Day note, Event, and Pencil, Planning, Production, Cancelled (ADR-1385/1386/1388, September 2026, owner-ruled)

A Space calendar has a public layer (its events) and a private layer its team runs for itself
(ADR-1385). An event on its way moves through four stages the owner named on 2026-09-16 (ADR-1386, as
amended by ADR-1388).
These are the words for all of it. Proper nouns are capitalised in UI copy; the verbs stay sentences.

- **Unavailable** = time the Space is not open, on the private layer (entry kind `unavailable`). It
  blocks NEW bookings for the time it covers and never cancels one already made. The team can let the
  public calendar show it; a visitor then sees the word "Unavailable" and the times, nothing else.
  Staff control label: `Block bookings` (a sentence describing the effect, not a noun). **Not
  "Closed"** as the entry name (a Space can be unavailable to bookings while its doors are open for a
  private rental), **not "Blackout"**, **not "Busy"**.
- **Private entry** = an in-house item on the private layer (kind `private`): a staff meeting,
  maintenance, a private rental. Only the Space's team sees it, and it is never an event. **Not
  "Private event"**: an event is a public-layer object with its own visibility values, and calling an
  entry an event invites someone to look for it in the events system.
- **Day note** = a short label on a day's calendar card that describes the day rather than occupying
  it ("Quiet hours" every Monday, "Flex day" on Thursday, "Retreat & rental" Friday and Saturday).
  Team only, never shown on the public calendar (ADR-1387). Never an item, never blocks time. **Not "Tag"** (a Loom and CRM word), **not
  "Label"** as a product noun (it is fine as a form field caption), **not "Theme"** (the design system).
- **Event** (the Type, on the staff calendar) = an event on its way: a private calendar entry (internal
  kind `pencil`) that carries a **Stage** and a **Description**. It is not yet an event in the events
  system and is never public; publishing it is what creates the event. The staff layer toggle for these
  reads **"In the works"**. **Description** = what people will read about it, and it becomes the event
  description on publish. **Team notes** = internal notes only the team sees; never "Notes" alone on
  this form, so no one mistakes them for the public copy.
- **Pencil** (stage 1) = a tentative private date for a potential event (stage `pencil`). It
  can carry several candidate dates until one is picked. Team only, never public. Verb: **"Pencil it
  in"**; past tense **"penciled"** (one l, as the shipped staff copy spells it: "Each date is penciled
  in"). A candidate is "a date"; choosing one is **"Keep this date"** (the others are removed). The optional lapse date's
  field reads **"Lapses on"**.
- **Planning** (stage 2) = the date is decided and the team is putting it together (stage `planning`).
  The candidate dates are settled first: a date that is one of several cannot leave Pencil until one is
  kept.
- **Project** (the object, PROG-CAL2, not a stage; ADR-2001 renamed it from "Plan") = the working
  record behind something on its way: notes, links, files, to-dos, people. One project may hold many
  dates and many events. Co-host Spaces may work a project through an accepted collaboration. The
  console place is **Projects**; Deals are a kind of project there (ADR-2001). Verb: **"Start a
  project"**. Lowercase in a sentence ("this project"), capital only as a label or heading. The code
  keeps `space_plans`, `plan_id` and the `plans` route. Older canon text below that says "Plan" for
  this object means a project. **Collision guard:** the lowercase
  word "plan" is also the membership **plans page** (ADR-1374) and a member's own plans in prose.
  Capital-P Plan is the planning object only, and on a membership surface the word stays lowercase and
  never names this object.
- **Template** (`space_plan_playbooks`, ADR-1992) = a Plan starter: a saved title and list of to-dos
  that fills an ordinary Plan ("Save as template", "Start from template"). Never "Playbook" or
  "framework" for this; CRM automation **Playbooks** (`/admin/crm/intelligence`) are a different
  feature and keep their name.
- **Production** (stage 3) = ready to run; publishing it creates the real event in the existing event
  Studio, prefilled from the entry and its Plan (PROG-CAL3). A published Production IS an event, and
  every event rule in this canon applies to it. Verb: **"Make it a Production"**. Once published, member-facing surfaces call it an event; the
  word Production belongs to the team's planning surfaces (the board, the plan drawer, the readiness
  bar), because a guest buying a ticket is coming to an event, not to a stage of someone's workflow.
- **Cancelled** (stage 4) = not happening (stage `cancelled`). On the public calendar it is small
  muted text at the bottom of that date, not a chip and not hidden (LIVE-414). On the team calendar
  it stays visible and never blocks anything. Spelled with two l's, as the rest of the product
  spells it.
- **The stages together** are written in order, "Pencil, Planning, Production", with commas in prose;
  an arrow is fine in a diagram. Never abbreviated to "PPP" in UI.

**Taken words: never use these for any stage or entry above.**

- **Hold** is taken by **venue holds** (`space_venue_holds`, the Collaborators settings panel): an
  advisory request to use a collaborating Space's venue. A Pencil is not a hold. The column
  `space_calendar_entries.hold_expires_at` is an internal identifier only and never surfaces as the
  word "hold".
- **Block** is taken twice: **blocking a member** (`blocked_users`, the Block button on a profile) and
  **blocks** in the editor and page builder (EDITOR-ARCHITECTURE). Unavailable time is never called "a
  block" or "blocked time" in member copy; "Block bookings" survives only as the staff toggle sentence.
- **Task** is taken by the canon **Task** (`crew_tasks`, the volunteer assignment, Quest section). A
  Plan's to-dos are `crm_tasks` rows (ADR-628), the team's follow-up queue. On team surfaces they read
  "to-dos" or sit under the existing CRM Tasks module heading; never capital-T Task as a new noun for
  plan work, and never on a member-facing surface.
- **Schedule** is taken by the **booking schedule** (`BookingScheduleForm`, a Space's availability
  rules) and by scheduled sends (Dispatches, email campaigns). A Plan's dates are "dates", and
  relative task timing is "due N days before", never "a schedule".

**Internal only:** `layer`, `kind`, `pencil` (as a kind), `stage`, `entry`, `option_group`, `source_kind`, `blocks_time`,
`space_plans`, `plan_id`. Members and staff read the nouns above, not these.

## Profile pages

- **Spotlight** = a member's opt-in public mini-site (a linktree/personal page themed
  by their profile). Member-facing copy: "Spotlight page", "your Spotlight" (sentence
  case, one capital). Public URL `/spotlight/[handle]`. Internal: capabilities
  `spotlight.manage` / `spotlight.view`, flags `meta.spotlight.{enabled,published}`,
  audit action `spotlight.toggle`. Off until the member turns it on; any Member can (ADR-1922).
  **Not "Studio"** (locked for the creation tool + the future Calm/Studio *mode* axis)
  and **not "Signal"** (a retired rank, below; since 2026-09-22 the word names the earned exposure
  measure instead, see the tier ladder section). Locked June 2026 (ADR-423).
- **Guestbook** = the notes visitors leave on a Spotlight (ADR-1132). Member-facing
  copy: "guestbook", lowercase mid-sentence ("sign the guestbook", "leave a note");
  an entry is a **note**, never a "comment" or "post" (those belong to the feed).
  Signing is "sign", not "write in" or "submit". Internal: table
  `spotlight_guestbook`, block id `guestbook`. **Not "wall"** (retired MySpace
  framing; a wall implies a feed, and this is a one-note-per-person book).
- **Stickers** = the decorative layer a member places over their Spotlight (ADR-1275).
  Member-facing copy: "stickers", lowercase mid-sentence ("place a sticker", "move it",
  "remove it"); the set is a closed list of emoji. **Not "decals"** in copy (the
  BUILD-LIST spec used both; the rail and the page say stickers only). Internal:
  `meta.spotlight.stickers`, allowlist `SPOTLIGHT_STICKERS`, writer `setSpotlightStickers`.

## Site themes and fonts (ADR-1726, October 2026, owner-ruled)

- **Theme** (a Space's site theme) = the whole look a Space page and its website wear. Two exist:
  **Default** (the house look, danieltyack.com) and **Bold** (charcoal, a bright accent and angled cuts;
  Heart on Fire), plus the stock **Wildheart**. Member-facing copy: "Theme", "Default theme", "Bold theme".
  **Renamed from "Frequency"** ([ADR-1748](DECISIONS.md), 2026-10-13): "Frequency" now names the platform's
  own design system, beside DAWN, so a Space theme no longer carries it. The stored id stays `frequency`.
  **Not "Menswork"** in copy (the old name; it survives only as the stored font-set id `menswork`, the
  Menswork skin's code names and the editor's stored `Menswork` snapshot value), **not "house theme"**
  in copy. Internal: `preferences.siteStyle.theme` = `frequency` | `bold` (lib/theme/site-style.ts).
- **Fonts** = the font set a theme wears: Default, Editorial, Classic, Playful, Accessible, Modern,
  Bold. Member-facing copy: "Fonts" (and "Website fonts", "Space page fonts" when the two are split).
  **Not "Page style"** (retired label). The old Anton set, once labelled "Bold", folded into Default (id `frequency`);
  a stored `bold` reads as Default. Internal: `preferences.theme` holds the website's font set
  (lib/theme/space-themes.ts).
- **Use the same style on my Space page** = the sync toggle: on (the default), the Space page follows the
  website; off, the Space page keeps its own fonts. The website always leads.

## Business pages (Spaces): two designators

- **A Space has exactly two public designators: "Business" and "Non Profit"** (ADR-552,
  July 2026). Each word is simultaneously the **type** (what the profile is, `spaces.type ∈
  {business, nonprofit}`, plus the hidden platform `root`) AND the **plan** (how it bills,
  `spaces.plan ∈ {free, business, nonprofit}`). One word covers both layers on purpose — there
  is **no third vocabulary**: no "Pro", no "Organization", no "Practitioner" as a public type,
  no tier names. **AMENDED (ADR-811, retired the "no tier names" clause):** named tiers are now
  canonical (Member / Crew / Business / Collective / Non Profit / Independent). "Business" and "Non
  Profit" remain the two designators; Collective + Independent are higher tiers. See "The Community
  Collective + the tier ladder" section below.
- **Free vs paid is not a different plan name.** A paid Business is just a free Business using
  more (usage + seats). Copy never says "upgrade to Pro" or names a second plan; it says "Go
  Business" and talks in terms of usage ("keep going", "you'd have saved $X"). Same for Non Profit.
- **Casing:** "Business" and "Non Profit" (two words, both capitalized) as the designator / chip.
  In running sentences, sentence case applies as normal.
- **The public profile chip** shows only "Business" or "Non Profit" (never the old type labels).
- **Focus** = a free sub-preset under a type (`spaces.mode_variant`, e.g. appointments, packages,
  service, ticketed). Practitioner / Coach / Studio / Event live here as *framing only* — they
  tune the starter layout, pipeline, and lexicon, never gate anything, and are not public
  designators (not shown as the chip).
- **Retired as public type / plan words:** `pro`, `practitioner`, `organization`, `coaching`,
  `event_space`, `lab`, `partner`, `whitelabel` (as a tier). They may persist as archived catalog
  keys or Focus ids, but never as a member-facing type or plan name.

## The Community Collective + the tier ladder (ADR-811, July 2026, AMENDS the two-designators lock above)

- **Creator Beta campaign (ADR-2052).** Through March 31, 2027 the public campaign line is “Frequency promotes the people who bring others together.” Use Creator Beta for open intake. Preserve historical cohort IDs. The descriptor below stays on existing artwork and shared templates.
- **Frequency IS a Community Collective** (brand essence + public positioning): a collaboration-first network
  that exists to support every community effort and help everyone in it succeed. "Community Collective" is the
  canonical descriptor for the whole platform. Full spec: [COMMUNITY-COLLECTIVE-STRATEGY.md](COMMUNITY-COLLECTIVE-STRATEGY.md).
- **The TAGLINE takes no article: "Community Collective"** (ADR-944). That is the descriptor above,
  used as a tagline, and it is the exact wording under the mark in the logo lockup. `SITE_TAGLINE`
  in `lib/site.ts` is the single source — it feeds the lockup, the OG card, the `<title>`, `llms.txt`
  and the email footer, so they cannot drift apart. **Do not confuse it with the tier-ladder heading
  "The Community Collective"** immediately below, which is a different name and keeps its article.
- **The tier ladder (named tiers are now canonical, superseding the ADR-552 "no tier names" clause):**
  **Member** (free) · **Crew** (personal, contribute what you want from $4.99) · **Business** ($29) ·
  **Collective** ($79) ·
  **Non Profit** ($39) · **Independent** (white-label, ~$249). "Business" and "Non Profit" remain the two
  space *designators* (the public chip); **Collective** and **Independent** are the higher space tiers.
  - 🔴 **AMENDED (ADR-2021, 2026-12-14, owner rulings; LIVE-3813): the /pricing cards are Member, Business
    and Collective.** **Member** is free, always. **Crew** is a switch on the Member card ("Want to join
    Crew?") that turns it into a Crew card: backing the work at any amount, once or monthly, never the price of
    a Space or a tool. Opening a Space is free, beta or not (LIVE-3812). The bullet below is history where it
    says otherwise ("never a Member card", "a new self-serve Space needs Crew").
  - 🔴 **AMENDED ([ADR-2006](DECISIONS.md), 2026-12-02, owner rulings; LIVE-2906): the public offer is three
    plans, Crew, Business and Collective.** **Crew** (pay what you want from the catalog floor: runs your own
    Space, with every leadership and management tool on it at the free Space allowances, plus donations and
    tips; never sells; the Space tools ride the Crew rollout switch) · **Business** (sells) · **Collective**
    (connects). Joining free is a line, not a plan; never a "Member" card. **A free Space is not a plan**:
    after the beta ends (`BETA_ENDS_ON`, Pacific) a new self-serve Space needs Crew, and Spaces open before
    then and claimed or seeded creator Spaces stay free. **Non Profit** is a switch that swaps verified
    prices onto the plans, not a fourth card. **Network** sits below the fold ("Running more than one
    location?"; it read "Running chapters?" until the Locations rename, 2026-12-26, ADR-2041);
    **Independent** is "Talk to us". The Founding Year rides the Business and Collective cards, and its one
    name is **Founding**: "Beta pricing" is retired everywhere. Copy reads the three plans from
    `PLAN_STORY` (`lib/pricing/plan-story.ts`) and `publicPlanOfferings` (`lib/pricing/pricing-page.ts`);
    figures from the catalog, the beta end from `lib/core/launch-dates.ts`.
  - **HISTORY (superseded by the 2026-12-02 bullet above). AMENDED ([ADR-1709](DECISIONS.md), 2026-10-06;
    the Collective / Network split, 2026-10-16): the live ladder is six tiers, one verb each.** **Member** (free, personal: joins) · **Crew** (personal,
    contribute what you want: hosts) · **Space** (the free Space plan: runs) · **Business** (sells) ·
    **Collective** (connects) · **Network** (unites). **Collective** is many separate owners partnering:
    a partner hub, a shared calendar and cross-listing, each partner keeping its own Space, members and
    payouts; it has a **Founding price** (the $99 intro, locked for as long as the plan is kept) under its
    $149 list (owner 2026-10-19; `FOUNDING_OPEN_ITEMS` in `lib/pricing/beta.ts`). Never "a group of
    groups" or "member Spaces under one account": that is **Network**, one owner running locations (its
    locations are member Spaces; a Collective that already ran member Spaces keeps them). A Network
    **location** is a member Space of a Network, renamed from chapters 2026-12-26 (ADR-2041): never call
    it a chapter in member- or customer-facing copy. "Chapter" now has one meaning, a Program **Chapter**
    (above), the automatic badge on a Circle that runs a Program, and the two never share a sentence.
    Code keeps the old spelling (`/settings/chapters`, `space.chapters`, `network_chapter`, `NETWORK_PLAN.*Chapters`).
    **Non Profit** (and Non Profit Collective) sit beside the ladder;
    **Independent** is kept and hand-sold, never on a public pricing surface (LIVE-227). The public
    Space ladder is `ADVERTISED_SPACE_PLANS` in `lib/pricing/display.ts`.
    The commercial law is still three lines, [CORE-MODEL.md](CORE-MODEL.md) §1: people join free,
    businesses host free, you pay when you start charging. Prices are read from the catalog, never typed
    into copy (ADR-916); the figures in the bullet above are the record of an earlier decision, not a
    source. The ADR-1294 and ADR-1438 merge of Collective into Business is history.
- **Signal** = the earned exposure measure (owner ruling 2026-09-22, [ADR-1293](DECISIONS.md) accepted):
  the score that orders the Space directory and fills the featured slots; earned, never purchasable.
  No plan, tier, entitlement or Stripe field is ever an input. Member-facing copy: "Signal", one
  capital, as a noun ("your Space's Signal"). Internal: the `space_standing` table,
  `lib/spaces/standing.ts` and `standing-rollup.ts` keep `standing` as the identifier (ADR-590's
  precedent: the label changes, the key never does). **Collision guard:** "Signal" was also the second
  rung of the retired Echo/Signal/Beacon/Conduit/Luminary rank ladder; that sense stays retired, and
  the word carries only this one live meaning.
- **Crew's price is "contribute what you want", never "pay what you want"** (owner ruling 2026-08-19,
  [ADR-1084](DECISIONS.md)). The owner's frame: *"I want membership fully accessible, with people
  wanting to contribute. Businesses fund the core of the memberships."* Membership is not the revenue
  engine and is not meant to read like a purchase. The free tier is genuinely complete, the Space
  plans and the network rate carry the business, and a Crew amount funds the build. "Pay" describes a
  transaction for access; "contribute" describes what is actually happening. 🔴 This changes the WORD
  and nothing else: every Crew amount still buys **identical** access (PRICING.md), and no amount may
  ever be described as covering another member's seat, because none does.
- ⚠️ **"Contribute" is overloaded, so keep the two legible.** `supporter_contributions` is a separate
  one-off payment that buys nothing. A *contribution* in that sense is a gift; *contribute what you
  want* is how a Crew membership is priced. Never let one sentence carry both.
- **"Pay-what-you-want" / PWYW survives as the TECHNICAL term**, and only there: the pricing-model
  literature (`PRICING-OPTIONS-STRATEGY.md` cites it from external sources and must not be reworded),
  and the persisted identifiers — `PWYW_CONFIG_DEFAULT`, `isValidPwywAmount`, the `catalog.pwyw`
  settings key. Renaming an identifier buys grandfather churn and nothing a member can see, which is
  ADR-590's standing precedent. The label is what changes; the key never does.
- **"Collective" (capitalized) means two things ON PURPOSE, and they nest:** the **brand** (Frequency, the
  Community Collective) and the **Collective plan** (your own collective *within* the Collective, a collective of
  collectives; ADR-1709). Copy keeps them legible ("Frequency, the community collective" = the brand; "the Collective
  plan" / "your Collective" = the tier).
- **Collision guards for "collective":**
  - **The Quest keeps its word.** The game's "collective standing" and `components/quest/collective-goal.tsx`
    belong to **The Quest** (the game we are all on) and are UNCHANGED. Not brand/tier vocabulary.
  - **The marketing "The Collective" paid-content label** (MARKETING-BRIEF §6, the Insight-Timer-style vertical)
    is **renamed** in the marketing phase (e.g. "Premium Content") to free the word for the brand + tier.
- **In-collective vs standalone.** Pricing rides `spaces.network_connected`: connected = in the Collective =
  affordable; disconnected = **Independent** = standard SaaS. Leaving the collective is priced (loss-framed).
- **Retired:** the ADR-552 "no third vocabulary / no tier names" lock (this ADR reintroduces named tiers);
  the flat single-Business $49 model (ADR-590, grandfathered).

## The core belief, "What's happening", and the two sides (ADR-1738, October 2026, owner-ruled)

- **The core belief is "Build circles, not walls."** Imperative, with the full stop, lowercase
  "circles" (the common noun: the line is about how people gather, not the Circle container). It
  replaces "Circles, not walls." and "A community that builds Circles, not walls." It is a
  BELIEF LINE: footer sign-off, hero close, about copy. It does **not** replace the tagline:
  `SITE_TAGLINE` stays **"Community Collective"** (ADR-944), the words under the mark.
- **"What's happening" replaces "What's on"** as the name for what is coming up: every nav item,
  menu, label and line of copy that points at the calendar or a program. Sentence case in copy and
  menus ("See what's happening"); title case where it is a tab label, beside **Circle Stats**:
  the Circle tab is **What's Happening**. The route stays `/whats-on` (route ≠ label, ADR-1023), so
  no saved link breaks.
  - **Collision guard:** "What's on your mind?" is a composer prompt, not this term, and stays.
    So does "on" in plain prose ("what's on screen").
- **The two sides of the public site are "Browse Community" and "Host Community".** They label
  the side toggle on marketing pages and replace "Reading as: People / Experiences". The sides
  themselves are still **People** and **Spaces** (the page names); only the toggle's words
  changed.
- **Retired with this section:** "What's on" / "What's On" as a label · "Circles, not walls." as
  the belief line · "Reading as:" and "Experiences" as toggle labels. `LIVE-918` holds the rename in
  code and the probe that keeps the old label out.

## Marketplace & Commerce (ADR-596, July 2026; umbrella revived by ADR-868)

The four consumer commerce surfaces, plus their umbrella. **Member-facing names + public routes
are canonical; the internal vertical ids stay stable** (a documented mismatch: internal id ≠
member label, to avoid data churn — see ADR-596 §6 and the collision guard below).

- **Marketplace** = the member-facing commerce **UMBRELLA** — revived by founder decision
  (ADR-868; ADR-596 had retired the word). It names exactly two things: the single commerce
  menu row in the member sidebar / mobile spine, and the `/marketplace` landing redirect
  (last-visited surface via the `commerce_last` cookie, default Classifieds), plus the pinned
  "Marketplace > …" breadcrumb trail over the four surfaces. It is **never** the name of a
  surface: the four surfaces keep their own names below. "Marketplace" ≠ "Market."
- **Classifieds** = the peer board: members post **offer / free / lend / request** listings,
  connect-only (no in-app money, contact via DM). Free members and up. Route `/classifieds`.
  Internal vertical id stays `market`; table stays `market_listings`. **Supersedes "General
  Marketplace"** as the name for this surface — and note ADR-868: "Marketplace" now names the
  umbrella above, never this board.
- **Market** = the **umbrella commerce surface** grouped by type (**Products · Services ·
  Tickets**), aggregating listings across every Space and every paid member. One browse surface,
  typed rails + curated collections, unified search. Route `/market`. Internal vertical id stays
  `maker`. **Supersedes "Makers."** "Market" is NEVER the peer board (that is Classifieds).
- **Frequency Store** = **first-party** Frequency retail (merch / retreats), Frequency is the
  seller (`commerce_products` `owner_kind='platform'`). Route `/store`. Internal vertical id stays
  `shop`. **Supersedes "Shop"** as the first-party name — "Shop" now belongs to the per-Space tab.
- **Shop** (a Space's) = the per-Space storefront **tab** on a Space profile, showing that Space's
  own catalog. Member-facing default label **"Shop"**, **renameable per Space** by the owner. Its
  listings feed up into **Market**. Distinct from **Frequency Store** (first-party) — see collision
  guard. Managed in the **Shop console** (Catalog · Orders · Storefront).

Commerce item vocabulary (one `commerce_products` row, discriminated by `type`):

- **Product** = a physical or digital good (`type='product'`). Listable by paid members (limited)
  and Business Spaces (full).
- **Service** = a **bookable, payable** offering (`type='service'`): duration, deposit, scheduling
  via the Booking engine, cancellation/no-show policy. **Business Spaces only.** **Supersedes the
  old JSON "Store" services** (`preferences.profileData.offerings`, retired) and the space
  module label "Store" (relabeled to **Shop**).
- **Ticket** = a Market projection of a ticketed event (`type='ticket'`, reuses the event-ticket
  channel, ADR-177). **Business Spaces only.**
- **Listing** = the generic word for any published commerce item OR a Classifieds post; qualify
  ("Market listing" / "Classifieds listing") when the surface matters.
- Reserved item types (schema-only, no surface yet): `digital`, `membership`.

Collision guards:
- **"Marketplace"**: umbrella ONLY (ADR-868) — the sidebar/spine menu row, the `/marketplace`
  landing redirect, and the pinned breadcrumb trail. Never a surface name, never a synonym for
  Market or Classifieds, and never a heading on any of the four surfaces themselves.
- **"Shop"**: the per-Space storefront **tab** (member word, renameable). The first-party retail
  vertical is **Frequency Store**, never "Shop." The management console is the **Shop console**.
- **"Market"**: the umbrella commerce surface (id `maker`), never the peer board. The peer board is
  **Classifieds** (id `market`). The internal id `market` therefore backs the member-facing
  *Classifieds*, and id `maker` backs member-facing *Market* — intentional, documented in ADR-596.
- **"Store"**: retired as the per-Space services label (now **Shop**) and reserved for **Frequency
  Store** (first-party) only. The **Vault Store** (Gems, unchanged) is a separate proper noun.

## Money in: getting paid (Stripe Connect) (ADR-1365, September 2026)

The rewards economy and the Stripe Connect side both say **payout**, and until this entry only the
rewards one was in the canon. These are the money-IN names, the ones a Space host actually reads on
`/spaces/[slug]/settings/payments`, `/settings/billing` and `content/help/spaces/get-paid.md`.

- **Get paid**: the name of the surface, and the only member-facing name for it. The operator's
  payout home (`/spaces/[slug]/settings/payments`, title `Get paid`, help article
  `spaces/get-paid`): where the money lands, which money paths are live, and what the network
  takes. Never "Payouts" as a page title, never "Payments", never "Monetization".
- **payout account**: the Stripe Connect account the money lands in. Lower case, and always
  something an operator **adds** rather than applies for: *"Add a payout account to start selling
  tickets."* Say **payout account** in member-facing copy and keep **Stripe Connect** for the one
  sentence that has to name the processor. Never "merchant account", never a bare "Stripe account".
- **money path**: one of the **six** ways money comes in, and the set is closed: memberships,
  bookings, orders, donations, tickets, journeys (`PayoutChannel`, `lib/billing/payout-prompt.ts`). The
  plural is how a surface covering several at once names them: *"which of your money paths are
  live."* Never "revenue stream", and never "channel" — Channels is the focus-area feature.
- **Receive payments**: the personal entry point. The account-menu item that deep-links to
  `/settings#payouts` (`lib/nav/registry.ts`), and where Stripe returns a host after onboarding.
- **Manage payouts**: the button that opens the Stripe dashboard once an account is connected.
  **The verb pair is fixed:** you *receive payments* on Frequency and you *manage payouts* in
  Stripe. Do not swap them, and do not invent a third verb.
- **A payout account is a SETUP STEP, never a gate** (`lib/billing/payout-prompt.ts`, with the
  ruling stated at length in `lib/events/ticket-eligibility.ts`). Stripe will not move money to an
  unverified account at any price, which is a banking fact and not a tier. So the copy reads *"two
  minutes and you can"*, never *"you cannot"* and never *"upgrade"*.

## Drafts: one surface, every unfinished thing (owner ruling, August 2026)

**Drafts** (capital D) = the member's own page at `/drafts`, and it is the ONLY member surface
that may carry the name. It holds everything a member has started and not finished, whatever
started it:

- a **proposal** Vera drew up for them to look at (nothing is created until they confirm it),
- a **staged wizard draft** they typed into a Spark and stepped away from,
- a **captured event** they photographed off a poster and have not posted yet.

Rules:
- **One page, one word.** `/events/drafts` used to be a second member surface titled "My drafts",
  about captured posters only. It folded in as the third row kind and now redirects to `/drafts`.
  Never build a second Drafts list for a new entity; add a row kind. The per-entity EDITOR keeps
  its own route (`/events/drafts/<id>` is the event draft editor, not a list).
- **Never "My drafts".** The page's H1, its metadata title, the nav row, the ⌘K entry, and every
  link to it read **Drafts**. A menu row that renames its destination makes a member wonder if
  they landed somewhere else.
- **Unfinished is the test.** A thing leaves Drafts the moment it is made: a posted event lists on
  `/events`, a created Circle on `/circles`. The page states this in its own words ("Nothing here
  is made yet"), so a finished thing on it is a copy defect, not a filter preference.
- **The kinds are told apart by a badge, never by a separate page**: "Vera drafted this" ·
  "You started this" · "You captured this".
- **The lowercase common noun is unaffected.** `status='draft'` is a Circle lifecycle (below), a
  Loom asset can be drafted, and an operator email campaign has a drafts state. Those are states of
  a thing, not the surface. Only the member-facing page is capital-D Drafts.
- **A sentence may not OPEN with the state word** on any member-facing surface — see ADR-1030.
  Sentence-initial capitalisation erases the one distinction the rule above rests on, so
  "Drafts and private items stay off this list" (the owner-only note on a profile) read as a
  pointer to `/drafts` when it meant the draft state of the things listed beside it. Recast so the
  word is not first: "Unpublished and private items stay off this list." Title-cased LABELS are
  exempt and stay as they are — a `Drafts` stat count or section heading inside an operator console
  (`/admin/growth/funnels`, `/admin/walkthroughs`, `/admin/content/tips`, `/admin/crm/marketing`) is
  the state word in a position where every label is capitalised, and a member never sees it.

## Funnels: the sign-up front door (owner ruling, August 2026, ADR-1090)

- **Funnels** (capital F) = the sign-up feature: focused, audience-tuned funnels that turn a
  visitor into a member. One of them is **a Funnel**. The owner's framing: "These are supposed
  to be focused funnels for building out any niche and getting a sign up." There is NO second
  member-facing proper noun: "Beta induction", "Beta sequences", "Splash Funnels" and "Splash
  pages" are all retired as names for this feature. ("Induction" survives only as the internal
  word for the walk itself, never member-facing.)
- **URL shape:** a Funnel's public splash is **`/join/<slug>`**; the induction runs at **`/join`**
  (`?seq=<slug>` carries the audience). `/join/<slug>` also still resolves Circle invite tokens
  (one segment, two doors — `app/join/[slug]/page.tsx`). Old `/beta/<slug>` and
  `/onboarding/beta` links 308 to the new homes. The operator manager at `/pages/sequences` is
  titled **Funnels**; the default flow's editor at `/pages/splash` is the **Default Funnel**.
- **`beta_*` stored keys are historical identifiers, not the feature name**: the `beta-default`
  reserved slug, the `beta_*` cohort tags (new Funnels keep minting the prefix so one cohort
  stays one segment), `profiles.meta.beta.*`, the `fq_beta_seq` cookie, and the
  `sequence_overrides` table all keep their names as persisted data (the beta_audit_log
  convention). "Beta" as a live word belongs to the Beta *program* only (`/beta`, "Free during
  the beta", `BETA_MEMBERS_GET_CREW`).
- **Collision guards:** the Growth OS **`funnels` table** and `/admin/growth/funnels` console
  (ADR-455) are operator *measurement* funnels — stages and rollups, never a member surface;
  the shared word is fine because one is a thing members walk and the other is how operators
  watch walks happen. The **funnel doors** at `/for/<niche>` (OPERATOR-FUNNELS, ADR-591) are
  indexable marketing pages, not Funnels. And the lowercase common noun ("top of funnel",
  CONTENT-VOICE §7) stays free for prose.

## The Fifth Seat: seats, seatholders and reservations (ADR-2030, December 2026)

The Fifth Seat's surfaces are the reservation page (`/fifth-seat`), its confirmation email, its
Console page (`/admin/fifth-seat`) and the gated library page `/build/founding` (ADR-2031). Four
words it would reach for were already taken (member, founding, seat, co-op), so each entry below
carries its guard. These are working names: the owner approved the build that carries them and
rules on the words themselves before the page opens, and a name that changes then changes here.

- **The Fifth Seat** = the program, and its only name. In a sentence and as a title it takes the
  article ("the Fifth Seat"; "The Fifth Seat" on the library chapters). As a Console label or a
  modifier the article drops ("Fifth Seat", "Fifth Seat seats", "Fifth Seat reservations"). Always
  two capitals: lowercase "the fifth seat" is the seat on Frequency's board that the name comes
  from, and nothing else. Internal: the prefix `fifth_seat` (`fifth_seats`, `fifth_seat_events`,
  `lib/fifth-seat/`), the path `/fifth-seat`, the events `fifthseat.*`.
- **Seat** = one membership in the Fifth Seat: one per person (a row in `fifth_seats`).
  Member-facing copy: "a seat", "your seat", lowercase. **Collision guard:** "seat" already means a
  **team seat** on a Space plan and a **Founder seat** in the Founding Year. On the Fifth Seat's
  own page the bare word is clear. Wherever a bare "seats" could mean one of those, the Console
  above all, say **"Fifth Seat seats"**.
- **Seatholder** = the person a seat belongs to: the internal and legal word (code, Console, the
  cooperative's papers). **Member-facing copy calls them Founders** (owner 2026-12-22, [ADR-2032](DECISIONS.md)):
  "the Founders choose the fifth seat", "you'd be a Founder". **Never "member"**: a seat is a membership, and its
  owner is still not called a member, because Member is the free tier and a seatholder can be anywhere on that
  ladder. Someone who has reserved is not a Founder yet: they "reserved a seat", and the word waits until the
  seat is theirs. **Collision guard:** "Founder" also names the Founding Year's Founder seats and badge, so on a
  Fifth Seat surface it is always "a Founder of the Fifth Seat" or sits beside the program's name, and the
  Founding Year's own copy never says Fifth Seat. Internal: code says `holder` for anyone whose row holds a
  place in line (`holdsSeat`); that is an identifier, never copy.
- **Reservation** = a free hold on a seat (status `reserved`). It holds a place in line, with a
  head start when seats open, and promises nothing else: it takes no money, carries no obligation
  and is not a purchase. The page and the confirmation email state the head start; no other surface
  adds a promise to it. The verb is **reserve**. A person can let a reservation go (status
  `released`) and reserve again later.
  **Collision guard:** "reservation" is also plain English elsewhere (a room reservation on a
  Space, "No reservation needed" on a ticket). On a Fifth Seat surface it always means this; where
  one sentence could mean either, say "seat reservation".
- **The First 500** = the first five hundred Founders: the group a reservation holds a place in
  line for. Written "the First 500": capital F, the number in figures. The group is never called
  "Founding": that word belongs to the Founding Year (its one name is Founding, see the tier ladder).
- **Sit next to me** = a personal invitation: the link, and the scannable code for it on screen,
  that everyone who reserves gets (`/fifth-seat?by=<code>`). Sentence case, one capital. A person
  who reserves through it "sat next to" the person who shared it, and that is all it records
  (`fifth_seats.invited_by`: the first link wins, and never your own). **It earns the inviter
  nothing**: no Zaps, no Gems, no badge, no rank, no prize, and nothing a member sees ranks
  inviters. **Collision guard:** it is not the member's personal code (the **Connect** tile,
  `/codes`). It never sets or reads the `fq_ref` referral cookie, and it is never called a
  "referral": Referrals is the personal-code funnel in the Console. The person who shares one has
  no product name: "inviter" in the Console, their own name on the page.

The legal body behind the Fifth Seat has no product name. The one place "co-op" may name it is
under Collision guards, beside the rule it is an exception to.

## Retired: zero hits allowed outside this list and ADR-208

Spark/Current/Deep (tiers) · Runner/Operative/Agent (ranks) ·
Echo/Signal/Beacon/Conduit/Luminary (the retired 6-rank Zap-threshold ladder) ·
Initiate/Adept/Master as a *practice* intensity tier (the words are now season RANKS) ·
the Luminary double-gate · Expression as a fourth Journey (it is the Challenge capstone) ·
Seasonal Quest ·
Static/Tuned/Locked/Live (status set) · The Drop · Arc/Arcs/quest_chains · Bolts ·
Field Days / "the Field" / Circle Field · Chorus · Domains (game taxonomy) ·
Depth/Range/Altitude · deshi/sempai/sensei · "points" ·
**"Movement" as a separate member-facing TIMER name** (ADR-360: it is now the
**Get Moving** mode of the one Mindless timer). **Collision guard:** this retires
only the *timer* name. "Movement" stays alive as the topical **Channel** (the
seven topics), as the movement's word in CONTENT-VOICE §6d, and in code/schema
(`timer_kind = 'movement'`, `lib/movement.ts`, `movement_config`), which are
internal and unchanged. **Collision guard (2026-09-22):** "Signal" as the earned exposure measure
(the tier ladder section) is a live term; only the RANK sense of the word is retired.

**Rewards Economy v3 cuts (ADR-305), retired reward constructs:**
witnessed / peer awards · secret awards ("Quiet Ones") ·
Co-op Pulse / Co-op Synchrony / Carrier Wave / Circle Current (all circle-collaborative
reward mechanics) · **Practice Shelf** (In Motion / Groove / Deep Groove / Full Cycle
consistency tiers; N Deep depth awards) · Side Quests · the retroactive reward **rules
engine** (the `reward_grants` *table* stays as the season-conversion + idempotency ledger;
only the rules *engine* is retired) · the recruiter / entry-point reward **leaderboard**
(the renamed apex **Catalyst** goes with it; core QR entry-point *capture* stays). The v2
escalating per-Journey Gem bonus (Initiate 25 / Adept 50 / Master 100) is retired:
recognition now rides Pillar Trophies + the Certificate. **KEPT:** Founder's First Week
onboarding.

## Documented exceptions (allowed hits: proper nouns / persisted identifiers)

These contain a retired *word* but are NOT the retired *term*; intentionally kept, and the
Phase-6 zero-hits grep carves them out:

- **Persisted identifiers** kept to avoid data harm: the `'field'` circle-rail key in saved
  `sidebar_order`, and the `journey.chorus:` reward-grant idempotency prefix. Renaming
  either orphans saved prefs / re-fires grants (commented in code).
- **Historical migration filenames** (e.g. `20260610000000_circle_field.sql`): immutable.
- **Deep Groove / N Deep: no longer exceptions (Rewards Economy v3, ADR-305).** With the
  Practice Shelf retired, these award proper nouns are removed; "Deep" stays fully retired.
- The day-3 streak milestone **Spark** (lib/streak.ts) and the **"Sparked"** seasonal badge
  predate the tier retirement and stay (milestone/badge names, not tiers). **Collision note
  (v3):** the new variable-bonus layer is also called **"Spark"** (the capped, low-frequency
  surprise bonus on top of base payouts): same word, three benign meanings (the milestone,
  the badge, the surprise-bonus layer); none is the retired *tier*.

## Collision guards (why no blind replace)

- **"current"**: retired as a tier; **Circle Current is now retired as a reward mechanic
  too** (ADR-305); still alive in time-sense columns (`current_season_*`) and React/JS
  `current` refs.
- **"quest"**: brand (The Quest) vs season instance. Schema only ever = season instance.
- **"field"**: retired as a game term; legitimate in form fields, DB field names, etc.
- **"agent"**: retired as a rank; alive in AI agents (`lib/studio/agent.ts`,
  `agent_actions`, Vera).
- **"initiate"/"adept"/"master"**: now the **season RANKS** (post-June-2026,
  completion-based); RETIRED as the practice-intensity tier they used to be
  (`practice_tiers` dropped). One meaning each going forward.
- **"luminary"**: fully retired as a season rank; the recruiter-ladder apex that
  reused it was renamed **Catalyst** (`lib/entry-points/leaderboard.ts`), and the
  recruiter reward **leaderboard** (Catalyst included) is now retired (ADR-305). Core QR
  entry-point *capture* stays; only the recruiter *reward board* is gone.
- **"channels"**: the focus-area feature only (ADR-864 broadened it from "forum
  only"); any Pillar-as-channel framing is still renamed.
- **"tune"**: "tune in" = the Channels verb; "tune out" / "tune back in" =
  Mindless (the On Air timer). Two dials, no collision.
- **"co-op"**: one meaning only, a Circle **Run** of a Journey (cohort, ADR-252).
  - **One exception ([ADR-2030](DECISIONS.md)):** in a legal line on a Fifth Seat surface, "co-op"
    may name the legal body, a California cooperative that is being formed. Prefer the full word,
    "cooperative". A legal line is small print that states a legal fact (what the body is, that a
    reservation is not a purchase): never a heading, a button, a label or a name for the program,
    which is the Fifth Seat. Everywhere else the rule above stands. Internal: the finance entity
    key `coop` is reserved for the paid phase and is not used yet.
- **"task"**: `crew_tasks` IS the canon Task entity: no new entity, no collision.
- **"payout"**: two meanings, and they never meet on one surface. The **rewards-economy payout**
  is Zaps and Gems (the large payout at completion, the per-log fallback, the Spark bonus layer) and
  belongs to member game copy. The **payout account** is Stripe Connect, real money to a bank, and
  belongs to operator money copy, which says *payout account*, *Receive payments* or *Manage
  payouts* rather than a bare "payout". See §Money in.
- **"live"/"static"**: retired only as the old status set; alive in live-location,
  Next.js static rendering, etc.

## Starter Circles (templates the community remixes)

- **Starter Circle**: the member-facing name for one of the staff-authored Circle
  blueprints (3 per Pillar) a leader adopts and runs. Operator surfaces call the
  same records **Circle Templates**. One concept, two audiences.
- **Start this Circle** (the button, owner 2026-12-09): adopting a Starter Circle
  into your own. Member-facing copy says "Start this Circle" and "make it yours";
  it never says Remix, blueprint or claim. Starting creates a private DRAFT you
  own; publishing makes a completely original live Circle (no template badge, no
  link back). **Remix** stays the internal name (remixTemplateAction, RemixButton,
  the operator-side "Remix it" field that lists variations) and the legacy
  sample-Circle surface.
- **Make it yours**: the friendly gloss for Remix (also the practice-template
  phrase). The modal heading. Not a separate action.
- **Claim**: kept only inside the Remix subtitle ("Claim this circle..."); no
  longer a standalone button label. The legacy sample-Circle claim is one surface
  of Remix.
- **draft / published**: a Circle lifecycle. `status='draft'` is owner-only
  (hidden from discovery); publishing flips it to `active`. Creating a Circle
  makes you a **Host**, which opens the Leadership tab (`/lead`).

## People's names (owner ruling, 2026-11-18)

- **Feargal Walsh** is always spelled "Feargal", on every surface and in every doc, however the name is typed in a request. Title: Experience and Technology, Frequency. `pnpm check:canon` fails on the common misspellings (Feargul, Fergal, Fergul).
- **Daniel Tyack**. Title: Founder and Architect, Frequency.
