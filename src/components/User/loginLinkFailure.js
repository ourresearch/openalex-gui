// Did users-api refuse this emailed login link, or did the login call just not go through? (oxjob #4346)
//
// POST /users/magic-login answers 401 for a link that is unknown, expired, used, or older than a newer one (and for a
// disabled account), and 400 when nothing usable is left of its token: only a new link helps. Anything else (no answer
// at all, a 5xx, a 429) says nothing about the link, so the person should press the button again.
export const loginLinkRefused = (e) => [400, 401].includes(e?.response?.status);

// Shown above the button, which stays there. It doesn't promise that the link still works: if only the answer got
// lost, the link is spent, and the next press says so.
export const NOT_THROUGH = "That didn't go through. Wait a few seconds and press the button again. "
  + 'If it keeps happening, try another browser or network (a phone hotspot, say).';
