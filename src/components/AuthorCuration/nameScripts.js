// Script-aware name folding for the add-works matcher (oxjob #1562).
//
// Why: the matcher used to keep only the letters a-z, so a byline written
// in Cyrillic, Greek, CJK or any other non-Latin script tokenized to
// nothing and could never match the claimant. A profile named
// "A. S. Ivanova" could not add a work signed "Иванова Анна Сергеевна",
// and a profile whose name is written in Cyrillic matched nothing at
// all. This module gives the matcher three things:
//   1. foldName: lowercases and strips Latin accents as before, but keeps
//      the letters of every other script intact (the API's phrase search
//      does not fold й or Greek accents, so the ladder must send them
//      as typed).
//   2. romanizations: Cyrillic (Russian and Ukrainian conventions) and
//      Greek written in Latin letters.
//   3. spellingKey: one coarse key per token that the common romanization
//      schemes share ("Pokrovskiy", "Pokrovskii", "Pokrovsky" and
//      "Покровский" all give "pokrovski"), so a byline and a profile name
//      written in different scripts still compare equal. The matcher only
//      compares keys across scripts: between two Latin names the key would
//      merge distinct names (Liu and Lu, Jiang and Yang).

// Relative path so audit scripts can load these helpers in plain Node.
import { EXTRA_FOLD } from '../../utils/highlightTerms.js';

const LATIN_MARKS_RE = /(\p{Script=Latin})\p{M}+/gu;
const GREEK_MARKS_RE = /(\p{Script=Greek})\p{M}+/gu;

// Latin letters that NFD does not decompose into base + accent, folded
// the way the API's search folds them. Before #1562 they were dropped
// outright ("Łukasz" -> "ukasz", "Đức" -> "uc"), which the API's phrase
// search never matches.
const LATIN_FOLD_RE = new RegExp(`[${Object.keys(EXTRA_FOLD).join('')}]`, 'g');

// A letter of a script other than Latin. Common and Inherited letters are
// shared across scripts and don't count: the modifier apostrophe in
// "OʼNeill" is a Common letter.
const NON_LATIN_LETTER_RE = /[^\P{L}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;

// Lowercase; strip accents from Latin letters only; fold the Latin
// letters NFD leaves alone. Letters of other scripts pass through
// unchanged (precomposed, NFC; toLowerCase writes Greek final sigma as ς,
// which is also how the API's phrase search wants it).
export function foldName(name) {
  return (name || '')
    .normalize('NFD')
    .replace(LATIN_MARKS_RE, '$1')
    .normalize('NFC')
    .toLowerCase()
    .replace(LATIN_FOLD_RE, c => EXTRA_FOLD[c]);
}

export function hasNonLatinLetters(name) {
  return NON_LATIN_LETTER_RE.test(name || '');
}

const mapChars = (token, map) => [...token].map(c => map[c] ?? c).join('');

// --- Cyrillic -------------------------------------------------------------
// Russian, after the 2013 passport / Library of Congress conventions; the
// spelling key then absorbs the y/j/i, kh/h, ts/c, ch/č... differences of
// the other schemes. Serbian, Macedonian and Belarusian letters included.
const CYRILLIC_RU = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'iu', я: 'ia',
  ѐ: 'e', ѝ: 'i', є: 'ie', і: 'i', ї: 'i', ґ: 'g', ў: 'u', ђ: 'dj',
  ј: 'j', љ: 'lj', њ: 'nj', ћ: 'c', џ: 'dz', ѓ: 'g', ќ: 'k', ѕ: 'dz',
};
// Ukrainian national romanization differs where the key notices: г is h
// (Hryhorii, not Grigorii).
const CYRILLIC_UK = { ...CYRILLIC_RU, г: 'h' };
const CYRILLIC_RE = /\p{Script=Cyrillic}/u;

// --- Greek ----------------------------------------------------------------
// ELOT 743 style. αυ/ευ read af/ef before a voiceless consonant or at the
// end, else av/ev; χ comes in two flavours, ch and h (Christos, Hristos).
const GREEK_LETTERS = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i',
  κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's',
  τ: 't', υ: 'y', φ: 'f', ψ: 'ps', ω: 'o',
};
const GREEK_RE = /\p{Script=Greek}/u;

function romanizeGreek(token, chi) {
  const t = token.normalize('NFD').replace(GREEK_MARKS_RE, '$1').normalize('NFC')
    .replace(/^μπ/, 'b').replace(/^ντ/, 'd').replace(/^γκ/, 'g')
    .replace(/ου/g, 'ou')
    .replace(/([αεη])υ(?=[κπτχφθσςξψ]|$)/g, '$1f')
    .replace(/([αεη])υ/g, '$1v')
    .replace(/γγ/g, 'ng').replace(/γκ/g, 'ng').replace(/γχ/g, `n${chi}`)
    .replace(/γξ/g, 'nx').replace(/χ/g, chi);
  return mapChars(t, GREEK_LETTERS);
}

// Every Latin-letter reading of one (already folded) token: the token
// itself when it has no Cyrillic or Greek, else one string per scheme.
export function romanizations(token) {
  let out = [token];
  if (CYRILLIC_RE.test(token)) {
    out = [mapChars(token, CYRILLIC_RU), mapChars(token, CYRILLIC_UK)];
  } else if (GREEK_RE.test(token)) {
    out = [romanizeGreek(token, 'ch'), romanizeGreek(token, 'h')];
  }
  return [...new Set(out)];
}

// Coarse key that the common romanization schemes of one name share.
// The matcher compares keys only between names in different scripts, and
// only in its spelling-insensitive pass, which runs when the exact cascade
// found no strict or initials match. The first letter keeps its identity
// (bar y/j -> i and a word-initial ye -> e) so that initials still line up
// with full names.
export function spellingKey(token) {
  let t = token
    .replace(/x/g, 'ks')
    .replace(/ck/g, 'k')
    // A hard c is k (Greek κ, Cyrillic к written c: Comoutos, Nicolaos);
    // before h and z it is part of ch/cz, handled next.
    .replace(/c(?![ehiyz])/g, 'k')
    .replace(/szcz|shch|shtch/g, 's')
    .replace(/tsch|tch/g, 'c')
    .replace(/sch/g, 's')
    .replace(/ch|cz|ts|tz/g, 'c')
    .replace(/sh|sz/g, 's')
    .replace(/zh|dz/g, 'z')
    .replace(/kh/g, 'h')
    .replace(/th/g, 't')
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/ou/g, 'u')
    // Greek μπ and ντ are written mb/mp and nd/nt (Lambrakis, Lamprakis).
    .replace(/mb/g, 'mp')
    .replace(/nd/g, 'nt')
    .replace(/[yj]/g, 'i')
    .replace(/(.)\1+/g, '$1');
  // Cyrillic е after a vowel or at the start is often written ye/ie
  // (Yevgeny, Sergeyevich).
  t = t.replace(/^ie/, 'e');
  if (t.length > 1) t = t[0] + t.slice(1).replace(/ie/g, 'e');
  return t.replace(/(.)\1+/g, '$1');
}

// --- Arabic script (Arabic, Urdu, Persian) ---------------------------------
// oxjob #4530 (ZD 31536). Names in the Arabic script leave out the short
// vowels, so no romanization of one can be compared with a Latin spelling
// letter for letter: "سیدہ شمائلہ رباب" is Syeda Shumaila Rubab. Both
// spellings share the consonants, and the Arabic one's long vowels (ا, ی,
// و) must show in the Latin one between the same consonants. A word is read
// into parts:
//   cons: its consonants. Latin y, w and v are glides, not consonants, as
//     ی and و are in the script; sh, kh, gh and ch are one letter each, as
//     in the script; a word-final h sound is dropped on either side (Urdu
//     gol he for a final -a, ة, "Shah", "Saleh"); a doubled letter counts
//     once.
//   gaps: the vowels before, between and after them, as classes: 1 (a, ا,
//     آ), 2 (e, i, y, ی), 3 (o, u, w, v, و). An Arabic gap's classes must all
//     be in the Latin gap: "Hossein" fits "حسین", "Hassan" doesn't; "Mahmoud"
//     fits "محمود", "Mohammad" doesn't. A Latin vowel the script doesn't write
//     is free ("Mohammad", "محمد"). Hamza, ain and a word's first alef ask
//     for nothing.
//   start: A for a word that starts with a vowel (alef or ain: "Ali",
//     "Asadi", not "Saedy"); ~ for a Latin word that starts with s and a
//     consonant, which Persian writes with an alef first ("استوارت" Stuart).
//   end: I for a word that ends in -i (final ye: "Ahmadi", not "Ahmad";
//     "Rizvi"); ? for either: a Latin final -a, which Persian may write with
//     ye ("مجتبی" Mojtaba), and alef maksura, a final -a often typed for ye.
// Coarse on purpose: the matcher uses it only across scripts, as its very
// last rule, word order kept and one slot or refuse.
const ARABIC_RE = /\p{Script=Arabic}/u;
// Vowel signs, shadda, sukun, superscript alef, Quranic marks, tatweel.
const ARABIC_MARKS_RE = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g;
// A word-final h: hah, heh, Urdu gol he and its forms, ta marbuta, ae.
const ARABIC_FINAL_H_RE = /[\u062d\u0647\u06c1\u06be\u06c2\u06c3\u0629\u06d5]$/u;
// A word that starts with a vowel: alef (bare, madda, hamza above or below,
// wasla) or ain.
const ARABIC_INITIAL_VOWEL_RE = /^[\u0627\u0622\u0623\u0625\u0671\u0639]/u;
// Final -i: Persian/Urdu ye or Arabic ye.
const ARABIC_FINAL_I_RE = /[\u06cc\u064a]$/u;
const ARABIC_FINAL_MAKSURA = '\u0649';
// A word's first alef carries a short vowel: no class.
const ARABIC_CARRIER_ALEFS = '\u0627\u0623\u0625\u0671';
const ARABIC_SKELETON = {
  ب: 'b', پ: 'p', ت: 't', ٹ: 't', ط: 't', ث: 's', س: 's', ص: 's', ج: 'j',
  چ: 'C', ح: 'h', ه: 'h', ہ: 'h', ھ: 'h', ۂ: 'h', خ: 'X', د: 'd', ڈ: 'd',
  ذ: 'z', ز: 'z', ژ: 'z', ض: 'z', ظ: 'z', ر: 'r', ڑ: 'r', ش: 'S', غ: 'G',
  ف: 'f', ق: 'k', ک: 'k', ك: 'k', گ: 'g', ل: 'l', م: 'm', ن: 'n', ں: 'n',
};
const ARABIC_VOWEL_CLASS = { ا: '1', آ: '1', ی: '2', ي: '2', ى: '2', و: '3' };
const LATIN_VOWEL_CLASS = { a: '1', e: '2', i: '2', y: '2', o: '3', u: '3', w: '3', v: '3' };

export function hasArabicLetters(name) {
  return ARABIC_RE.test(name || '');
}

// Consonants and vowel gaps from a list of letters: `consonant(c)` gives a
// consonant's letter, `vowel(c, k)` a vowel's class ('' for none).
function skeletonParts(letters, consonant, vowel, start, end) {
  const cons = [];
  const gaps = [''];
  letters.forEach((c, k) => {
    const m = consonant(c);
    if (!m) {
      gaps[gaps.length - 1] += vowel(c, k);
    } else if (!(cons[cons.length - 1] === m && gaps[gaps.length - 1] === '')) {
      cons.push(m);
      gaps.push('');
    }
  });
  return cons.length ? { cons: cons.join(''), gaps, start, end } : null;
}

// The parts of one word written in the Arabic script, or null.
export function arabicSkeleton(token) {
  const word = (token || '').replace(ARABIC_MARKS_RE, '');
  let letters = [...word.replace(ARABIC_FINAL_H_RE, '')];
  let end = '';
  if (letters.length > 1 && ARABIC_FINAL_I_RE.test(word)) end = 'I';
  else if (letters.length > 1 && word.endsWith(ARABIC_FINAL_MAKSURA)) end = '?';
  if (end) letters = letters.slice(0, -1);
  const start = ARABIC_INITIAL_VOWEL_RE.test(word) ? 'A' : '';
  return skeletonParts(letters, c => ARABIC_SKELETON[c],
    (c, k) => (k === 0 && ARABIC_CARRIER_ALEFS.includes(c) ? '' : ARABIC_VOWEL_CLASS[c] || ''),
    start, end);
}

// The parts of one folded Latin word (a nameTokens token), or null.
export function latinSkeleton(token) {
  const t = (token || '').replace(/[^a-z]/g, '');
  const start = /^[aeiou]/.test(t) ? 'A' : /^s[^aeiouyh]/.test(t) ? '~' : '';
  const end = /(i|y|ee)$/.test(t) ? 'I' : /a$/.test(t) ? '?' : '';
  const letters = [...t
    .replace(/sh/g, 'S')
    .replace(/kh/g, 'X')
    .replace(/gh/g, 'G')
    .replace(/ch/g, 'C')
    .replace(/h$/, '')
    .replace(/[qc]/g, 'k')
    .replace(/x/g, 'ks')];
  return skeletonParts(letters, c => (LATIN_VOWEL_CLASS[c] ? '' : c),
    c => LATIN_VOWEL_CLASS[c] || '', start, end);
}

export function skeletonConsonants(parts) {
  return parts ? parts.cons.length : 0;
}

// An Arabic-script word (`arabicSkeleton`) and a Latin one (`latinSkeleton`)
// are the same word: the same consonants, every Arabic vowel class in the
// Latin gap at the same place, and marks that agree (~ and ? agree with
// either).
export function skeletonsMatch(arabic, latin) {
  if (!arabic || !latin || arabic.cons !== latin.cons) return false;
  const agree = (p, q, soft) => p === q || p === soft || q === soft;
  if (!agree(arabic.start, latin.start, '~') || !agree(arabic.end, latin.end, '?')) return false;
  return arabic.gaps.every((g, k) => [...g].every(c => latin.gaps[k].includes(c)));
}
