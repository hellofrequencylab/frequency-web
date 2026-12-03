// LIVE-3057: the Marketing page (Email Studio) renders. #5950 had the server page call isMarketingView from the
// 'use client' workspace module, so every load of /admin/crm/marketing threw in production ("This view didn't load").
import { readFileSync } from 'node:fs'
const page = readFileSync('app/(main)/admin/crm/marketing/page.tsx', 'utf8')
const ws = readFileSync('components/admin/crm/marketing-workspace.tsx', 'utf8')
const bad = []
if (/import \{[^}]*\bisMarketingView\b[^}]*\} from '@\/components\/admin\/crm\/marketing-workspace'/.test(page)) bad.push('the server page still calls isMarketingView from the client workspace module')
if (/export const isMarketingView/.test(ws)) bad.push('isMarketingView still lives in the client module, where a server caller breaks the page')
if (!/from '@\/lib\/messaging\/marketing-view'/.test(page)) bad.push('the page does not read the view check from the shared module')
if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
console.log('ok: the Marketing page reads its view check from a server-safe module')
