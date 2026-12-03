import { describe, it, expect } from 'vitest';
import { openChanges, slotKey } from '@/composables/fundingCurations';

const W = 'https://openalex.org/W1';
const G = 'https://openalex.org/G2';
const row = (id, action, status, created, extra = {}) =>
  ({ id, entity: 'works', entity_id: W, property: 'awards', action, value: G, status, created, ...extra });

describe('openChanges', () => {
  it('a pending remove is an open change', () => {
    expect(openChanges([row('a', 'remove', 'pending', '1')], 'awards'))
      .toEqual({ [slotKey(W, G)]: { action: 'remove', curationId: 'a' } });
  });

  it('an undo (newer opposite row) cancels the change, whether or not the first row is marked superseded', () => {
    expect(openChanges([row('a', 'remove', 'pending', '1'), row('b', 'add', 'pending', '2')], 'awards')).toEqual({});
    expect(openChanges([row('a', 'remove', 'superseded', '1'), row('b', 'add', 'pending', '2')], 'awards')).toEqual({});
  });

  it('redoing after an undo opens the change again', () => {
    const rows = [row('a', 'remove', 'superseded', '1'), row('b', 'add', 'superseded', '2'), row('c', 'remove', 'pending', '3')];
    expect(openChanges(rows, 'awards')[slotKey(W, G)]).toEqual({ action: 'remove', curationId: 'c' });
  });

  it('after an applied remove, an add is a real change, not an undo', () => {
    const rows = [row('a', 'remove', 'applied', '1'), row('b', 'add', 'pending', '2')];
    expect(openChanges(rows, 'awards')[slotKey(W, G)]).toEqual({ action: 'add', curationId: 'b' });
  });

  it('applied rows leave nothing open', () => {
    expect(openChanges([row('a', 'remove', 'applied', '1')], 'awards')).toEqual({});
  });

  it('orders by created, not by list order', () => {
    const rows = [row('b', 'add', 'pending', '2'), row('a', 'remove', 'superseded', '1')];
    expect(openChanges(rows, 'awards')).toEqual({});
  });

  it('keeps properties apart', () => {
    const f = row('f', 'remove', 'pending', '1', { property: 'funders', value: 'https://openalex.org/F9' });
    expect(openChanges([f, row('a', 'remove', 'pending', '1')], 'funders'))
      .toEqual({ 'W1|F9': { action: 'remove', curationId: 'f' } });
  });
});
