// The one place the browser talks to the application API: cookie session, the CSRF marker header,
// JSON in and out, and errors normalised into HttpError with the server's code and retry hint.
import { publicBrand } from './brand.ts';

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api').replace(/\/+$/u, '');

export const OFFLINE_MESSAGE = `${publicBrand.name} is not reachable right now. Check your connection and try again shortly.`;

export class HttpError extends Error {
  readonly status: number | null;
  readonly code: string | undefined;
  readonly retryable: boolean;
  /** How long the server asked us to wait, in seconds, when it said. */
  readonly retryAfterSeconds: number | undefined;

  constructor(message: string, init: { status: number | null; code?: string; retryable?: boolean; retryAfterSeconds?: number }) {
    super(message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.retryable = init.retryable ?? false;
    this.retryAfterSeconds = init.retryAfterSeconds;
  }
}

export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function cancel(controller: AbortController | null | undefined) {
  if (controller && !controller.signal.aborted) controller.abort();
}

type QueryValue = string | number | boolean | null | undefined;

/** `?a=1&b=2` from the defined, non-empty values, or an empty string. */
export function query(values: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values) as [string, QueryValue][]) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export interface CallOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Serialised as JSON unless it is a Blob, File or FormData. */
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

function plainMessage(status: number) {
  if (status === 429) return 'Too many requests. Wait a moment, then try again.';
  if (status >= 500) return 'Something went wrong on our side. Try again in a moment.';
  return 'That request could not be completed.';
}

export async function errorFrom(response: Response): Promise<HttpError> {
  const payload = (await response.json().catch(() => null)) as { error?: unknown; code?: unknown; retryable?: unknown } | null;
  const wait = Number(response.headers.get('retry-after'));
  return new HttpError(typeof payload?.error === 'string' && payload.error ? payload.error : plainMessage(response.status), {
    status: response.status,
    code: typeof payload?.code === 'string' ? payload.code : undefined,
    // The server's own word wins: a misconfigured service is not fixed by trying again.
    retryable: typeof payload?.retryable === 'boolean'
      ? payload.retryable
      : response.status === 408 || response.status === 429 || response.status >= 500,
    retryAfterSeconds: Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : undefined,
  });
}

/** Sends a request and returns the raw response; non-2xx statuses become HttpError. */
export async function send(path: string, options: CallOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { 'X-opproxy-Request': '1', ...options.headers };
  let body: BodyInit | undefined;
  if (options.body instanceof Blob || options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body);
    headers['Content-Type'] ??= 'application/json';
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body,
      signal: options.signal,
      credentials: 'include',
    });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new HttpError(OFFLINE_MESSAGE, { status: null, code: 'NETWORK_ERROR', retryable: true });
  }
  if (!response.ok) throw await errorFrom(response);
  return response;
}

/** Sends a request and parses the JSON reply. */
export async function call<T>(path: string, options: CallOptions = {}): Promise<T> {
  const response = await send(path, options);
  return (await response.json()) as T;
}

/** Sends a request and returns the reply as a Blob (CSV exports, receipts). */
export async function fetchBlob(path: string, options: CallOptions = {}): Promise<Blob> {
  const response = await send(path, options);
  return response.blob();
}
