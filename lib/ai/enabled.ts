// Is AI configured? The env switch and the gateway settings on their own, with no Anthropic SDK behind
// them, so a page that only asks "is AI on" does not carry the SDK into its server function
// (scripts/check-build-budget.mjs). lib/ai/client.ts re-exports both.

import { envFlag } from '../env/string.ts'

/**
 * Gateway config, read once from the env. The flag is AI_GATEWAY_URL:
 *  - unset  ⇒ direct Anthropic (default; current behavior, no change).
 *  - set    ⇒ route the SDK through the gateway baseURL. The gateway speaks the
 *             Anthropic Messages API, so the SDK, models registry, and every call
 *             shape stay identical; only the transport (host + auth header) swaps.
 *
 * AI_GATEWAY_API_KEY (optional) authenticates to the gateway; when omitted we reuse
 * ANTHROPIC_API_KEY so an existing key keeps working through the gateway.
 */
interface GatewayConfig {
  baseURL: string
  apiKey: string
}

export function resolveGateway(): GatewayConfig | null {
  const baseURL = process.env.AI_GATEWAY_URL?.trim()
  if (!baseURL) return null
  const apiKey = process.env.AI_GATEWAY_API_KEY?.trim() || process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) return null
  return { baseURL, apiKey }
}

/** Is AI usable right now? (a client is configured and not env-disabled). True when
 *  either the direct Anthropic key or the gateway is configured. */
export function aiEnabled(): boolean {
  if (envFlag('AI_DISABLED')) return false
  return !!process.env.ANTHROPIC_API_KEY || !!resolveGateway()
}
