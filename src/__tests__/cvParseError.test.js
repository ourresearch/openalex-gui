// What Add from CV says when a parse fails (oxjob #4308, ZD 31529): every kind of failure names itself, and none
// falls back to the old bare "Failed to parse CV. Please try again.".
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';
import xhrAdapter from 'axios/lib/adapters/xhr';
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

  it('says no answer came back when nothing came back (blocked host, CORS, dropped line)', () => {
    const err = new AxiosError('Network Error', 'ERR_NETWORK', config, {});
    const msg = cvParseErrorMessage(err);
    expect(msg).toMatch(/No answer came back from the CV checker/);
    expect(msg).toMatch(/Add from search/);
  });

  // oxjob #4443 (ZD 31821): in a browser, axios 0.27 hands a failed request's XMLHttpRequest over as err.response,
  // status 0, and the site said "answered with an error (HTTP 0)". This runs axios's own browser adapter against an
  // XMLHttpRequest that fails the way a browser's does (error, then loadend; status 0).
  it('a failed browser request (axios XHR adapter, status 0) reads as no answer, never "HTTP 0"', async () => {
    class FailingXHR {
      constructor() { this.readyState = 0; this.status = 0; this.statusText = ''; this.responseText = ''; this.onloadend = null; this.upload = { addEventListener() {} }; }
      open() { this.readyState = 1; }
      setRequestHeader() {}
      getAllResponseHeaders() { return ''; }
      addEventListener() {}
      send() { setTimeout(() => { this.readyState = 4; this.onerror?.(); this.onloadend?.(); }, 0); }
    }
    const saved = globalThis.XMLHttpRequest;
    globalThis.XMLHttpRequest = FailingXHR;
    let err;
    try {
      await axios.post(config.url, 'x', { adapter: xhrAdapter, timeout: CV_PARSE_TIMEOUT_MS });
    } catch (e) {
      err = e;
    } finally {
      globalThis.XMLHttpRequest = saved;
    }
    expect(err?.isAxiosError).toBe(true);
    expect(err.response?.status).toBe(0);   // what made the old mapping say "answered with an error (HTTP 0)"
    const msg = cvParseErrorMessage(err);
    expect(msg).toMatch(/No answer came back from the CV checker/);
    expect(msg).not.toMatch(/HTTP 0/);
  });

  it('a real refused connection reads as no answer', async () => {
    let err;
    try {
      await axios.post('http://127.0.0.1:9/api/parse-cv', 'x', { timeout: 2000 });
    } catch (e) {
      err = e;
    }
    expect(err?.isAxiosError).toBe(true);
    expect(cvParseErrorMessage(err)).toMatch(/No answer came back from the CV checker/);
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
