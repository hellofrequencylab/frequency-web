import type { FetchLike } from '../lib/transport'
import { PgError, type Bridge, type Role } from './bridge'

// A small stand-in for the Supabase HTTP API over the disposable database. The app's REAL Supabase
// clients talk to it through fetch, so their query building, headers and error handling all run.
//
// It covers the PostgREST features the first-visit path uses and refuses the rest loudly. Nothing
// leaves the machine: a request to any other host throws, and is recorded in `refused`.

export interface FixtureUser {
  authId: string
  email: string
}

export interface RestDouble {
  fetch: FetchLike
  /** Hosts a caller tried to reach. No request was made. */
  readonly refused: string[]
  /** Reads and writes that hit a table, column or function this fixture does not have. */
  readonly missing: Set<string>
  /** Every other error Postgres returned to the app, expected or not. */
  readonly errors: string[]
  /** Requests using a PostgREST feature this double does not implement. */
  readonly unsupported: string[]
  /** Every request made, as `METHOD table` or `POST rpc name`. */
  readonly log: string[]
  /** Called before each request. Lets a race hold two clients at the same write. */
  before: ((method: string, name: string) => Promise<void>) | null
  /** Resolves when no request has been in flight for a short while. */
  idle(quietMs?: number): Promise<void>
}

class Unsupported extends Error {}

const ident = (name: string): string => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Unsupported(`identifier ${name}`)
  return `"${name}"`
}
const literal = (value: string): string => `'${value.replaceAll("'", "''")}'`

function splitTop(list: string): string[] {
  const parts: string[] = []
  let depth = 0
  let inQuote = false
  let current = ''
  for (const ch of list) {
    if (ch === '"') inQuote = !inQuote
    if (!inQuote && ch === '(') depth++
    if (!inQuote && ch === ')') depth--
    if (ch === ',' && depth === 0 && !inQuote) {
      parts.push(current)
      current = ''
    } else current += ch
  }
  if (current) parts.push(current)
  return parts
}

/** `col` or `col->>key`, qualified by its table. */
function column(table: string, name: string): string {
  if (name === 'metadata->refund') return `${ident(table)}."metadata" -> 'refund'`
  const [base, key, ...rest] = name.split('->>')
  if (rest.length) throw new Unsupported(`path ${name}`)
  const col = `${ident(table)}.${ident(base!)}`
  return key === undefined ? col : `${col} ->> ${literal(key)}`
}

function selectList(table: string, select: string): string {
  return splitTop(select).map((item) => {
    if (item === '*') return `${ident(table)}.*`
    const embed = /^(?:(\w+):)?(\w+)!(\w+)\((.*)\)$/.exec(item)
    if (embed) {
      const [, alias, target, foreignKey, inner] = embed
      return `(select row_to_json(e) from (select ${selectList(target!, inner!)} from public.${ident(target!)}`
        + ` where ${ident(target!)}.id = ${ident(table)}.${ident(foreignKey!)}) e) as ${ident(alias ?? target!)}`
    }
    if (item.includes('(')) throw new Unsupported(`embed ${item}`)
    const [first, second] = item.split(':') as [string, string?]
    const name = second ?? first
    return `${column(table, name)} as ${ident(second ? first : name.split('->>').at(-1)!)}`
  }).join(', ')
}

const COMPARE: Record<string, string> = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }

function condition(table: string, name: string, raw: string): string {
  const negate = raw.startsWith('not.')
  const spec = negate ? raw.slice(4) : raw
  const dot = spec.indexOf('.')
  const op = spec.slice(0, dot)
  const value = spec.slice(dot + 1)
  const col = column(table, name)
  let sql: string
  if (COMPARE[op]) sql = `${col} ${COMPARE[op]} ${literal(value)}`
  else if (op === 'is' && ['null', 'true', 'false'].includes(value)) sql = `${col} is ${value}`
  else if (op === 'like' || op === 'ilike') sql = `${col} ${op} ${literal(value.replaceAll('*', '%'))}`
  else if (op === 'in' && /^\([\s\S]*\)$/.test(value)) {
    const items = splitTop(value.slice(1, -1)).map((v) => literal(v.replace(/^"([\s\S]*)"$/, '$1')))
    sql = items.length ? `${col} in (${items.join(', ')})` : 'false'
  } else throw new Unsupported(`filter ${name}=${raw}`)
  return negate ? `not (${sql})` : sql
}

const CONTROL = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

function whereClause(table: string, query: URLSearchParams): string {
  const parts = [...query].filter(([k]) => !CONTROL.has(k)).map(([k, v]) => {
    if (k !== 'or') return condition(table, k, v)
    return `(${splitTop(v.replace(/^\(([\s\S]*)\)$/, '$1')).map((term) => {
      if (/^(?:and|or)\(/.test(term)) throw new Unsupported(`nested ${term}`)
      const dot = term.indexOf('.')
      return condition(table, term.slice(0, dot), term.slice(dot + 1))
    }).join(' or ')})`
  })
  return parts.length ? ` where ${parts.join(' and ')}` : ''
}

function orderAndLimit(table: string, query: URLSearchParams): string {
  const order = query.get('order')
  const terms = order ? splitTop(order).map((t) => {
    const [name, ...mods] = t.split('.')
    if (mods.some((m) => !['asc', 'desc', 'nullsfirst', 'nullslast'].includes(m))) throw new Unsupported(`order ${t}`)
    return `${column(table, name!)} ${mods.join(' ').replace('nullsfirst', 'nulls first').replace('nullslast', 'nulls last')}`
  }) : []
  const whole = (name: string) => {
    const v = query.get(name)
    if (v !== null && !/^\d+$/.test(v)) throw new Unsupported(`${name}=${v}`)
    return v === null ? '' : ` ${name} ${v}`
  }
  return `${terms.length ? ` order by ${terms.join(', ')}` : ''}${whole('limit')}${whole('offset')}`
}

type Row = Record<string, unknown>

/** The SQL for one table request. Reads and returning writes give one JSON cell. */
export function tableSql(method: string, table: string, query: URLSearchParams, prefer: string, body: unknown): string {
  const t = ident(table)
  const cols = selectList(table, query.get('select') ?? '*')
  const where = whereClause(table, query)
  if (method === 'GET' || method === 'HEAD') {
    const count = prefer.includes('count=') ? `(select count(*) from public.${t}${where})` : 'null'
    const rows = method === 'HEAD' ? `'[]'::json`
      : `(select coalesce(json_agg(r), '[]') from (select ${cols} from public.${t}${where}${orderAndLimit(table, query)}) r)`
    return `select json_build_object('rows', ${rows}, 'count', ${count})`
  }
  let write: string
  if (method === 'DELETE') write = `delete from public.${t}${where}`
  else if (method === 'PATCH') {
    const keys = Object.keys(body as Row).map(ident)
    write = `update public.${t} set ${keys.map((k) => `${k} = b.${k}`).join(', ')}`
      + ` from json_populate_record(null::public.${t}, ${literal(JSON.stringify(body))}) b${where}`
  } else if (method === 'POST') {
    const rows = (Array.isArray(body) ? body : [body]) as Row[]
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].map(ident)
    write = `insert into public.${t} (${keys.join(', ')}) select ${keys.join(', ')}`
      + ` from json_populate_recordset(null::public.${t}, ${literal(JSON.stringify(rows))})`
    if (prefer.includes('resolution=')) {
      const target = query.get('on_conflict')
      const on = target ? ` (${target.split(',').map(ident).join(', ')})` : ''
      if (prefer.includes('ignore-duplicates')) write += ` on conflict${on} do nothing`
      else if (!target) throw new Unsupported('merge without on_conflict')
      else write += ` on conflict${on} do update set ${keys.map((k) => `${k} = excluded.${k}`).join(', ')}`
    }
  } else throw new Unsupported(method)
  if (!prefer.includes('return=representation')) return write
  return `with w as (${write} returning ${t}.*) select json_build_object('rows',`
    + ` (select coalesce(json_agg(r), '[]') from (select ${cols} from w as ${t}) r), 'count', null)`
}

function functionSql(name: string, args: Row, returns: string | null): string {
  const value = (v: unknown) => (v === null || v === undefined ? 'null' : literal(typeof v === 'object' ? JSON.stringify(v) : String(v)))
  const call = `public.${ident(name)}(${Object.entries(args).map(([k, v]) => `${ident(k)} => ${value(v)}`).join(', ')})`
  if (returns === 'void') return `select ${call}`
  if (returns === 'set') return `select coalesce(json_agg(r), '[]') from ${call} r`
  return `select to_json(${call})`
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

/** The status PostgREST gives for a Postgres error, for the codes this path can meet. */
const statusFor = (code: string) =>
  ({ '42501': 403, '42P01': 404, '42883': 404, '23503': 409, '23505': 409 })[code] ?? (code.startsWith('XX') ? 500 : 400)

export function createRestDouble(opts: {
  bridge: Bridge
  baseUrl: string
  anonKey: string
  serviceKey: string
  /** Access token to user. */
  users: ReadonlyMap<string, FixtureUser>
}): RestDouble {
  const refused: string[] = []
  const missing = new Set<string>()
  const errors: string[] = []
  const log: string[] = []
  const unsupported: string[] = []
  const returns = new Map<string, string | null>()
  let inFlight = 0
  let lastDone = performance.now()

  const identify = (headers: Headers): { role: Role; user: FixtureUser | null } | null => {
    const token = headers.get('authorization')?.replace(/^Bearer /i, '') || headers.get('apikey') || ''
    if (token === opts.serviceKey) return { role: 'service_role', user: null }
    if (token === opts.anonKey) return { role: 'anon', user: null }
    const user = opts.users.get(token)
    return user ? { role: 'authenticated', user } : null
  }
  const userJson = (u: FixtureUser) => ({
    id: u.authId, aud: 'authenticated', role: 'authenticated', email: u.email,
    app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  })

  async function answer(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const who = identify(request.headers)
    if (!who) return json(401, { message: 'unknown token', code: 'PGRST301' })

    if (url.pathname === '/auth/v1/user') return who.user ? json(200, userJson(who.user)) : json(401, { message: 'no user' })
    if (url.pathname.startsWith('/auth/v1/admin/users/') && who.role === 'service_role') {
      const found = [...opts.users.values()].find((u) => u.authId === url.pathname.split('/').at(-1))
      return found ? json(200, userJson(found)) : json(404, { message: 'User not found' })
    }

    const route = /^\/rest\/v1\/(rpc\/)?([a-z0-9_]+)$/.exec(url.pathname)
    if (!route) throw new Unsupported(`${request.method} ${url.pathname}`)
    const [, isRpc, name] = route as unknown as [string, string | undefined, string]
    const prefer = request.headers.get('prefer') ?? ''
    const text = await request.text()
    const body: unknown = text ? JSON.parse(text) : {}
    try {
      if (isRpc) {
        if (request.method !== 'POST') throw new Unsupported(`rpc over ${request.method}`)
        if (!returns.has(name)) {
          returns.set(name, await opts.bridge.one(
            `select case when proretset then 'set' else prorettype::regtype::text end from pg_proc`
            + ` where proname = ${literal(name)} and pronamespace = 'public'::regnamespace limit 1`))
        }
        const rows = await opts.bridge.request(who.role, who.user?.authId ?? null, functionSql(name, body as Row, returns.get(name)!))
        const cell = rows[0]?.[0]
        return returns.get(name) === 'void' ? json(204, null) : json(200, cell ? JSON.parse(cell) : null)
      }
      const rows = await opts.bridge.request(who.role, who.user?.authId ?? null, tableSql(request.method, name, url.searchParams, prefer, body))
      const write = !['GET', 'HEAD'].includes(request.method)
      if (write && !prefer.includes('return=representation')) return json(request.method === 'POST' ? 201 : 204, null)
      const result = JSON.parse(rows[0]![0]!) as { rows: Row[]; count: number | null }
      const range = { 'content-range': `${result.rows.length ? `0-${result.rows.length - 1}` : '*'}/${result.count ?? '*'}` }
      if (request.headers.get('accept')?.includes('vnd.pgrst.object')) {
        if (result.rows.length !== 1) {
          return json(406, { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: `The result contains ${result.rows.length} rows`, hint: null })
        }
        return json(200, result.rows[0], range)
      }
      if (request.method === 'HEAD') return new Response(null, { status: 200, headers: range })
      return json(200, result.rows, range)
    } catch (error) {
      if (!(error instanceof PgError)) throw error
      const label = `${isRpc ? 'rpc ' : ''}${name}`
      // PostgREST answers from its schema cache, so a missing function or table has its own code.
      const absent = isRpc && error.code === '42883' && returns.get(name) === null ? 'PGRST202'
        : !isRpc && error.code === '42P01' ? 'PGRST205' : null
      if (absent || ['42P01', '42703', '42883'].includes(error.code)) missing.add(`${label}: ${error.message}`)
      else errors.push(`${error.code} ${label}: ${error.message}`)
      return json(absent ? 404 : statusFor(error.code), { code: absent ?? error.code, message: error.message, details: null, hint: null })
    }
  }

  const double: RestDouble = {
    refused,
    missing,
    errors,
    unsupported,
    log,
    before: null,
    async fetch(input, init) {
      const request = new Request(input, init)
      if (new URL(request.url).origin !== new URL(opts.baseUrl).origin) {
        refused.push(new URL(request.url).host)
        throw new TypeError('fetch failed (first-visit harness: only the local fixture may be reached)')
      }
      inFlight++
      try {
        const name = new URL(request.url).pathname.split('/').at(-1)!
        log.push(`${request.method} ${request.url.includes('/rpc/') ? 'rpc ' : ''}${name}`)
        await double.before?.(request.method, name)
        return await answer(request)
      } catch (error) {
        if (!(error instanceof Unsupported)) throw error
        unsupported.push(`${request.method} ${new URL(request.url).pathname}: ${error.message}`)
        return json(501, { code: 'HARNESS', message: `not supported by the harness: ${error.message}` })
      } finally {
        inFlight--
        lastDone = performance.now()
      }
    },
    async idle(quietMs = 60) {
      while (inFlight > 0 || performance.now() - lastDone < quietMs) await new Promise((r) => setTimeout(r, 10))
    },
  }
  return double
}
