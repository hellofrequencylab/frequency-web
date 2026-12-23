import { AsyncLocalStorage } from 'node:async_hooks'

// Doubles for the three Next.js modules that need a running server: the request's cookies and
// headers, the cache tags, and work scheduled after the response. Used through vi.mock.

export interface Browser {
  cookies: Map<string, string>
  headers: Headers
}

const current = new AsyncLocalStorage<Browser>()
let background: Promise<unknown>[] = []

/** Run server code as one browser. Two browsers can be active at once without mixing. */
export const inBrowser = <T>(browser: Browser, run: () => Promise<T>): Promise<T> => current.run(browser, run)

export function newBrowser(cookies: Record<string, string> = {}): Browser {
  return {
    cookies: new Map(Object.entries(cookies)),
    // A real browser's agent string: the QR route does not count scans from automated agents.
    headers: new Headers({
      'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'x-forwarded-for': '192.0.2.10',
    }),
  }
}

function browser(): Browser {
  const b = current.getStore()
  if (!b) throw new Error('first-visit harness: server code ran outside a browser; wrap the call in inBrowser()')
  return b
}

export const headersModule = {
  headers: async () => browser().headers,
  cookies: async () => {
    const jar = browser().cookies
    return {
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      has: (name: string) => jar.has(name),
      set: (name: string, value: string) => void jar.set(name, value),
      delete: (name: string) => void jar.delete(name),
    }
  },
}

export const cacheModule = {
  revalidatePath: () => {},
  revalidateTag: () => {},
  updateTag: () => {},
  refresh: () => {},
  unstable_noStore: () => {},
  unstable_cache: <T>(fn: T): T => fn,
}

/** `after()` runs the work at once and keeps it, so a test can wait for it. */
export function after(work: Promise<unknown> | (() => unknown)): void {
  background.push(Promise.resolve(typeof work === 'function' ? Promise.resolve().then(work) : work).catch(() => {}))
}

export async function backgroundDone(): Promise<void> {
  while (background.length) {
    const batch = background
    background = []
    await Promise.all(batch)
  }
}
