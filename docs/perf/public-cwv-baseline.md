# Public pages: Core Web Vitals baseline (clean profile, production)

Status of the work this measures lives in [`docs/BUILD-BACKLOG.json`](../BUILD-BACKLOG.json) (SCAN-1218, SCAN-1205, SCAN-1265). This file is a dated reading, not a tracker. Re-measure by dispatching the `e2e-manual` workflow against `https://frequencylocal.com` with `base_url` set to production and replace the tables below.

## How it was taken

- **When:** first taken 2026-11-16, 19:23 to 19:41 UTC, against production `https://frequencylocal.com`; re-measured several times since (see Readings).
- **Run:** GitHub Actions `e2e-manual`, run 43938516828, job 133549442468 (`test/e2e/field-measure.spec.ts`, signed out, no stored state).
- **Profile:** a fresh browser context per load, so there is no warm cache, no cookie, and no stored side. Each figure is the median of 3 cold loads.
- **Throttled phone:** 390 px with 1.6 Mbps down, 750 kbps up, 150 ms latency and a 4x CPU slowdown (the same shape as Lighthouse's phone run). The unthrottled rows show the same pages on the runner's own link.
- **Bytes:** transfer size over the wire, with decoded script size in brackets.

## Readings

The current reading. The SCAN-1265 probe reads the `/the-quest` row of the throttled-phone table below, so a re-measure replaces these tables.

- **When:** 2026-12-02, 04:58 to 05:22 UTC, production after #5799 and #5843 (the Quest photo hint), workflow ref `0cb7e894`.
- **Run:** `e2e-manual` run 46813651604, job 143229817711, on production. The method is the same as the first reading. 237 passed, 0 failed.

### phone 390, throttled

| Page | TTFB ms | FCP ms | LCP ms | LCP element | CLS | Blocking ms | Script KB (decoded) | Image KB | Total KB | Requests | Console errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| / | 196 | 2344 | 2344 | img image | 0.001 | 2977 | 478 (1415) | 668 | 1442 | 61 | 0 |
| /pricing | 190 | 2292 | 2948 | div image | 0 | 1360 | 520 (1531) | 363 | 1159 | 62 | 0 |
| /the-community | 195 | 2648 | 3184 | img image | 0.001 | 1172 | 493 (1455) | 620 | 1376 | 63 | 0 |
| /discover | 189 | 1828 | 2252 | div image | 0 | 338 | 477 (1412) | 244 | 964 | 49 | 0 |
| /for/studios | 185 | 1624 | 1788 | h1 | 0.002 | 394 | 483 (1426) | 213 | 940 | 51 | 0 |
| /themes | 190 | 1472 | 1928 | h1 | 0 | 363 | 680 (2229) | 389 | 1456 | 73 | 0 |
| /about | 187 | 1640 | 2036 | img image | 0 | 240 | 492 (1451) | 242 | 977 | 49 | 0 |
| /spaces | 188 | 1864 | 2316 | div image | 0.001 | 369 | 493 (1455) | 335 | 1116 | 60 | 0 |
| /the-quest | 348 | 1920 | 2372 | img image | 0 | 323 | 478 (1414) | 248 | 995 | 54 | 0 |
| /create-a-space | 188 | 1544 | 1576 | h1 | 0 | 329 | 661 (2132) | 72 | 981 | 54 | 0 |

### phone 390

| Page | TTFB ms | FCP ms | LCP ms | LCP element | CLS | Blocking ms | Script KB (decoded) | Image KB | Total KB | Requests | Console errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| / | 49 | 388 | 388 | img image | 0 | 24 | 478 (1415) | 667 | 1442 | 61 | 0 |
| /pricing | 48 | 280 | 288 | div image | 0 | 14 | 520 (1531) | 454 | 1316 | 65 | 0 |
| /the-community | 49 | 276 | 276 | img image | 0 | 0 | 494 (1455) | 765 | 1780 | 70 | 0 |
| /discover | 50 | 312 | 312 | div image | 0 | 0 | 479 (1412) | 271 | 991 | 50 | 0 |
| /for/studios | 50 | 272 | 272 | h1 | 0 | 0 | 485 (1426) | 214 | 1017 | 53 | 0 |
| /themes | 49 | 280 | 300 | h1 | 0 | 0 | 681 (2229) | 387 | 1456 | 74 | 0 |
| /about | 49 | 252 | 308 | img image | 0 | 0 | 492 (1451) | 416 | 1161 | 54 | 0 |
| /spaces | 49 | 324 | 324 | div image | 0 | 0 | 494 (1455) | 410 | 1191 | 62 | 0 |
| /the-quest | 74 | 304 | 616 | img image | 0 | 0 | 479 (1414) | 379 | 1135 | 59 | 0 |
| /create-a-space | 48 | 368 | 368 | h1 | 0 | 0 | 662 (2132) | 71 | 981 | 54 | 0 |

### desktop 1280

| Page | TTFB ms | FCP ms | LCP ms | LCP element | CLS | Blocking ms | Script KB (decoded) | Image KB | Total KB | Requests | Console errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| / | 47 | 328 | 428 | div image | 0.002 | 54 | 478 (1415) | 533 | 1367 | 63 | 0 |
| /pricing | 50 | 360 | 360 | div image | 0 | 24 | 519 (1531) | 356 | 1266 | 70 | 0 |
| /the-community | 48 | 364 | 364 | h1 | 0 | 0 | 494 (1455) | 297 | 1080 | 74 | 0 |
| /discover | 46 | 340 | 340 | div image | 0 | 2 | 478 (1412) | 186 | 1015 | 55 | 0 |
| /for/studios | 49 | 364 | 364 | img image | 0.031 | 1 | 482 (1426) | 200 | 996 | 56 | 0 |
| /themes | 50 | 344 | 752 | div general-site.webp | 0 | 0 | 680 (2229) | 1214 | 2505 | 86 | 0 |
| /about | 49 | 272 | 272 | img image | 0 | 0 | 491 (1451) | 320 | 1108 | 57 | 0 |
| /spaces | 52 | 356 | 392 | div image | 0 | 0 | 493 (1455) | 342 | 1142 | 64 | 0 |
| /the-quest | 79 | 380 | 704 | img image | 0.001 | 0 | 480 (1414) | 365 | 1140 | 66 | 0 |
| /create-a-space | 47 | 416 | 416 | h1 | 0 | 0 | 662 (2132) | 61 | 964 | 58 | 0 |

## Change since the 2026-11-17 04:25 reading

SCAN-1265: the `/the-quest` redirect lands on `/features#f-zaps`, and the linked photo is its slow-phone LCP. #5799 moved that photo's preload from an inline script (which waits for every stylesheet) to an async hint script in `<head>`; #5843 fetches that hint at high priority, because an async script is fetched at low priority and Chrome held it behind the stylesheets and fonts. On this run the photo request starts 385 ms after the first byte (1648 ms on the run before #5843), loads in 1101 ms and paints 539 ms later. The other rows moved with the work of other rows since 11-17 (PERF-013, PERF-014, PERF-015, PERF-041 and others), not this one.

#### Slow phone (390, throttled)

| Page | LCP ms before → after | CLS before → after | Blocking ms before → after |
|---|---|---|---|
| / | 2332 → 2344 | 0.001 → 0.001 | 3309 → 2977 |
| /pricing | 2784 → 2948 | 0 → 0 | 1344 → 1360 |
| /the-community | 2776 → 3184 | 0.001 → 0.001 | 998 → 1172 |
| /discover | 1992 → 2252 | 0 → 0 | 357 → 338 |
| /for/studios | 1700 → 1788 | 0.002 → 0.002 | 452 → 394 |
| /themes | 1916 → 1928 | 0 → 0 | 409 → 363 |
| /about | 2028 → 2036 | 0 → 0 | 275 → 240 |
| /spaces | 2244 → 2316 | 0.001 → 0.001 | 363 → 369 |
| /the-quest | 4664 → 2372 | 0.001 → 0 | 314 → 323 |
| /create-a-space | 2264 → 1576 | 0 → 0 | 409 → 329 |

## Change since the 23:21 reading

The previous reading was run 43978441871 (2026-11-16, 23:21 UTC). Between the two:
- **#5146** starts the Quest landing photo from the top of the page.
- **#5149** stops the site effects layer re-reading styles once per section while it decorates. Run 44008066202 named that pass as about 1 s on /pricing and 0.5 s on /the-community.
- **#5150** loads Google Analytics after the page's load event.
- **#5151** rests the main-thread CSS animations on phones.
- **#5152** stops the pricing galaxy loop while it is off screen.
- **#5153** (platform thread) takes the unused DAWN branch off the front door.

Medians of 3 cold loads move by a few hundred milliseconds from run to run, so only the large moves below are results.

What this says:
- **Blocking, throttled phone:**
  - /pricing: 3.9 s to 1.3 s.
  - /the-community: 2.7 s to 1.0 s.
  - /: 4.4 s to 3.3 s.
  - /discover: 0.7 s to 0.4 s.
  - Every page is lower.
- **LCP:**
  - /pricing: 3.8 s to 2.8 s.
  - /the-community: 3.5 s to 2.8 s.
  - /discover: 2.9 s to 2.0 s.
  - /the-quest: 5.0 s to 4.7 s, still over the 4 s line, so the SCAN-1265 probe still fails, correctly.
- **What is left:** the Quest photo is limited by bandwidth (photo bytes against about 560 KB of script at 1.6 Mbps), not by when it is discovered. The home page still blocks for 3.3 s, mostly React startup and the remaining style work.

#### Slow phone (390, throttled)

| Page | LCP ms before → after | CLS before → after | Blocking ms before → after |
|---|---|---|---|
| / | 2484 → 2332 | 0.001 → 0.001 | 4372 → 3309 |
| /pricing | 3752 → 2784 | 0 → 0 | 3877 → 1344 |
| /the-community | 3500 → 2776 | 0.001 → 0.001 | 2730 → 998 |
| /discover | 2856 → 1992 | 0 → 0 | 688 → 357 |
| /for/studios | 1808 → 1700 | 0.002 → 0.002 | 756 → 452 |
| /themes | 1980 → 1916 | 0 → 0 | 561 → 409 |
| /about | 2044 → 2028 | 0 → 0 | 369 → 275 |
| /spaces | 2296 → 2244 | 0.001 → 0.001 | 534 → 363 |
| /the-quest | 5016 → 4664 | 0 → 0.001 | 414 → 314 |
| /create-a-space | 2436 → 2264 | 0 → 0 | 590 → 409 |

## Change since the #5102 reading

The #5102 reading was run 43957433438 (21:11 UTC). Between the two: #5123 preloads the /spaces and Discover hero stills, #5134 fetches the Quest landing photo during the parse, and #5136 puts the two lead /the-community collage photos at high priority. Other merges landed on main in the same window, and medians of 3 cold loads move by several hundred milliseconds run to run, so a move of a few hundred milliseconds on a page nothing here touched (/pricing, /) is spread, not a result. /about fell from 4.6 s to 2.0 s with no change aimed at it; it stays unexplained until a second run repeats it.

What this says: /spaces (-1.6 s) and /discover (-1.4 s) are the #5123 preloads and are now under 3 s. /the-community fell 0.9 s to 3.5 s. /the-quest barely moved (5.2 to 5.0 s): the photo request now starts at the parse, but the inline script sits after both half sections of a long page, so on a 1.6 Mbps link the parser reaches it late. The Quest is the page the SCAN-1265 probe reads, and it still fails.

#### Slow phone (390, throttled)

| Page | LCP ms before → after | CLS before → after | Blocking ms before → after |
|---|---|---|---|
| / | 2348 → 2484 | 0.001 → 0.001 | 3625 → 4372 |
| /pricing | 3324 → 3752 | 0 → 0 | 2974 → 3877 |
| /the-community | 4448 → 3500 | 0.001 → 0.001 | 1621 → 2730 |
| /discover | 4264 → 2856 | 0 → 0 | 840 → 688 |
| /for/studios | 1760 → 1808 | 0.002 → 0.002 | 567 → 756 |
| /themes | 1900 → 1980 | 0 → 0 | 361 → 561 |
| /about | 4592 → 2044 | 0 → 0 | 283 → 369 |
| /spaces | 3896 → 2296 | 0.001 → 0.001 | 482 → 534 |
| /the-quest | 5200 → 5016 | 0 → 0 | 301 → 414 |
| /create-a-space | 2272 → 2436 | 0 → 0 | 406 → 590 |

## Change since the first reading

The first reading was taken 2026-11-16, 19:23 to 19:41 UTC (run 43938516828), before #5102. LCP and CLS are medians of 3 cold loads, so single-page moves of a few hundred milliseconds are inside the run-to-run spread.

#### Slow phone (390, throttled)

| Page | LCP ms before → after | CLS before → after | Blocking ms before → after | Script KB after | Total KB after |
|---|---|---|---|---|---|
| / | 2404 → 2348 | 0.001 → 0.001 | 3785 → 3625 | 594 | 1450 |
| /pricing | 5628 → 3324 | 0 → 0 | 1671 → 2974 | 597 | 1320 |
| /the-community | 4456 → 4448 | 0.001 → 0.001 | 1292 → 1621 | 666 | 1543 |
| /discover | 4356 → 4264 | 0 → 0 | 347 → 840 | 664 | 1036 |
| /for/studios | 1728 → 1760 | 0.002 → 0.002 | 474 → 567 | 592 | 1056 |
| /themes | 1620 → 1900 | 0 → 0 | 316 → 361 | 750 | 2105 |
| /about | 4560 → 4592 | 0 → 0 | 198 → 283 | 662 | 1145 |
| /spaces | 3884 → 3896 | 0.001 → 0.001 | 335 → 482 | 663 | 1204 |
| /the-quest | 5280 → 5200 | 0.301 → 0 | 229 → 301 | 560 | 1147 |
| /create-a-space | 2252 → 2272 | 0 → 0 | 305 → 406 | 742 | 1403 |

#### Phone 390

| Page | LCP ms before → after | CLS before → after | Blocking ms before → after | Script KB after | Total KB after |
|---|---|---|---|---|---|
| / | 388 → 364 | 0 → 0 | 14 → 37 | 594 | 1560 |
| /pricing | 424 → 572 | 0 → 0 | 10 → 19 | 675 | 1461 |
| /the-community | 476 → 356 | 0 → 0 | 0 → 0 | 665 | 1687 |
| /discover | 440 → 308 | 0 → 0 | 0 → 0 | 664 | 1036 |
| /for/studios | 564 → 284 | 0 → 0 | 0 → 3 | 591 | 1128 |
| /themes | 640 → 632 | 0 → 0 | 0 → 0 | 753 | 2109 |
| /about | 280 → 236 | 0 → 0 | 0 → 0 | 661 | 1320 |
| /spaces | 380 → 328 | 0 → 0 | 0 → 0 | 663 | 1278 |
| /the-quest | 332 → 692 | 0 → 0 | 0 → 0 | 560 | 1344 |
| /create-a-space | 496 → 772 | 0 → 0 | 0 → 7 | 747 | 1466 |

#### Desktop 1280

| Page | LCP ms before → after | CLS before → after | Blocking ms before → after | Script KB after | Total KB after |
|---|---|---|---|---|---|
| / | 444 → 608 | 0.002 → 0.002 | 69 → 97 | 595 | 1650 |
| /pricing | 652 → 380 | 0 → 0 | 64 → 84 | 673 | 1419 |
| /the-community | 416 → 348 | 0 → 0 | 3 → 16 | 665 | 1231 |
| /discover | 392 → 364 | 0 → 0 | 0 → 0 | 663 | 1096 |
| /for/studios | 452 → 432 | 0.031 → 0.031 | 36 → 47 | 591 | 1116 |
| /themes | 660 → 720 | 0 → 0 | 3 → 0 | 754 | 2443 |
| /about | 268 → 308 | 0 → 0 | 0 → 0 | 658 | 1278 |
| /spaces | 400 → 432 | 0 → 0 | 2 → 14 | 663 | 1262 |
| /the-quest | 404 → 400 | 0.047 → 0.002 | 0 → 1 | 558 | 1191 |
| /create-a-space | 648 → 428 | 0.016 → 0.016 | 1 → 4 | 744 | 1291 |

What changed, and why:

- `/the-quest` CLS went from 0.301 to 0 on a throttled phone and from 0.047 to 0.002 on desktop, which is #5102's pre-paint panel open.
- `/pricing` throttled-phone LCP went from 5.6 s to 3.3 s, which is #5102's hero preload. The same change, measured on matching preview builds, went from 6.1 s to 3.2 s.
- `/spaces` and Discover get the same preload in #5123, which was not yet live for this run.

## Hydration (#418), SCAN-1205

The same run made 20 cold loads per page and viewport with a console listener on each:

| Page | Phone 390 | Desktop 1280 |
|---|---|---|
| /pricing | 0 hydration errors, 0 other console errors | 0, 0 |
| /the-community | 0, 0 | 0, 0 |
| / | 0, 0 | 0, 0 |

That is 0 in 120 cold loads on production. Together with the 2026-11-10 runs (0 in 24) and the 2026-11-16 server HTML diff (byte-stable within a deployment), the two #418s from the 2026-11-09 audit do not reproduce for a clean visitor.

## What the first reading said

1. **Script weight is about 0.56 to 0.75 MB over the wire** (1.7 to 2.5 MB decoded) on a clean signed-out load. The 2.1 to 3.5 MB read on 2026-11-16 in a signed-in browser was decoded size plus the member shell, not what a new visitor downloads.
2. **CLS is good everywhere except `/the-quest` on a throttled phone, at 0.301**, which is over the 0.25 "poor" line. Unthrottled it is 0 at 390 px and 0.047 at 1280 px, so something late-arriving shifts the page on slow links. Filed as SCAN-1265.
3. **Throttled phone LCP is over 4 s on six of ten pages.** The worst are `/pricing` (5.6 s, a background-image `div`), `/the-quest` (5.3 s), `/about` (4.6 s), `/the-community` (4.5 s) and `/discover` (4.4 s). Every one has an image as its LCP element. The pages whose LCP is an `h1` (`/for/studios`, `/themes`, `/create-a-space`) land at 1.6 to 2.3 s. Unthrottled, every page is under 0.9 s.
4. **Main-thread blocking on a throttled phone is highest on `/` (3.8 s, longest task 825 ms)**, then `/pricing` (1.7 s) and `/the-community` (1.3 s). The other seven pages are under 0.5 s with the same script bytes, so the home page's cost is its own work, not the shared shell.
5. **TTFB is 68 to 82 ms** (225 ms median on `/the-quest`). Server time is not the problem.

## What this run did not cover

Signed-in member surfaces were skipped (`PW_STORAGE_STATE` was not set), so nothing here speaks for `/feed`, the Space console or admin. Vercel Speed Insights field data (real visitors) is not included.
