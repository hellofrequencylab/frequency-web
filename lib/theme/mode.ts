// The MODE law, light vs dark, in one pure place.
//
// THE LAW (owner, 2026-12-22, ADR-2033): "I want all apps and pages on the member surfaces to be light
// theme. Dark theme for marketing pages." So the `.dark` class never goes on <html>:
//
//   • Member surfaces (the app shell, admin, Settings, /discover and the public detail pages, the
//     induction, sign-in) are LIGHT for everyone, whatever a member once stored in `freq-theme`.
//   • Marketing pages are DARK, and always were, by their SURFACE rather than by mode: the public site
//     shell paints `data-surface="stage"` (components/frequency/site/shell/site-shell.tsx) with the
//     Stage's own tokens. Mode never decided that, so removing dark mode cannot lighten them.
//   • Space websites and Spotlights wear their owner's theme and never read `.dark`.
//
// This replaces the 2026-09-11 law (ADR-1323: an account could choose light, dark or system, with
// /discover-on-a-phone and the induction pinned light). The member's old `freq-theme` value is not
// erased, only no longer read, and the avatar-menu and Settings light/dark controls are gone.
//
// PURE: no React, no next/*, no DOM, no server imports, so the root layout (a Server Component), the
// proxy and the unit test can all read one file.

import { DESIGN_PREVIEW_KEY, SITE_DESIGN, designDef } from './design'

/* ── Storage ──────────────────────────────────────────────────────────────── */

/** The skin-preview key the bootstrap also applies (`data-skin` on <html>). */
export const SKIN_STORAGE_KEY = 'freq-skin'

/* ── The browser-chrome literal ───────────────────────────────────────────── */

// The pre-paint script runs BEFORE CSS, so `<meta name="theme-color">` cannot read a CSS variable and
// the value has to exist as a literal somewhere. It belongs to the design system this deploy wears
// (lib/theme/design.ts, ADR-1737) and mirrors that design's light `--color-canvas`.
/** Mirrors `--color-canvas` (light) of the active design. */
export const THEME_COLOR_LIGHT = designDef(SITE_DESIGN).chrome.light

/* ── The account signal ───────────────────────────────────────────────────── */

/**
 * The non-httpOnly marker the proxy writes beside the session (`fq_acct=1`), cleared on the first
 * request after sign-out. It lets client chrome that cannot await an auth round trip (the public site
 * header's signed-in links) guess whether this browser belongs to someone with an account.
 *
 * ⚠️ PRESENTATIONAL, NOT A CREDENTIAL. Anyone can type it into their own cookie jar. It is never read
 * for authorization: real access is decided by the session cookie, server-side, every time.
 */
export const ACCOUNT_COOKIE = 'fq_acct'

/** Read the account marker out of a raw `document.cookie` / `Cookie:` string. Fails closed. */
export function hasAccountSignal(cookieString: string | null | undefined): boolean {
  if (!cookieString) return false
  return new RegExp(`(?:^|;\\s*)${ACCOUNT_COOKIE}=1(?:;|$)`).test(cookieString)
}

/* ── The pre-paint bootstrap ──────────────────────────────────────────────── */

/**
 * The inline script app/layout.tsx runs synchronously in <head>, before the first paint. Mode is
 * always light, so its job is small: make sure no stale `.dark` survives, paint the light browser
 * chrome, apply a stored skin preview, and clear the retired `?design=` preview key (SCAN-850).
 *
 * It is a STRING because it runs before any bundle loads. Its SHA-256 is allowed by the CSP
 * (lib/security/csp-nonce.ts hashes this exact export), and the body is wrapped in try/catch so a
 * locked-down storage jar can never take the document down with it.
 */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{
var d=document.documentElement;
d.classList.remove('dark');
var m=document.querySelector('meta[name="theme-color"]');
if(!m){m=document.createElement('meta');m.setAttribute('name','theme-color');document.head.appendChild(m);}
m.setAttribute('content',${JSON.stringify(THEME_COLOR_LIGHT)});
var skin=localStorage.getItem(${JSON.stringify(SKIN_STORAGE_KEY)});if(skin){d.setAttribute('data-skin',skin);}
localStorage.removeItem(${JSON.stringify(DESIGN_PREVIEW_KEY)});
}catch(e){}})();`
