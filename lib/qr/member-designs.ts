'use server'

import { createHash } from 'node:crypto'
import { z } from 'zod'
import { getCachedUser, getMyProfileId } from '@/lib/auth'
import { privateQrFiles } from '@/lib/mindmap-studio/private-maps'
import { readStaticDesign, type StaticDesign } from './static-design'

type Command = {type:'list'} | {type:'check'} | {type:'save'; design: StaticDesign} | {type:'remove'; id:string}
type Reply = {ok:true; items: {id:string;design:StaticDesign}[]} | {ok:false; error:string}
const failed: Reply = { ok:false, error:'Could not confirm the library change. Refresh your library and check before retrying.' }
const digest = (value: StaticDesign) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const namePattern = /^[a-f0-9]{64}\.txt$/

// authz-ok: recheck the authenticated user and active profile on every call, then scope every path to that user.
// WHY THE SERVICE-ROLE CLIENT: library-files denies direct user reads. Same private bucket as privateMaps.
// Only portable static designs ever enter this namespace. No managed link, redirect, image, or scan record.
export async function memberDesigns(profile: string, command: Command): Promise<Reply> {
  try {
    const user = await getCachedUser()
    if (!user || !z.string().uuid().safeParse(user.id).success || !profile || await getMyProfileId() !== profile)
      return {ok:false, error:'Your account changed. Refresh before continuing.'}
    if (command.type === 'check') return {ok:true,items:[]}
    const docs = await privateQrFiles(profile)
    if (!docs || docs.public !== false || docs.prefix !== 'qr-studio/' + user.id) return failed
    const result = await docs.list()
    if (result.error || !result.data || result.data.some(row => !namePattern.test(row.name))) return failed
    const files = new Set(result.data.map(row => row.name))
    if (command.type === 'remove') {
      const name = command.id + '.txt'
      if (typeof command.id !== 'string' || !files.has(name)) return failed
      const removed = await docs.remove(name)
      if (removed.error || removed.data?.length !== 1) return failed
      files.delete(name)
    } else if (command.type === 'save') {
      const design = readStaticDesign(command.design)
      if (!design) return {ok:false, error:'Please check the QR address and image size.'}
      const name = digest(design) + '.txt'
      if (!files.has(name)) {
        if (files.size >= 100) return {ok:false, error:'Remove an older QR design before adding another.'}
        const saved = await docs.add(name, JSON.stringify(design), {upsert: false})
        if (saved.error) return failed
        files.add(name)
      }
    } else if (command.type !== 'list') return failed
    const items: {id:string;design:StaticDesign}[] = []
    const names = Array.from(files)
    for (let i=0;i<names.length;i+=5) {
      const chunk = await Promise.all(names.slice(i,i+5).map(async name => {
        const read = await docs.read(name)
        if (read.error || !read.data || read.data.size > 8192) throw Error('Invalid copy')
        const design = readStaticDesign(JSON.parse(await read.data.text()))
        if (!design || digest(design)+'.txt' !== name) throw Error('Invalid design')
        return {id:name.slice(0,-4),design}
      }))
      items.push(...chunk)
    }
    return {ok:true, items}
  } catch { return failed }
}
