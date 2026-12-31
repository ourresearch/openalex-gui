// What Add from CV says when a parse fails (oxjob #2744, #4308). Kept in its own module so it can be unit-tested
// (src/__tests__/cvParseError.test.js).
//
// The CV parser answers every failure it knows with a JSON `error`, which is shown as is. Before #4308 everything
// else read "Failed to parse CV. Please try again.": a short .txt and a short .pdf both ended that way (ZD 31529) and
// neither the user nor support could tell what failed. Now each kind of failure says what happened and what to do.
//
// HTTP 0 is no answer at all (oxjob #4443, ZD 31821). On a failed request (refused or dropped, or an answer the browser
// may not read, such as a Cloudflare error page, which carries no CORS header) the site's axios 0.27 still sets
// err.response, to the XMLHttpRequest itself, whose status is 0. So "answered with an error" needs a real status.

// oxjob #2744: a long publication list (69 entries, most not in OpenAlex) took the parser past the old 2-minute wait.
export const CV_PARSE_TIMEOUT_MS = 300000;

export function cvParseErrorMessage(err) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return 'Checking your file took more than 5 minutes, usually because it lists many publications. '
      + 'Please split it into smaller files (about 50 entries each) and upload them one at a time.';
  }
  if (err?.isAxiosError && err.response?.status) {
    return `The CV checker answered with an error (HTTP ${err.response.status}), so the file wasn't read. `
      + 'Please try again in a few minutes. If it happens again, write to us and include this message.';
  }
  if (err?.isAxiosError) {
    return 'No answer came back from the CV checker, so the file wasn\'t read. Please try again in a few minutes. '
      + 'If it happens again, try another network or browser (a network filter, VPN or browser extension can block '
      + 'the upload) or add works with Add from search, and write to us and include this message.';
  }
  return "The file was read, but its results couldn't be shown. Please try again. If it happens again, write to us "
    + 'and include this message.';
}
