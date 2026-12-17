# Exclusive theme licences

Status lives in [`docs/BUILD-BACKLOG.json`](BUILD-BACKLOG.json) (rows LIVE-4200 onward), not here. This page explains the
design. The owner-facing design doc is https://claude.ai/artifact/CEBjZxtbKCJkhwFTYD3fVC.

It is a one-time promo, "Own This Theme!" (owner 2026-12-16: "be the first and only user with this theme. Once it's
claimed, it cannot be used or purchased"), shown on /themes and each theme's page. Not a theme store.

Price (owner 2026-12-16, card): $997, one time.

Owner 2026-12-16: "if nobody is using the theme yet, or if it's not officially applied to a site, someone can purchase it
as an exclusive theme for themselves. This is a buy once and it's taken out of the library."

## The rule

A Space owner may buy a **public** website theme, once, paid to Frequency on the platform Stripe account, when **no Space
wears it** (`spaces.preferences.siteStyle.theme`, published or not). From the sale on:

- the theme leaves every public surface (/themes, the kit page, every picker, the create-a-space look step, the sitemap,
  llms.txt, share cards), and
- only the buying Space may wear it. The Space keeps it for good; if that Space is deleted the theme stays retired.

Owner 2026-12-16 (card): for sale are Bold, Cyber Witch, Network kit, Temple kit and Travel. The Travel demo Space
(`longtabletrips`, owned by @frequency) does not block a sale; on a Travel sale it moves to New World. Mindless and Honey
(`free-human`) stay off sale because house sites wear them.

CHANGED (owner 2026-12-16 22:01-22:06Z, LIVE-4242): "Bold: Not for Sale (Hearts on Fire parent)"; "None of the program sites
can be for sale, but people can use a version of them"; "Alloy is not for sale"; then "go" on the list Cyber Witch, Temple and
Travel, and "Honey can be for sale". For sale now: Cyber Witch, Honey, Temple kit and Travel. Network
is off (The Group wears the kit after the merge), and Bold, Mindless, Wildheart, Meld, Celestial Table and Alloy are Program or
house looks: free to use, never sold. Wearers that do not count (`WEARERS_THAT_DO_NOT_COUNT` in `lib/theme/exclusive-sale.ts`):
the Travel demo (moves to New World on a sale), Royal Temple on the Temple kit, and Free Human Movement on Honey (keeps it).

ADDED (owner 2026-12-16, LIVE-4332): "For Sale: Craftsman". Craftsman, the public twin of a private client theme, joined the
list when it was offered.

Refund (owner 2026-12-16, card): a full refund within 14 days of the sale if the buyer has not published a site with the
theme; the theme then returns to the library. After that the sale is final.

Never for sale: New World (the default for new Spaces), the core Frequency theme (`frequency`), and every private theme in
`RETIRED_FROM_PICKERS` (`lib/theme/site-style.ts`). A theme someone only has in an editor draft does not block a sale; after
the sale that draft cannot be published with it.

## The record

`public.theme_exclusives` (migration `20270350100000_theme_exclusives.sql`), one row per attempt:

| status | meaning |
| :--- | :--- |
| `held` | a checkout is open; reserves the theme until `held_until` (30 minutes) |
| `sold` | paid; `space_id` owns the theme (null once that Space is gone, and the theme stays retired) |
| `refunded` | paid back inside the refund window; the theme returns to the library |
| `expired` | a hold that lapsed with no payment |

The partial unique index `theme_exclusives_one_live_idx` allows one `held` or `sold` row per theme, so two buyers can never
both pay. Writes are service role only. `public.sold_site_themes()` (SECURITY DEFINER, granted to anon) returns theme id and
owning Space id and nothing else.

## Where it is enforced

`lib/theme/exclusives.ts` `soldThemesFor(spaceId)` reads the sold list. Every **save** of a theme passes it to
`mayWearTheme(theme, slug, current, sold)`: `applyMegaTheme` (theme picks from every editor), the Identity and branding
form (`lib/spaces/profile-settings.ts`) and a page's own theme in the website editor (`saveWebsiteStyle`). A sold theme
may be worn only by its owner, or by a Space that already wears it. If the sold list cannot be read, the save **refuses**
("Could not check that theme. Try again.") and logs `[theme-exclusives]`, so an outage never lets a second Space take a sold
theme.

## Build order

1. Table, reader and save checks (LIVE-4200).
2. Public surfaces and pickers drop sold themes (LIVE-4201).
3. The one-button upsell (LIVE-4202, owner 2026-12-16: "The theme buyout upgrade should be a one button upsell"):
   `components/themes/own-this-theme-button.tsx` sits beside a theme the person has picked for their Space. It shows only
   when `themeOffer` says yes (switch on, one of the five, worn by no other Space, no live hold or sale), holds the theme
   for about 30 minutes, takes $997 on the page through `lib/billing/checkout-ui.ts`, and the webhook or the on-page
   settle turns the hold into the sale (`lib/theme/exclusive-sale.ts`). The buyer already wears or picked the theme, so
   nothing is applied for them; a Travel sale moves the demo to New World. Behind `THEME_EXCLUSIVES_ENABLED`
   (docs/RUNBOOKS.md). Where the button is placed (a pay-first Founder path is being designed) is decided in step 4.
4. Placement (LIVE-4204, owner card 2026-12-16 "Only after payment"): the button sits ONLY on the pay-first welcome
   step's look picker (`components/founder/theme-upsell-slot.tsx`, /spaces/<slug>/welcome), under the picked theme. No
   offer on /themes, the theme pages or the editor. The theme pages' kit cards became plain cards with one Start button
   (LIVE-4203, buy-path audit).
   MOVED (LIVE-4241, owner 2026-12-16 21:32Z: "Own this theme should come up at the final screen for choosing a theme.
   Make it an upsell."): the button now sits wherever an owner settles their look: the website editor's Pick your look
   sheet (above Open my site), the editor's Theme tab under the theme list, and Identity and branding under the Theme
   cards. It shows for the picked theme only, and only when that theme is on offer to the Space. Still no offer on
   /themes or the theme pages.
   FIXED (LIVE-4363): the website editor runs on the Space's own site host, where people are signed in by the site-admin
   pass, not the Frequency session. The offer check read only the session, so the editor never showed the button (found
   in the 2026-12-16 live check; Identity and branding worked). The server actions now also accept the site-admin pass
   via `authorizeWebsiteEditor(<request host>)`, read from the request, never from the client.
5. Refunds (LIVE-4231): /admin/money "Own This Theme! sales" lists every sale with a Refund button while the 14-day rule
   allows it (`lib/theme/exclusive-refund.ts`). Stripe refunds first, then the row becomes `refunded`.
6. Switch on after one live test purchase and refund, with the owner's go.
