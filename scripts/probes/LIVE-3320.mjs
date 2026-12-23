#!/usr/bin/env node
// LIVE-3320 (owner 2026-12-09, "establish a program library for admin to manage the back end of any program ... all
// assets should have filler spots and the entire thing should be a template for any program"): the Program Library.
// /admin/program-library lists every Program (a Channel with a blueprint) with Chapters, kit progress and open to-dos;
// /admin/program-library/<slug> shows the shared kit template (every slot shows filler until written), the blueprint,
// the Chapters and the Program's to-do list (its linked Space Plan), with a button that starts the standard list.
// Fails on ce52acc2, where no Program Library, kit template or kit table existed.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const kit = read('lib/programs/kit.ts')
const data = read('lib/programs/library-data.ts')
const index = read('app/(main)/admin/program-library/page.tsx')
const detail = read('app/(main)/admin/program-library/[slug]/page.tsx')
const nav = read('lib/nav/studio.ts')
const sql = read('supabase/migrations/20270348960000_program_kit_items.sql')
const bad = []
if (!/export const PROGRAM_KIT\b/.test(kit) || !/\{program\}/.test(kit) || !/export function kitView/.test(kit)) bad.push('no shared kit template with filler')
if (!/export const PROGRAM_TODO_TEMPLATE/.test(kit)) bad.push('no standard Program to-do list')
if (!/create table if not exists public\.program_kit_items/.test(sql)) bad.push('no program_kit_items table')
if (!/export async function listLibraryPrograms/.test(data) || !/export async function startProgramPlan/.test(data)) bad.push('no Program Library data layer')
if (!/listLibraryPrograms\(await libraryReaderFor\(caller\)\)/.test(index)) bad.push('no Program Library list page')
if (!/<KitSlotForm/.test(detail) || !/<StartPlanButton/.test(detail)) bad.push('no per-Program kit and to-do page')
if (!/href: '\/admin\/program-library'/.test(nav)) bad.push('Program Library is not in the admin menu')
if (bad.length) { console.error(`LIVE-3320 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3320 ok: the Program Library gives every Program the same kit template, its Chapters and its to-do list.')
