// The words AND, OR and NOT in the affiliation editor's search box (oxjob #3120).
import { describe, it, expect } from 'vitest';
import { booleanWordsToSimpleQuery as t } from '@/utils/booleanWords';
import { parseSearchTerms } from '@/utils/highlightTerms';

describe('booleanWordsToSimpleQuery', () => {
  it('reads NOT, OR and AND as the search operators', () => {
    expect(t('Bases Corpus Langage NOT Nice')).toBe('Bases Corpus Langage -Nice');
    expect(t('Lyon OR Grenoble')).toBe('Lyon | Grenoble');
    expect(t('Lyon AND Grenoble')).toBe('Lyon Grenoble');
    expect(t('Rhône AND Lyon NOT Villeurbanne OR Bron')).toBe('Rhône Lyon -Villeurbanne | Bron');
  });

  it('takes a NOT at the start', () => {
    expect(t('NOT Nice')).toBe('-Nice');
    expect(t('NOT Nice Bases Corpus')).toBe('-Nice Bases Corpus');
  });

  it('keeps quoted phrases whole, a NOT inside them included', () => {
    expect(t('"Bases, Corpus, Langage" NOT "Côte d\'Azur"')).toBe('"Bases, Corpus, Langage" -"Côte d\'Azur"');
    expect(t('"Physics AND Astronomy" OR "NOT a word"')).toBe('"Physics AND Astronomy" | "NOT a word"');
    expect(t('"climate NOT change')).toBe('"climate NOT change'); // an unclosed quote runs to the end
  });

  it('keeps parentheses', () => {
    expect(t('(Lyon OR Grenoble) NOT (Inserm OR INRAE)')).toBe('(Lyon | Grenoble) -(Inserm | INRAE)');
    expect(t('Lyon (NOT Paris)')).toBe('Lyon (-Paris)');
    expect(t('UMR(7320) OR UMR(7321)')).toBe('UMR(7320) | UMR(7321)');
  });

  it('leaves lower-case and mixed-case words alone', () => {
    for (const q of ['Physics and Astronomy', 'lyon or grenoble', 'not Nice', 'Lyon Or Grenoble', 'Nice Not']) {
      expect(t(q)).toBe(q);
    }
  });

  it('reads the word only when it stands alone', () => {
    for (const q of ['NOTRE DAME', 'ORSAY', 'ANDALUCIA', 'NOT-Nice', 'Lyon|OR', 'PORTLAND,OR']) {
      expect(t(q)).toBe(q);
    }
  });

  it('keeps a word that can not be an operator', () => {
    expect(t('Portland OR')).toBe('Portland OR'); // nothing after
    expect(t('Nice NOT')).toBe('Nice NOT');
    expect(t('OR Lyon')).toBe('OR Lyon'); // nothing before
    expect(t('AND Lyon')).toBe('AND Lyon');
    expect(t('(OR Lyon)')).toBe('(OR Lyon)');
    expect(t('Lyon OR )')).toBe('Lyon OR )');
  });

  it('keeps OR and AND after a comma: a pasted address, not an operator', () => {
    const pasted = 'University of Oregon, Eugene, OR 97403, USA';
    expect(t(pasted)).toBe(pasted);
    expect(t('Oregon State University, Corvallis, OR')).toBe('Oregon State University, Corvallis, OR');
  });

  it('takes NOT after OR or AND', () => {
    expect(t('Lyon OR NOT Paris')).toBe('Lyon | -Paris');
    expect(t('Lyon AND NOT Paris')).toBe('Lyon -Paris');
  });

  it('leaves text with no operator words exactly as typed', () => {
    for (const q of [
      '',
      '  École normale supérieure de Lyon  ',
      'ens-lyon.fr "normale supérieure"~2 -Paris lyon* Lyon|Grenoble +Rhône',
      'UMR 7320 (BCL)',
      'DEPARTMENT OF PHYSICS, UNIVERSITY OF CALIFORNIA',
    ]) {
      expect(t(q)).toBe(q);
    }
    expect(t(null)).toBe('');
    expect(t(undefined)).toBe('');
  });

  it('lets the highlighter skip the excluded words', () => {
    expect(parseSearchTerms(t('Bases Corpus Langage NOT Nice')).map((x) => x.pieces.join(' '))).toEqual([
      'bases', 'corpus', 'langage',
    ]);
  });
});
