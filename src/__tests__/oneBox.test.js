import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import { sortText, sortBeside, takeQuestion, FRESH_MS } from '@/components/NlSearch/oneBox';

vi.mock('axios', () => ({ default: { post: vi.fn() } }));
const waitForUiToken = vi.hoisted(() => vi.fn());
vi.mock('@/uiProvenance', () => ({ waitForUiToken }));
vi.mock('@/apiConfig', () => ({ urlBase: { api: 'https://api.test' }, axiosConfig: () => ({ headers: { 'X-T': '1' } }) }));

const fakeStore = () => {
  const s = { asked: null, commits: 0, commit(name, v) { if (name === 'setBoxQuestion') { s.asked = v; s.commits += 1; } } };
  return s;
};
beforeEach(() => { axios.post.mockReset(); waitForUiToken.mockReset(); waitForUiToken.mockResolvedValue('t'); });

describe('the one search box (#1660)', () => {
  it('asks with the text alone, in the body, never the address', async () => {
    axios.post.mockResolvedValue({ data: { route: 'ask' } });
    expect(await sortText('who cites Doudna most?')).toBe('ask');
    const [url, body] = axios.post.mock.calls[0];
    expect([url, body]).toEqual(['https://api.test/query/sort', { text: 'who cites Doudna most?' }]);
  });

  it.each([
    ['an error', () => axios.post.mockRejectedValue(new Error('down'))],
    ['an unknown answer', () => axios.post.mockResolvedValue({ data: { route: 'sing' } })],
    ['no answer', () => axios.post.mockResolvedValue({})],
  ])('reads %s as a search', async (_, set) => {
    set();
    expect(await sortText('kelp')).toBe('search');
  });

  it('waits for the website token, and without one sends nothing', async () => {
    waitForUiToken.mockResolvedValue(null);
    expect(await sortText('who cites Doudna most?')).toBe('search');
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('sends nothing for empty or very long text', async () => {
    expect([await sortText(''), await sortText('x'.repeat(1001))]).toEqual(['search', 'search']);
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('leaves a question for the page, and nothing for a search', async () => {
    const s = fakeStore();
    axios.post.mockResolvedValue({ data: { route: 'help' } });
    await sortBeside(s, '  how do I export?  ');
    expect(s.asked).toMatchObject({ text: 'how do I export?', route: 'help' });
    axios.post.mockResolvedValue({ data: { route: 'search' } });
    await sortBeside(s, 'kelp');
    expect(s.asked).toBeNull();
  });

  it('drops a slow answer once the person has searched again', async () => {
    const s = fakeStore();
    let first;
    axios.post.mockReturnValueOnce(new Promise((r) => { first = r; })).mockResolvedValueOnce({ data: { route: 'search' } });
    const slow = sortBeside(s, 'most cited kelp papers');
    await sortBeside(s, 'kelp');
    first({ data: { route: 'ask' } });
    await slow;
    expect(s.asked).toBeNull();
  });

  it('a question is taken once, and goes stale in seconds', () => {
    const q = { text: 'q', at: 1000 };
    expect([takeQuestion(q, 1000 + FRESH_MS), takeQuestion(q, 1001), takeQuestion(q, 1002), takeQuestion(null)]).toEqual([null, 'q', null, null]);
  });
});
