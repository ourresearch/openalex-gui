// The changelog's entries, read from the Help Center site and kept in memory (oxjob #3133).
// A copy older than five minutes is never shown before a new read is tried, so an entry taken down stays down;
// the old copy is shown only while the Help Center can't be read.
const FEED_URL = process.env.CHANGELOG_FEED_URL || 'https://help.openalex.org/changelog/feed.json'
const FRESH_MS = 5 * 60_000
const RETRY_MS = 30_000 // after a failed read, serve the old copy this long before trying again
const TIMEOUT_MS = 10_000 // a busy server's event loop made 3 s reads time out (21 Dec)

type Feed = { updated: string | null, entries: any[] }

export function createFeedReader({ url = FEED_URL, fetcher = fetch, now = Date.now } = {}) {
  let feed: Feed | null = null
  let readAt = -Infinity
  let triedAt = -Infinity
  let reading: Promise<void> | null = null

  async function read() {
    triedAt = now()
    try {
      const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const got = await res.json() as Feed
      if (!Array.isArray(got?.entries)) throw new Error('no entries in the feed')
      feed = got
      readAt = now()
    } catch (err) {
      console.error('changelog feed not read', url, err)
    }
  }

  return async function getFeed(): Promise<Feed | null> {
    if (now() - readAt >= FRESH_MS && now() - triedAt >= RETRY_MS) await (reading ||= read().finally(() => { reading = null }))
    return feed
  }
}

export const getChangelog = createFeedReader()
