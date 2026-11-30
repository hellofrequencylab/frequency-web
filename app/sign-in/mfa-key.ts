/** The setup key in groups of four (ABCD EFGH ...), the way authenticator apps show and accept it. */
export function groupKey(secret: string): string {
  return secret.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')
}
