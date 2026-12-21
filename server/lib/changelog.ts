// The changelog's entries, read from the Help Center site and kept in memory (oxjob #3133).
// A failed read serves the last good copy, so the page never depends on the other site being up.
const FEED_URL = process.env.CHANGELOG_FEED_URL || 'https://help.openalex.org/changelog/feed.json'
const FRESH_MS = 5 * 60_000
const RETRY_MS = 30_000

type Feed = { updated: string | null, entries: any[] }

export function createFeedReader({ url = FEED_URL, fetcher = fetch, now = Date.now } = {}) {
  let feed: Feed | null = null
  let nextRead = 0
  let reading: Promise<void> | null = null

  async function read() {
    try {
      const res = await fetcher(url, { signal: AbortSignal.timeout(3000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const got = await res.json() as Feed
      if (!Array.isArray(got?.entries)) throw new Error('no entries in the feed')
      feed = got
      nextRead = now() + FRESH_MS
    } catch (err) {
      console.error('changelog feed not read', url, err)
      nextRead = now() + RETRY_MS
    }
  }

  // Waits only when there is nothing to show yet; otherwise refreshes behind the request.
  return async function getFeed(): Promise<Feed | null> {
    if (now() >= nextRead) {
      reading ||= read().finally(() => { reading = null })
      if (!feed) await reading
    }
    return feed
  }
}

export const getChangelog = createFeedReader()
