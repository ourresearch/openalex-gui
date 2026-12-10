// What the award page header links out to (oxjob #2933). `proposals` is the
// API's list of places the proposal that won the award can be read:
// [{url, work_id, source, asserted_by}], source ogrants | datacite_proposal | curated.
const isHttpUrl = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);

export function awardProposals(award) {
  const seen = new Set();
  return (Array.isArray(award?.proposals) ? award.proposals : []).filter((p) => {
    if (!isHttpUrl(p?.url) || seen.has(p.url)) return false;
    seen.add(p.url);
    return true;
  });
}

export function awardLinkouts(award) {
  const proposals = awardProposals(award);
  const funderPage = [award?.landing_page_url, award?.doi].find(isHttpUrl) || null;
  return {
    proposals,
    funderPage,
    viaOgrants: proposals.some((p) => p.source === 'ogrants'),
  };
}
