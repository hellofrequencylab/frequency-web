// Local planning only. Billing, operator pricing and access checks continue to use their existing config.
// The header and other client parts import this file, so it holds no prices and imports nothing. Sentences
// that name a price are in ./preview-copy.ts, which reads the plan catalog.
export const planPreview = process.env.NODE_ENV === 'development' &&
  process.env.NEXT_PUBLIC_APP_URL === 'http://localhost:3000'
export const calculatorPath = '/pricing#plans'
export const catalogPath = '/pricing#app-catalog'
export const previewCta = 'Build your plan'
