// What Add from CV says when a parse fails (oxjob #4308, ZD 31529): every kind of failure names itself, and none
// falls back to the old bare "Failed to parse CV. Please try again.".
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';
import { cvParseErrorMessage, CV_PARSE_TIMEOUT_MS } from '@/components/AuthorCuration/cvParseError.js';

const { AxiosError } = axios;
const OLD_BARE = 'Failed to parse CV. Please try again.';
const config = { url: 'https://api.openalex.org/cv-parse/api/parse-cv' };

describe('cvParseErrorMessage', () => {
  it("shows the parser's own message as is", () => {
    const err = new AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST', config, {},
      { status: 401, data: { error: 'Sign in to OpenAlex to parse a CV' } });
    expect(cvParseErrorMessage(err)).toBe('Sign in to OpenAlex to parse a CV');
  });

  it('says to split the file when the 5-minute wait runs out (oxjob #2744)', () => {
    const err = new AxiosError(`timeout of ${CV_PARSE_TIMEOUT_MS}ms exceeded`, 'ECONNABORTED', config, {});
    expect(cvParseErrorMessage(err)).toMatch(/more than 5 minutes.*split it/);
    expect(CV_PARSE_TIMEOUT_MS).toBe(300000);
  });

  it('names the status of an answer without a message (a Cloudflare error page)', () => {
    const err = new AxiosError('Request failed with status code 502', 'ERR_BAD_RESPONSE', config, {},
      { status: 502, data: '<html>error code: 1102</html>' });
    const msg = cvParseErrorMessage(err);
    expect(msg).toMatch(/HTTP 502/);
    expect(msg).not.toBe(OLD_BARE);
  });

  it("says the browser couldn't reach the parser when nothing came back (blocked host, CORS, dropped line)", () => {
    const err = new AxiosError('Network Error', 'ERR_NETWORK', config, {});
    const msg = cvParseErrorMessage(err);
    expect(msg).toMatch(/couldn't reach the CV checker/);
    expect(msg).toMatch(/Add from search/);
  });

  it('a real refused connection reads as unreachable', async () => {
    let err;
    try {
      await axios.post('http://127.0.0.1:9/api/parse-cv', 'x', { timeout: 2000 });
    } catch (e) {
      err = e;
    }
    expect(err?.isAxiosError).toBe(true);
    expect(cvParseErrorMessage(err)).toMatch(/couldn't reach the CV checker/);
  });

  it("says the results couldn't be shown when the page's own code fails after a good answer", () => {
    const msg = cvParseErrorMessage(new TypeError("Cannot read properties of undefined (reading 'forEach')"));
    expect(msg).toMatch(/results couldn't be shown/);
    expect(msg).not.toBe(OLD_BARE);
  });
});

describe('where the site sends a CV (oxjob #4308)', () => {
  it("calls the parser through api.openalex.org, not its workers.dev host", () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../apiConfig.js'), 'utf8');
    expect(src).toMatch(/cvParseApi: "https:\/\/api\.openalex\.org\/cv-parse"/);
    expect(src).not.toMatch(/cvParseApi: "https:\/\/openalex-cv-parser\.our-research\.workers\.dev"/);
  });
});
