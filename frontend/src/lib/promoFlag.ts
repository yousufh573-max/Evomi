// A one-shot note that this browser has just signed in, so the sale popup greets the customer once after login.
const KEY = 'op-promo-after-sign-in';

export function markJustSignedIn() {
  try { window.sessionStorage.setItem(KEY, '1'); } catch { /* storage blocked: no greeting */ }
}

/** True once after a sign-in; reading it clears it. */
export function takeJustSignedIn(): boolean {
  try {
    if (window.sessionStorage.getItem(KEY) !== '1') return false;
    window.sessionStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
