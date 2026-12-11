/**
 * App.tsx returns to Home whenever the app comes back from the background.
 * Flows that deliberately leave the app for a moment (e.g. Kroger sign-in in
 * the browser) call skipNextHomeReset() so the user lands back where they were.
 */
let skip = false;

export function skipNextHomeReset(): void {
  skip = true;
}

/** True (once) if the next reset should be skipped. */
export function consumeSkipHomeReset(): boolean {
  const s = skip;
  skip = false;
  return s;
}
