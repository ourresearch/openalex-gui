// Quotation marks and parentheses with no partner in a search (oxjob #3396).
//
// The API drops a mark with no partner and runs the rest: `policy AND (challenge OR barrier`
// found 3,023,608 works against 1,015,696 with its `)` (13 Dec 2026), and nothing on the page
// said so. This reads the text the way the API does (pair_quotes and pair_parens in
// openalex-elastic-api core/search.py), so the note shows when a mark was dropped.

const unescaped = (text, i) => text[i - 1] !== '\\';

function positionsOf(text, chars) {
  const found = [];
  for (let i = 0; i < text.length; i++) {
    if (chars.includes(text[i]) && unescaped(text, i)) found.push(i);
  }
  return found;
}

// Only an odd count leaves a quote over. A quote followed by a letter or digit can't close a phrase.
function strayQuotes(text) {
  const quotes = positionsOf(text, '"');
  const stray = new Set();
  if (quotes.length % 2 === 0) return stray;
  let openAt = null;
  for (const i of quotes) {
    if (openAt === null) openAt = i;
    else if (/^[\p{L}\p{N}]/u.test(text.slice(i + 1))) stray.add(i);
    else openAt = null;
  }
  if (openAt !== null) stray.add(openAt);
  return stray;
}

export function strayMarks(search) {
  const text = String(search ?? '').replace(/[“”„‟]/g, '"');
  const quotes = strayQuotes(text);
  let open = 0;
  let parens = 0;
  let inQuote = false;
  for (const i of positionsOf(text, '"()')) {
    if (text[i] === '"') inQuote = quotes.has(i) ? inQuote : !inQuote;
    else if (inQuote) continue; // a parenthesis inside a phrase is text
    else if (text[i] === '(') open++;
    else if (open) open--;
    else parens++;
  }
  return { quotes: quotes.size, parens: parens + open };
}

// The AND, OR or NOT a search ends on (`climate AND`), which finds what `climate` does. Capitals
// only: a lowercase one is a word people type.
function lastOperator(search) {
  return String(search ?? '').replace(/[\s()]+$/, '').match(/\s(AND|OR|NOT)$/)?.[1];
}

/** What to tell the person who typed `search`: one sentence or two per kind of mark, [] when all pair up. */
export function strayMarkNotes(search) {
  const { quotes, parens } = strayMarks(search);
  const notes = [];
  if (quotes) {
    notes.push('A quotation mark has no partner, so it was ignored. To find an exact phrase, put one at each end.');
  }
  if (parens) {
    // Not "was ignored": the API drops the mark, while the page's own query may close the group at the end.
    notes.push(parens === 1
      ? 'A parenthesis has no partner, so these results may not be what you meant. Add the missing one to group your words.'
      : `${parens} parentheses have no partner, so these results may not be what you meant. Add the missing ones to group your words.`);
  }
  const operator = lastOperator(search);
  if (operator) notes.push(`${operator} has no word after it, so it was ignored.`);
  return notes;
}
