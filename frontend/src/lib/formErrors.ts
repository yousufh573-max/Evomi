// What to tell someone when a form action fails, and the toasts that say it.
import { HttpError } from './http';
import { HumanCheckError } from './humanCheck';
import { notifyError } from './notify';

export const TURNSTILE_BROWSER_ERROR =
  'This browser could not be verified. Turn off any VPN, proxy or automation tool, then try again in a private window.';
export const TURNSTILE_UNAVAILABLE_ERROR =
  'The human check did not load. Try again; if it keeps failing, check your connection or turn off content blockers.';

/** The sentence to show, or null when nothing should be shown (the form was reset or left). */
export function formErrorMessage(error: unknown, fallback: string): string | null {
  if (error instanceof HumanCheckError) {
    if (error.reason === 'unmounted' || error.reason === 'reset') return null;
    return error.reason === 'not_ready' ? TURNSTILE_UNAVAILABLE_ERROR : TURNSTILE_BROWSER_ERROR;
  }
  if (error instanceof HttpError) {
    if (error.code === 'TURNSTILE_VERIFICATION_FAILED') return TURNSTILE_BROWSER_ERROR;
    if (error.code === 'TURNSTILE_UNAVAILABLE') return TURNSTILE_UNAVAILABLE_ERROR;
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

export function showFormError(error: unknown, id: string, fallback: string) {
  const message = formErrorMessage(error, fallback);
  if (message) notifyError(message, id);
}

export function showValidationError(message: string, id: string) {
  notifyError(message, id);
}
