# Tickets, the door scanner and wallet passes

> Status lives in [`docs/BUILD-BACKLOG.json`](BUILD-BACKLOG.json) (rows LIVE-4170 to LIVE-4173). This doc explains the work; it does not track it.

Owner ask (2026-12-16): every registration gets a ticket with a QR; staff scan it in the web app to
check people in; someone who registered but has not paid can pay at the door; tickets go in Apple
Wallet and Google Wallet.

## What already existed

| Piece | Where |
|---|---|
| Seats: member and guest RSVPs, paid and comped tickets | `event_rsvps`, `event_tickets` |
| Host attendance mark on a seat | `lib/events/attendance.ts`, Manage roster |
| One door QR per event (guests check themselves in) | `lib/events/door-code.ts` |
| "Pay the $X at the door" line on priced RSVP events | `lib/events/public-join-door.ts` |
| Google Wallet save link (member card), switched off | `lib/wallet/google.ts`, `GOOGLE_WALLET_*` unset |
| Camera QR decode (BarcodeDetector, jsQR on iPhone) | `components/scan/scanner.tsx` |

## Phases

| Phase | Row | What |
|---|---|---|
| 1 | LIVE-4170 | Ticket pass per seat + host door scanner. See EVENTS-SYSTEM 2026-12-16. |
| 2 | LIVE-4171 | Pay at the door from the "Owes" screen: a Stripe checkout QR the guest pays on their own phone (the event's own ticket checkout, no migration), plus a cash button. A cash record on the seat is not built. |
| 3 | LIVE-4172 | Add to Google Wallet (EventTicket pass, `lib/wallet/google.ts` extended). Shows once `GOOGLE_WALLET_*` is set. |
| 4 | LIVE-4173 | Add to Apple Wallet: a signed `.pkpass` (pass.json, images, manifest, PKCS#7 signature with the Pass Type ID certificate). Needs the Apple Developer account first. |

## Wallet setup the owner does once

**Google Wallet (free).** Google Pay & Wallet Console: create the issuer, request publishing access.
Google Cloud: a service account with the Wallet API enabled, its key added to the issuer as a user.
Vercel: `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_SA_EMAIL`, `GOOGLE_WALLET_SA_PRIVATE_KEY`.

**Apple Wallet (Apple Developer Program, $99 a year).** Certificates, Identifiers & Profiles: a Pass
Type ID (for example `pass.com.frequencylocal.ticket`) and its certificate; export it with its key as
a `.p12`, plus Apple's WWDR G4 certificate. Vercel: `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`,
`APPLE_PASS_CERT_P12` (base64), `APPLE_PASS_CERT_PASSWORD`. Ties to OWN-090 (the same account the iOS
app needs).

Both buttons stay hidden until their settings are present, so nothing breaks while they are owed.
