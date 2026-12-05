// The pending view fetches the works behind open curations by id; it must ask
// for every corpus, or an add of an expansion-corpus work never shows (#2974).
import { describe, it, expect } from 'vitest';
import { worksByIdsUrl } from '@/composables/useCurationDescriptor';

describe('worksByIdsUrl', () => {
  const url = worksByIdsUrl('https://api.openalex.org', ['W1', 'W2', 'W3']);

  it('asks for expansion-corpus works too', () => {
    expect(url).toContain('include_xpac=true');
  });
  it('ORs the ids in one filter, 50 per page', () => {
    expect(url).toBe('https://api.openalex.org/works?filter=ids.openalex:W1|W2|W3&include_xpac=true&per_page=50');
  });
});
