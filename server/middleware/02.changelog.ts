// oxjob #3133: /changelog and /changelog/<slug> are rendered on the server, so search engines and AI
// assistants read them; /changelog.json and /changelog/rss.xml are the same entries as data. Runs before
// 03.paths, which 404s paths that look like files.
import { defineEventHandler, getRequestHeader, setResponseHeader, setResponseStatus } from 'h3'
import { pageFor, rssXml } from '../../src/changelog.mjs'
import { getChangelog } from '../lib/changelog'
import { SPA_FALLBACK_HEADER, spaShell } from '../lib/spaShell'

const DATA: Record<string, { type: string, body: (feed: any) => string }> = {
  '/changelog.json': { type: 'application/json; charset=utf-8', body: JSON.stringify },
  '/changelog/rss.xml': { type: 'application/rss+xml; charset=utf-8', body: rssXml },
}

export default defineEventHandler(async (event) => {
  const path = event.path.split('?')[0]
  if (!path.startsWith('/changelog') || (event.method !== 'GET' && event.method !== 'HEAD')) return

  const data = DATA[path]
  if (data) {
    const feed = await getChangelog()
    setResponseHeader(event, 'content-type', data.type)
    setResponseHeader(event, 'cache-control', feed ? 'public, max-age=300, s-maxage=300' : 'no-store')
    if (!feed) setResponseStatus(event, 503)
    return feed ? data.body(feed) : ''
  }

  const page = /^\/changelog(?:\/([^/]+))?\/?$/.exec(path)
  if (!page) return path.startsWith('/changelog/') ? spaShell(event, 'changelog, no such page') : undefined
  if (getRequestHeader(event, SPA_FALLBACK_HEADER)) return spaShell(event, 'changelog render failed')
  const feed = await getChangelog()
  if (!feed) return spaShell(event, 'changelog not read')

  event.context.oxChangelog = pageFor(feed.entries, page[1])
  if (!event.context.oxChangelog) setResponseStatus(event, 404)
  setResponseHeader(event, 'x-openalex-render', 'ssr; changelog') // lets server/lib/ssrFallback.ts step in
})
