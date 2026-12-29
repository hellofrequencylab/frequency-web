// These loader hooks rely on the Node runtime's ESM/CommonJS interop.
// Opt in only versions verified against the native compiler namespace.
export function supportsCompilerStartup(version = process.versions.node) {
  return version === '22.23.4' || version === '22.24.0'
}
