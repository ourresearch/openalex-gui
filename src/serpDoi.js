// oxjob #2399 (ZD 6553): each works row in the results list ends with the work's DOI, linked to doi.org as on
// the work page (#1689), with a button that copies the bare DOI (copying text inside a link is awkward).
import { bareDoi } from '@/seo/recordHead.mjs';

// The row's DOI and its doi.org link, or null when the work has no DOI.
export function rowDoi(work) {
  const doi = bareDoi(work?.doi);
  return doi ? { doi, href: `https://doi.org/${doi}` } : null;
}

// Copies the bare DOI and says so; when the browser refuses (or has no clipboard), says how to copy it by hand.
export async function copyDoi(doi, { clipboard, notify }) {
  try {
    await clipboard.writeText(doi);
    notify('DOI copied.');
    return true;
  } catch {
    notify({ msg: "Couldn't copy the DOI. Select it and copy it.", color: 'error' });
    return false;
  }
}
