// oxjob #3532 (ZD 30076): the open-access word on a source's search-result card.
// A source's is_oa means "OpenAlex treats it as a fully open-access venue"
// (help.openalex.org/data/sources/attributes/#is_oa). On a journal, false is a
// "toll-access journal" in the help pages' sense. On a repository it only means
// not every copy is open (the source page labels the row "Full text for all works",
// EntityDatumRow.vue), and a repository sells nothing, so its card shows no word.
export function sourceOaChip(source) {
  if (!source) return null;
  if (source.is_oa) return 'open access';
  return source.type === 'repository' ? null : 'toll-access';
}
