// The source a work is shown as published in: the journal line under a result and the
// "Source" row on the work page (oxjob #2755).
//
// `citation_location` is the location to cite; `primary_location` is the best place to find
// the work, so for a work known only from a PubMed record it is PubMed, while the citation
// location is the journal PubMed names. A work the API serves without `citation_location`
// (an old cached record, a list fetched without it) shows its primary location's source.
export function workJournal(work) {
    return work?.citation_location?.source || work?.primary_location?.source || null;
}
