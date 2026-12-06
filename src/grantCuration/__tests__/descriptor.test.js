import { describe, it, expect } from 'vitest';
import { curationDescriptor, propertyLabel, entityMeta, watchReasonLabel } from '@/composables/useCurationDescriptor';

const row = (entity, property, action, value, entity_id = 'https://openalex.org/X1') => ({ entity, property, action, value, entity_id });

describe('curation descriptors for grant curation (oxjob #3033)', () => {
  it('names funder, grant and profile rows in plain words', () => {
    expect(curationDescriptor(row('funders', 'alternate_names', 'add', 'ABC', 'https://openalex.org/F1')).actionLabel).toBe('Add name variant');
    expect(curationDescriptor(row('awards', 'funder', 'replace', 'https://openalex.org/F2', 'https://openalex.org/G1')).targetRef).toEqual({ type: 'funder', id: 'https://openalex.org/F2' });
    expect(curationDescriptor(row('awards', 'funder', 'replace', '', 'https://openalex.org/G1')).targetRef.text).toMatch(/release/);
    expect(curationDescriptor(row('awards', 'funder', 'replace', 'null', 'https://openalex.org/G1')).targetRef.text).toMatch(/release/);
    expect(curationDescriptor(row('awards', 'amount', 'replace', '1000', 'https://openalex.org/G1')).actionLabel).toBe('Set amount');
    expect(curationDescriptor(row('authors', 'awards', 'remove', 'https://openalex.org/G1', 'https://openalex.org/A1')).actionLabel).toBe('Remove from grant');
    expect(curationDescriptor(row('works', 'awards', 'add', 'https://openalex.org/G1', 'https://openalex.org/W1')).targetRef.type).toBe('award');
    const rep = curationDescriptor(row('authors', 'reported_awards', 'add', '{"funder":"https://openalex.org/F1","number":"AB-1","title":"T"}'));
    expect(rep.targetRef.text).toBe('AB-1 · T (F1)');
  });
  it('keeps the existing rows as they were', () => {
    expect(curationDescriptor(row('authors', 'display_name', 'replace', 'Jane')).actionLabel).toBe('Rename');
    expect(curationDescriptor(row('works', 'authorships[raw_author_name="J"].author.id', 'replace', 'https://openalex.org/A1')).actionLabel).toBe('Add author "J"');
  });
  it('labels properties, entities and watch reasons', () => {
    expect(propertyLabel(row('works', 'awards'))).toBe('grant');
    expect(propertyLabel(row('authors', 'awards'))).toBe('grant on profile');
    expect(propertyLabel(row('funders', 'excluded_names'))).toBe('name not to match');
    expect(entityMeta('awards').label).toBe('Grant');
    expect(watchReasonLabel('cross_funder_claim')).toBe('Claimed from another funder');
  });
});
