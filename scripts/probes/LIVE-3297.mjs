#!/usr/bin/env node
// LIVE-3297 (owner 2026-12-09, "this page is trash"): the Space Shop console is a sortable list with one full-page
// editor. Catalog has All/Live/Hidden/Archived tabs with counts, search, a type filter, a sort, a select-all bulk bar
// (publish, hide, Market on/off, archive, delete), and each row edits status and Market inline. Every item opens on its
// own page (settings/shop/items/<id>, settings/shop/items/new) with a sticky save bar. A status or Market change
// revalidates /market/<id>, so a just-published listing no longer serves a cached 404. Fails on 92e05f8c, where the
// Catalog was a stack of inline edit cards with no search, filter, sort or bulk action and the listing page stayed stale.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const dir = 'app/(main)/spaces/[slug]/settings/shop/'
const view = read('lib/commerce/catalog-view.ts')
const list = read(dir + 'catalog-list.tsx')
const tab = read(dir + 'catalog-tab.tsx')
const actions = read(dir + 'shop-actions.ts')
const form = read(dir + 'item-form.tsx')
const bad = []
if (!/export function applyCatalogQuery/.test(view) || !/price_low/.test(view)) bad.push('no catalog search/filter/sort helper')
if (!/<UnderlineTabs/.test(tab) || !/<CatalogToolbar/.test(tab)) bad.push('the Catalog has no status tabs or toolbar')
if (!/Select all/.test(list) || !/data-catalog-bulk/.test(list)) bad.push('the Catalog has no select-all bulk bar')
if (!/export async function bulkSpaceCatalogAction/.test(actions)) bad.push('no bulk catalog action')
if (!/revalidatePath\(`\/market\/\$\{id\}`\)/.test(actions)) bad.push('a status change does not refresh the listing page')
if (!existsSync(dir + 'items/[id]/page.tsx') || !existsSync(dir + 'items/new/page.tsx')) bad.push('items do not open on their own page')
if (!/data-item-save-bar/.test(form)) bad.push('the editor has no sticky save bar')
if (bad.length) { console.error(`LIVE-3297 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3297 ok: the Shop console is a searchable, sortable list with bulk actions and a full-page item editor.')
