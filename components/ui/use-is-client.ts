import { useSyncExternalStore } from 'react'

const emptySubscribe = () => () => {}

/** True on the client, false during SSR and the first hydration pass, without a setState in an effect.
 *  A portal waits for this, so hydration always matches the server's null. */
export function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )
}
