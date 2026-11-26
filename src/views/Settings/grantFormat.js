// Small display helpers shared by the grant reporting pages (oxjob #2653).
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const shortAwardId = (id) => (String(id || '').match(/G\d+/i) || [''])[0].toUpperCase();

export function monthYear(date, year) {
  if (date && /^\d{4}-\d{2}/.test(date)) return `${MONTHS[+date.slice(5, 7) - 1]} ${date.slice(0, 4)}`;
  return year ? String(year) : '';
}

export function grantDates(award) {
  const start = monthYear(award.start_date, award.start_year);
  const end = monthYear(award.end_date, award.end_year);
  if (!start && !end) return '';
  return `${start || '?'} – ${end || ''}`.trim();
}

export function grantAmount(award) {
  if (award.amount == null) return '';
  const symbol = { GBP: '£', USD: '$', EUR: '€' }[award.currency];
  const n = Math.round(award.amount).toLocaleString('en-US');
  return symbol ? `${symbol}${n}` : `${n} ${award.currency || ''}`.trim();
}

export function workAuthors(work, max = 3) {
  const names = (work.authorships || []).map((a) => a.raw_author_name || a.author?.display_name).filter(Boolean);
  const shown = names.slice(0, max).join(', ');
  return names.length > max ? `${shown}, et al.` : shown;
}

export const workSource = (work) => work.primary_location?.source?.display_name || '';

const TYPES = { 'book-chapter': 'Book chapter', dissertation: 'Thesis', 'conference-abstract': 'Conference abstract' };
export const workType = (t) => TYPES[t] || (t ? t[0].toUpperCase() + t.slice(1).replace(/-/g, ' ') : 'Work');
