// What Add from CV says when a parse fails (oxjob #2744, #4308). Kept in its own module so it can be unit-tested
// (src/__tests__/cvParseError.test.js).
//
// The CV parser answers every failure it knows with a JSON `error`, which is shown as is. Before #4308 everything
// else read "Failed to parse CV. Please try again.": a short .txt and a short .pdf both ended that way (ZD 31529) and
// neither the user nor support could tell what failed. Now each kind of failure says what happened and what to do.

// oxjob #2744: a long publication list (69 entries, most not in OpenAlex) took the parser past the old 2-minute wait.
export const CV_PARSE_TIMEOUT_MS = 300000;

export function cvParseErrorMessage(err) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return 'Checking your file took more than 5 minutes, usually because it lists many publications. '
      + 'Please split it into smaller files (about 50 entries each) and upload them one at a time.';
  }
  if (err?.isAxiosError && err.response) {
    return `The CV checker answered with an error (HTTP ${err.response.status}), so the file wasn't read. `
      + 'Please try again in a few minutes. If it happens again, write to us and include this message.';
  }
  if (err?.isAxiosError) {
    return "Your browser couldn't reach the CV checker, so the file wasn't read. A network filter, VPN or browser "
      + 'extension can block it. Please try again on another network or browser, or add works with Add from search.';
  }
  return "The file was read, but its results couldn't be shown. Please try again. If it happens again, write to us "
    + 'and include this message.';
}
