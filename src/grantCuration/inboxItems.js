// users-api's funder inbox rows (GET /funders/F/inbox; walden's suggested_claims and unresolved_numbers exports),
// in one shape for the pages (oxjob #3033).

const REASONS = {
  fits_format: 'Its number fits your grant-number format.',
  curated_name: 'It is written under one of your name variants.',
};
export const reasonText = (code) => REASONS[code] || code || '';

// A suggested claim: a grant on another funder (award set) or an unresolved number (award null).
export function suggestion(s) {
  return {
    award: s.award || null,
    number: s.number ?? s.funder_award_id ?? '',
    title: s.title || '',
    currentFunder: s.current_funder || null,
    currentFunderName: s.current_funder_name || '',
    outputs: s.outputs ?? null,
    worksCount: s.works_count ?? s.works ?? null,
    reason: reasonText(s.reason),
  };
}

export const unresolvedNumber = (u) => ({ number: u.number, works: u.works_count ?? u.works ?? 0, exampleWork: u.example_work || null });

// When a row was made, under either name.
export const rowDate = (r) => r?.created || r?.at || null;

// A curation's receipt: walden's outcome on the row.
export const receipt = (r) => ({ outcome: r.walden?.outcome || r.outcome || r.status, reason: r.walden?.reason || r.reason || '',
  property: r.property, entityId: r.entity_id || r.upload_id, date: r.run_date || rowDate(r) });
