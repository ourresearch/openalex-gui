// The name a new account gets from the two boxes on the sign-up form (oxjob #4381). With one box, 3 in 10 people typed
// only a first name, and we couldn't look for their author profile.
const clean = (s) => (s || '').trim().replace(/\s+/g, ' ');

// Some people type their whole name in the first box and then their last name again: "David Kim" + "Kim" is "David Kim".
export function fullName(first, last) {
  const f = clean(first);
  const l = clean(last);
  if (!f || !l) return f || l;
  return f.toLowerCase().endsWith(` ${l.toLowerCase()}`) ? f : `${f} ${l}`;
}
