// The CV entry a matched work came from, as one short line (oxjob #4529). Kept in its own module so it can be
// unit-tested (src/__tests__/cvEntryText.test.js).
//
// Add from CV listed each matched work by the work's own title only, so a person couldn't tell which line of their
// file had been matched to it, or see that it was a different publication with a similar title (ZD 31821: a
// conference abstract shown as her journal article). The parser sends the entry with each match (`cvPublication`:
// title, year, and, since #4529, venue and pages as the file wrote them).

export function cvEntryText(pub) {
  if (!pub || typeof pub !== 'object') return '';
  const clean = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  const title = clean(pub.title);
  const year = Number.isInteger(pub.year) ? ` (${pub.year})` : '';
  const venue = clean(pub.venue);
  let pages = clean(pub.pages);
  if (/^\d/.test(pages)) pages = `${/\d\s*[-‐‑‒–—]\s*\d/.test(pages) ? 'pp.' : 'p.'} ${pages}`;
  return [title ? `${title}${year}` : year.trim(), venue, pages].filter(Boolean).join(' · ');
}
