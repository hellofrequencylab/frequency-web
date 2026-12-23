import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import path from 'node:path'

// Starts test/local-db/harness_bridge.py and gives a test a disposable PostgreSQL database.

export type Role = 'anon' | 'authenticated' | 'service_role'
export type Rows = (string | null)[][]

export class PgError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

export interface Bridge {
  /** Run SQL as the fixture owner: setup and assertions only. */
  sql(text: string): Promise<Rows>
  /** The first cell of the first row. */
  one(text: string): Promise<string | null>
  migration(suffix: string): Promise<string>
  /** One transaction as an API role, on its own session. */
  request(role: Role, sub: string | null, sql: string): Promise<Rows>
  close(): Promise<void>
}

type Reply = { id: number; rows?: Rows; error?: { code: string; message: string } }

export async function openBridge(): Promise<Bridge> {
  const child = spawn('python3', [path.join(process.cwd(), 'test/local-db/harness_bridge.py')], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PGFIX_DIR: process.env.PGFIX_DIR } as unknown as NodeJS.ProcessEnv,
  })
  const waiting = new Map<number, { resolve(rows: Rows): void; reject(e: Error): void }>()
  let stderr = ''
  let nextId = 1
  child.stderr.on('data', (d) => { stderr += String(d) })
  child.stdin.on('error', () => {})
  const exited = new Promise<void>((resolve) => child.once('close', () => resolve()))

  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    void exited.then(() => {
      const gone = new Error(`database bridge stopped: ${stderr.trim() || 'no message'}`)
      reject(gone)
      for (const w of waiting.values()) w.reject(gone)
      waiting.clear()
    })
    createInterface({ input: child.stdout }).on('line', (line) => {
      const message = JSON.parse(line) as Reply & { ready?: boolean }
      if (message.ready) return resolve()
      const w = waiting.get(message.id)
      waiting.delete(message.id)
      if (message.error) w?.reject(new PgError(message.error.code, message.error.message))
      else w?.resolve(message.rows ?? [])
    })
  })

  const send = (job: Record<string, unknown>) =>
    new Promise<Rows>((resolve, reject) => {
      const id = nextId++
      waiting.set(id, { resolve, reject })
      child.stdin.write(`${JSON.stringify({ id, ...job })}\n`)
    })

  return {
    sql: (sql) => send({ op: 'sql', sql }),
    one: async (sql) => (await send({ op: 'sql', sql }))[0]?.[0] ?? null,
    migration: async (suffix) => (await send({ op: 'migration', suffix }))[0]![0]!,
    request: (role, sub, sql) => send({ op: 'request', role, sub: sub ?? '', sql }),
    async close() {
      child.stdin.end()
      await exited
    },
  }
}
