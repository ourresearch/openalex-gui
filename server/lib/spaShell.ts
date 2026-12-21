// The way out of a server render: the visitor gets the plain app shell and the browser renders the page.
import { setResponseHeader } from 'h3'

// Set by server/lib/ssrFallback.ts when it asks for a page again after its server render failed.
export const SPA_FALLBACK_HEADER = 'x-openalex-ssr-fallback'

export function spaShell(event: any, why: string) {
  event.context.nuxt ||= {}
  event.context.nuxt.noSSR = true
  setResponseHeader(event, 'x-openalex-render', `spa; ${why}`)
  // Never cached, or crawlers keep getting the shell.
  setResponseHeader(event, 'cache-control', 'no-cache')
}
