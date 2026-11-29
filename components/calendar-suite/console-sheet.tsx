// THE SUITE'S STYLESHEET, OUTSIDE THE CONSOLE (LIVE-2570). The calendar suite's styles live in the console
// sheet (app/themes/frequency/admin-pages.css, `.cal-*`), which the console shell loads and a Space's
// public pages do not. The Admin view on the Space's own Calendar tab draws the same suite there, so it
// mounts this beside it. Pages load it through next/dynamic, so the sheet arrives only when an admin is
// looking and a visitor's Calendar tab never downloads it.
import '@/app/themes/active/admin-pages'

export default function ConsoleSheet() {
  return null
}
