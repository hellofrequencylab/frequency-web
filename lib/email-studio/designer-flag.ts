import { envFlag } from '@/lib/env/string'

// EMAIL-174: which designer a loaded email opens in. 'v3' = the redesigned designer (screens D3, D4, D5), on while
// EMAIL_DESIGNER_V3_ENABLED is set. Read by the two email loaders, so every canvas door follows one switch.
export function designerVersion(): 'v3' | undefined {
  return envFlag('EMAIL_DESIGNER_V3_ENABLED') ? 'v3' : undefined
}
