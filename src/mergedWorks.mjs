// The one switch for the 9 Feb 2027 merge (oxjob #1437): the works list stops leaving out the expansion corpus.
// true = the site says nothing about a corpus and expects the API's default to be every work. Flip it together with
// the API's WORKS_DEFAULT_CORPUS=all; flip it back to undo. `?preview=merged` turns it on for one page.
// (.mjs so that Node code, companyPages.mjs, can load it too.)
export const WORKS_MERGED = false;

// How many works, in the copy of the home page, its meta description and the 404 page. Parts of other works stop
// counting with the merge: 387.8 million on 1 Jan 2027, where corpus=all says 451.6 million.
export const WORKS_TOTAL_WORDS = WORKS_MERGED ? 'nearly 400 million' : 'half a billion';
