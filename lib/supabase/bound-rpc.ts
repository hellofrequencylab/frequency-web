/** A client's `rpc`, bound to it and given the shape the caller names, for a function the generated types
 *  do not describe well enough. Binding the typed method makes tsc resolve every database function at once,
 *  which it gives up on (TS2589), so the client comes in untyped. */
export function boundRpc<T>(client: unknown): T {
  const c = client as { rpc: (...args: unknown[]) => unknown }
  return c.rpc.bind(c) as T
}
