// The words AND, OR and NOT in the affiliation editor's search box (oxjob #3120).
//
// The editor sends the box's text as `q` to the API's /raw-affiliation-strings, an Elasticsearch
// simple_query_string with default_operator AND. It reads `-word` as NOT and `a | b` as OR, but
// takes the words AND, OR and NOT as words to find: "Bases Corpus Langage NOT Nice" found 0 rows,
// "Bases Corpus Langage -Nice" 62 (8 Dec 2026). So, before sending, the editor rewrites them:
//   NOT x -> -x     a OR b -> a | b     a AND b -> a b
// Only upper-case words standing alone, outside quotes, become operators, the way the main search
// reads them; "not", "or" and "Physics and Astronomy" stay words. A word stays a word where it
// can't be an operator: a NOT or OR with nothing after it ("Portland OR"), an AND or OR with
// nothing before it, or an OR or AND after a comma, as in a pasted address ("Eugene, OR 97403":
// read as OR it took the pasted string's matches from 4,423 to 11,185).
// Done here, not in the API, because scripts send whole raw affiliation strings as `q`.

const TOKEN = /\s+|[-+]?"[^"]*"?(?:~\d*)?|[()]|[^\s()"]+/g;
const OPERATOR = new Set(['AND', 'OR', 'NOT']);

const isSpace = (t) => /^\s/.test(t);

// Can the token end the operand before an AND or OR?
function endsOperand(t) {
  return t != null && !OPERATOR.has(t) && t !== '(' && !/^[|+-]+$/.test(t) && !t.endsWith(',');
}

// Can the token start the operand after an AND, OR or NOT?
function startsOperand(t, allowNot) {
  if (t == null || t === ')' || /^[|+]+$/.test(t)) return false;
  if (t === 'NOT') return allowNot;
  return !OPERATOR.has(t);
}

export function booleanWordsToSimpleQuery(q) {
  const text = String(q ?? '');
  const tokens = text.match(TOKEN) || [];
  const out = [];
  let prev = null; // the last token written that isn't a space
  let negateNext = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (isSpace(t)) {
      out.push(t);
      continue;
    }
    let j = i + 1;
    while (j < tokens.length && isSpace(tokens[j])) j++;
    const next = tokens[j] ?? null;

    if (t === 'NOT' && startsOperand(next, false)) {
      negateNext = true;
      i = j - 1; // drop the spaces after NOT: "NOT Nice" -> "-Nice"
      continue;
    }
    if ((t === 'OR' || t === 'AND') && endsOperand(prev) && startsOperand(next, true)) {
      if (t === 'OR') {
        out.push('|');
        prev = '|';
      } else if (isSpace(out[out.length - 1] ?? '')) {
        out.pop(); // AND is what the search does anyway: drop the word and a space beside it
      }
      continue;
    }
    prev = negateNext ? `-${t}` : t;
    out.push(prev);
    negateNext = false;
  }
  return out.join('');
}
