import { randomUUID } from 'node:crypto'
import { createMailSink } from '../lib/mail-sink'
import type { FetchLike } from '../lib/transport'
import { openBridge, type Bridge } from './bridge'
import { backgroundDone, inBrowser, newBrowser, type Browser } from './next-doubles'
import { createRestDouble, type FixtureUser, type RestDouble } from './rest'
import { loadSchema } from './schema'

// A fictional studio on a disposable database. Every name and address here is invented.

const BASE_URL = 'https://fixture.example.test'
const ANON_KEY = 'fixture-anon-key'
const SERVICE_KEY = 'fixture-service-key-not-a-real-secret-000'

/** Test-only settings. None of these is a real credential, and no provider key is ever set. */
export const FIXTURE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: BASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  NEXT_PUBLIC_SITE_URL: 'https://app.example.test',
  NEXT_PUBLIC_APP_URL: 'https://app.example.test',
  TICKET_PASS_SECRET: 'fixture-pass-secret',
  UNSUBSCRIBE_SECRET: 'fixture-unsubscribe-secret',
  LOYALTY_ENABLED: 'true',
} as const

export interface Person {
  id: string
  authId: string
  email: string
  browser: Browser
}

export interface EventFixture {
  id: string
  slug: string
}

export interface World {
  db: Bridge
  rest: RestDouble
  mail: ReturnType<typeof createMailSink>
  /** Swap the network under the app, for example for a transport double over `rest.fetch`. */
  network: { fetch: FetchLike }
  person(handle: string, opts?: { webRole?: string }): Promise<Person>
  space(slug: string, owner: Person): Promise<string>
  join(spaceId: string, who: Person, role: string): Promise<void>
  event(slug: string, host: Person, opts: { spaceId?: string; startsAt: Date; capacity?: number }): Promise<EventFixture>
  eventCode(event: EventFixture, by: Person): Promise<string>
  /** Run server code as a person. */
  as<T>(who: Person | Browser, run: () => Promise<T>): Promise<T>
  /** Wait for background work, then move queued emails into the sink. */
  settle(): Promise<void>
  close(): Promise<void>
}

const q = (value: string) => `'${value.replaceAll("'", "''")}'`

export async function openWorld(): Promise<World> {
  const db = await openBridge()
  try {
    await loadSchema(db)
    await db.sql(`
      grant usage on schema public, extensions, auth to anon, authenticated, service_role;
      grant all on all tables in schema public to service_role;
      grant select on public.events, public.event_ticket_types, public.event_rsvps, public.profiles to anon, authenticated;
      grant insert, update, delete on public.event_rsvps to authenticated`)
    // The hosted service_role skips row security. Roles here are shared by the whole cluster, so
    // the same effect comes from one policy per table in this database only.
    await db.sql(`do $$ declare t record; begin
      for t in select tablename from pg_tables where schemaname = 'public' loop
        execute format('create policy fixture_service_role on public.%I to service_role using (true) with check (true)', t.tablename);
      end loop; end $$`)
  } catch (error) {
    await db.close()
    throw error
  }

  const users = new Map<string, FixtureUser>()
  const rest = createRestDouble({ bridge: db, baseUrl: BASE_URL, anonKey: ANON_KEY, serviceKey: SERVICE_KEY, users })
  const mail = createMailSink()
  const network = { fetch: rest.fetch }
  const insert = async (sql: string) => (await db.one(sql))!

  return {
    db, rest, mail, network,
    async person(handle, opts = {}) {
      const authId = randomUUID()
      const email = `${handle}@example.test`
      await db.sql(`insert into auth.users (id, email) values (${q(authId)}, ${q(email)})`)
      const id = await insert(`insert into public.profiles (auth_user_id, display_name, handle, web_role)
        values (${q(authId)}, ${q(`Local ${handle}`)}, ${q(handle)}, ${q(opts.webRole ?? 'none')}) returning id`)
      const token = `fixture-token-${authId}`
      users.set(token, { authId, email })
      const session = JSON.stringify({
        access_token: token, refresh_token: 'fixture', token_type: 'bearer', expires_in: 3600,
        expires_at: 4102444800, user: { id: authId, email, aud: 'authenticated' },
      })
      const browser = newBrowser({ 'sb-fixture-auth-token': `base64-${Buffer.from(session).toString('base64url')}` })
      return { id, authId, email, browser }
    },
    space: (slug, owner) => insert(`insert into public.spaces (slug, name, owner_profile_id)
      values (${q(slug)}, 'Sample Studio', ${q(owner.id)}) returning id`),
    async join(spaceId, who, role) {
      await db.sql(`insert into public.space_members (space_id, profile_id, role, status)
        values (${q(spaceId)}, ${q(who.id)}, ${q(role)}, 'active')`)
    },
    async event(slug, host, opts) {
      const ends = new Date(opts.startsAt.getTime() + 2 * 3_600_000)
      const space = opts.spaceId ? q(opts.spaceId) : 'null'
      const id = await insert(`insert into public.events
        (slug, title, host_id, scope_type, scope_id, space_id, starts_at, ends_at, time_zone, capacity, visibility)
        values (${q(slug)}, 'Sample Open Evening', ${q(host.id)}, ${opts.spaceId ? "'space'" : "'public'"}, ${opts.spaceId ? space : 'gen_random_uuid()'},
          ${space}, ${q(opts.startsAt.toISOString())}, ${q(ends.toISOString())}, 'UTC', ${opts.capacity ?? 'null'}, 'public') returning id`)
      return { id, slug }
    },
    eventCode: async (event, by) => {
      const slug = `door${event.id.slice(0, 6)}`
      await db.sql(`insert into public.qr_codes (slug, title, destination_type, event_id, created_by)
        values (${q(slug)}, 'Printed door code', 'event', ${q(event.id)}, ${q(by.id)})`)
      return slug
    },
    as: (who, run) => inBrowser('browser' in who ? who.browser : who, run),
    async settle() {
      await backgroundDone()
      await rest.idle()
      const rows = await db.sql(`update public.notification_queue set status = 'done'
        where kind = 'email' and status = 'pending' returning payload::text`)
      for (const [payload] of rows) mail.record(JSON.parse(payload!))
    },
    close: () => db.close(),
  }
}
