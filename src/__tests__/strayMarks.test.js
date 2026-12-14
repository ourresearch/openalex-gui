// A quotation mark or parenthesis with no partner in a search (oxjob #3396).
import { describe, it, expect } from 'vitest';
import { strayMarks, strayMarkNotes } from '@/utils/strayMarks';

describe('strayMarks', () => {
  it.each([
    ['"climate change', 1, 0],
    ['climate change"', 1, 0],
    ['“climate change', 1, 0],
    ['"climate change" "sea level', 1, 0],
    ['(challenge OR barrier', 0, 1],
    ['challenge OR barrier)', 0, 1],
    ['policy AND ((challenge OR barrier', 0, 2],
    [')(', 0, 2],
    ['"climate change AND (policy OR law', 1, 1],
    ['"f(x" "unfinished', 1, 0], // the finished phrase keeps its parenthesis
    ['"Putting the "Visual Back"', 1, 0],
    ['🧬 "gene editing', 1, 0],
  ])('finds the mark with no partner: %s', (text, quotes, parens) => {
    expect(strayMarks(text)).toEqual({ quotes, parens });
  });

  it.each([
    ['climate change'], ['"climate change"'], ['“climate change”'], ['„Klimawandel“'],
    ['(challenge OR barrier) AND "public policy"'], ['((a OR b) AND (c OR d))'],
    ['"f(x" kelp'], // a parenthesis inside a phrase is text
    ['5\\" pipe'], ['🧬\\" pipe'], // an escaped quote is text
    ["children's health"], ['"L\'eau"~3'], [''], [null], [undefined],
  ])('says nothing when every mark has a partner: %s', (text) => {
    expect(strayMarks(text)).toEqual({ quotes: 0, parens: 0 });
    expect(strayMarkNotes(text)).toEqual([]);
  });
});

describe('strayMarkNotes', () => {
  it('names each kind of mark once', () => {
    const notes = strayMarkNotes('"climate change AND ((policy');
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/^A quotation mark has no partner/);
    expect(notes[1]).toMatch(/^2 parentheses have no partner, so they were ignored/);
    expect(strayMarkNotes('policy OR law) AND climate')[0]).toMatch(/^A parenthesis has no partner, so it was ignored/);
  });

  it.each([
    ['climate AND', 'AND'], ['climate change AND policy OR ', 'OR'], ['climate NOT', 'NOT'], ['(climate AND)', 'AND'],
  ])('names the operator a search ends on: %s', (text, operator) => {
    expect(strayMarkNotes(text)).toEqual([`${operator} has no word after it, so it was ignored.`]);
  });

  it.each([['"climate AND"'], ['climate and'], ['AND'], ['BRAND'], ['climate AND policy'], ['logic gate OR1']])(
    'says nothing about a word that only looks like one: %s',
    (text) => { expect(strayMarkNotes(text)).toEqual([]); },
  );
});
