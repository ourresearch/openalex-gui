/**
 * How an EntityDatumRow's extracted value decides between "these are entities I
 * can link to" and "these are just strings". Pulled out of the component so it
 * can be unit-tested (there's no component-mount harness in this repo).
 *
 * The rule that matters (oxjob #619, reported by CNRS/Inist): an entity list may
 * legitimately be MIXED. A work's authorship list carries one item per byline
 * entry, and not every byline entry resolves to an author profile — a corporate
 * or group byline like "WHO Consultation" on W2134293572 is a real author with
 * no author id, and `facetConfigs`' extractFn deliberately emits it with
 * `id: null`.
 *
 * This used to be all-or-nothing: the row demanded that EVERY item carry an id
 * before it would render links, so a single unresolved byline entry silently
 * demoted the WHOLE list to plain text and made every other author on the page
 * unclickable. Link what we can link; render the rest as text.
 */

/**
 * The items to render as entity links, or null if this value isn't an entity
 * list at all. A returned list can contain items with no `id` — those are not
 * linkable and the caller should render them as plain text.
 */
export function entityLinkItems(rawValue) {
  if (rawValue?.id) return [rawValue];
  if (!Array.isArray(rawValue)) return null;
  const validItems = rawValue.filter(o => o);
  // `some`, not `every`: one unlinkable member doesn't make the list unlinkable.
  // An author whose name carries roles counts too, profile or not: a book whose whole
  // byline is editors added from Crossref, none with an author id yet (oxjob #2075 D11),
  // must still show "(Editor)" after each name rather than fall back to plain strings.
  // So must a list with a datumNote on an item (a trial's lead sponsor, oxjob #3263).
  if (validItems.length > 0 && validItems.some(o => o?.id || contributorRoleItems(o).length || onBehalfOfItems(o).length || o?.datumNote)) return validItems;
  return null;
}

/**
 * The items to render as plain strings, or null when `entityLinkItems` has
 * already claimed this value. The null guard is load-bearing: the template
 * renders these two branches in separate `v-if`s, so a value that satisfied
 * both would render the list twice.
 *
 * `stripIdPrefix` mirrors EntityDatumRow's single-value `valueId` computed
 * (protocol + domain stripped, e.g. "https://orcid.org/0000-..." ->
 * "0000-..."), for `isId` facets whose extractFn returns an array of full ID
 * URLs (e.g. authors' `observed_orcids`) instead of a single string.
 */
export function stringItems(rawValue, { stripIdPrefix = false } = {}) {
  if (!Array.isArray(rawValue)) return null;
  if (entityLinkItems(rawValue)) return null;
  return rawValue
    .filter(v => v !== null && v !== undefined)
    .map(v => {
      if (typeof v === 'object' && v.display_name) return v.display_name;
      if (typeof v === 'string') {
        return stripIdPrefix ? v.replace(/^https?:\/\/[^/]+\//, '') : v;
      }
      return String(v);
    });
}

/**
 * The CRediT roles to show after an author's name on a work page (oxjob #2075):
 * the authorship's `contributor_roles` (carried on each author item by the
 * `authorships.author.id` extractFn), each with an id and a name. [] when the
 * author has none, and then nothing shows.
 */
export function contributorRoleItems(item) {
  const roles = item?.contributor_roles;
  if (!Array.isArray(roles)) return [];
  return roles.filter(r => r?.id && r?.display_name);
}

/**
 * The people or organizations an author acted for on the work (oxjob #2481), from the
 * authorship's `acted_on_behalf_of`: an AI review signed only by a software agent names
 * who answers for it. Some have a name and no id. [] for nearly every author.
 */
export function onBehalfOfItems(item) {
  const list = item?.acted_on_behalf_of;
  if (!Array.isArray(list)) return [];
  return list.filter(x => x?.display_name);
}
