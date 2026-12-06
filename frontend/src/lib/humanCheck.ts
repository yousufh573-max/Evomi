// Cloudflare Turnstile, framework-free: a controller owns one widget's lifecycle so components only mount it.
// When the check is switched off (the default for now), every verification resolves a fixed, non-secret token.
// Off unless NEXT_PUBLIC_TURNSTILE_DISABLED is exactly "false". The token sent while off is not a secret; the backend
// applies the same deployment policy before accepting it.
export const HUMAN_CHECK_OFF = process.env.NEXT_PUBLIC_TURNSTILE_DISABLED !== 'false';
export type HumanCheckAction = 'login' | 'register' | 'admin_login' | 'topup_request' | 'cdk_redeem';
export type HumanCheckStatus = 'loading' | 'verifying' | 'ready' | 'error';
export type HumanCheckFailure = 'not_ready' | 'challenge_failed' | 'unsupported' | 'timeout' | 'expired' | 'reset' | 'unmounted';

export class HumanCheckError extends Error {
  constructor(readonly reason: HumanCheckFailure) {
    super('Human verification failed');
    this.name = 'TurnstileClientError';
  }
}

// Fired by the script loader (ui/HumanCheckScript) so open widgets can react to (re)loads.
export const SCRIPT_LOADING = 'opproxy:turnstile-loading';
export const SCRIPT_READY = 'opproxy:turnstile-ready';
export const SCRIPT_FAILED = 'opproxy:turnstile-error';

type WidgetId = string | number;
interface TurnstileGlobal {
  render(container: HTMLElement, options: Record<string, unknown>): WidgetId;
  reset(id: WidgetId): void;
  remove(id: WidgetId): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileGlobal;
  }
}

const POLL_MS = 250;
const SCRIPT_WAIT_MS = 30_000;
const CHALLENGE_WAIT_MS = 60_000;

export class ChallengeController {
  private widget: WidgetId | null = null;
  private generation = 0;
  private token: string | null = null;
  private status: HumanCheckStatus | 'gone' = 'loading';
  private waiting: { resolve(token: string): void; reject(error: HumanCheckError): void } | null = null;
  private inFlight: Promise<string> | null = null;
  private challengeTimer: number | null = null;
  private pollTimer: number | null = null;
  private waitingSince = Date.now();

  constructor(
    private readonly container: HTMLElement,
    private readonly action: HumanCheckAction,
    private readonly onStatus: (status: HumanCheckStatus) => void,
    private readonly onReady: (ready: boolean) => void,
  ) {}

  start() {
    window.addEventListener(SCRIPT_LOADING, this.scriptLoading);
    window.addEventListener(SCRIPT_READY, this.scriptReady);
    window.addEventListener(SCRIPT_FAILED, this.scriptFailed);
    this.setStatus('loading');
    if (!this.tryRender()) this.poll();
  }

  dispose() {
    this.stopPolling();
    window.removeEventListener(SCRIPT_LOADING, this.scriptLoading);
    window.removeEventListener(SCRIPT_READY, this.scriptReady);
    window.removeEventListener(SCRIPT_FAILED, this.scriptFailed);
    this.status = 'gone';
    this.fail('unmounted');
    this.removeWidget();
  }

  verify(): Promise<string> {
    if (this.token) return Promise.resolve(this.token);
    if (this.inFlight) return this.inFlight;
    if (this.status === 'error') return Promise.reject(new HumanCheckError('not_ready'));
    if (this.status === 'gone') return Promise.reject(new HumanCheckError('unmounted'));
    const pending = new Promise<string>((resolve, reject) => {
      this.waiting = { resolve, reject };
      this.armChallengeTimer();
    }).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = pending;
    return pending;
  }

  /** A token is single-use: forget it and ask Cloudflare for a fresh one. */
  reset() {
    this.fail('reset');
    if (this.status === 'error' || this.widget === null || !window.turnstile) return;
    try {
      window.turnstile.reset(this.widget);
      this.setStatus('verifying');
      this.armChallengeTimer();
    } catch {
      this.setStatus('error');
    }
  }

  private setStatus(status: HumanCheckStatus) {
    if (this.status === 'gone') return;
    this.status = status;
    this.onStatus(status);
  }

  private setToken(token: string | null) {
    this.token = token;
    this.onReady(token !== null);
  }

  private fail(reason: HumanCheckFailure) {
    this.clearChallengeTimer();
    this.waiting?.reject(new HumanCheckError(reason));
    this.waiting = null;
    this.setToken(null);
  }

  private armChallengeTimer() {
    if (this.challengeTimer !== null) return;
    this.challengeTimer = window.setTimeout(() => {
      this.challengeTimer = null;
      this.fail('timeout');
      this.setStatus('error');
    }, CHALLENGE_WAIT_MS);
  }

  private clearChallengeTimer() {
    if (this.challengeTimer !== null) window.clearTimeout(this.challengeTimer);
    this.challengeTimer = null;
  }

  private poll() {
    this.stopPolling();
    this.pollTimer = window.setInterval(() => {
      if (this.tryRender() || Date.now() - this.waitingSince >= SCRIPT_WAIT_MS) this.stopPolling();
    }, POLL_MS);
  }

  private stopPolling() {
    if (this.pollTimer !== null) window.clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  /** True once there is nothing more to wait for: rendered, already rendered, or failed for good. */
  private tryRender(): boolean {
    const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!sitekey) {
      this.setStatus('error');
      return true;
    }
    if (this.widget !== null) return true;
    if (!window.turnstile) {
      if (Date.now() - this.waitingSince >= SCRIPT_WAIT_MS) this.setStatus('error');
      return false;
    }
    const generation = ++this.generation;
    const current = () => this.generation === generation;
    const lost = () => {
      if (!current() || this.status === 'error') return;
      // Expired, errored or timed-out challenges retry on their own; wait for the next token.
      this.setToken(null);
      this.setStatus('verifying');
      this.armChallengeTimer();
    };
    try {
      this.widget = window.turnstile.render(this.container, {
        sitekey,
        action: this.action,
        appearance: 'always',
        execution: 'render',
        theme: 'light',
        size: 'flexible',
        retry: 'auto',
        'retry-interval': 3_000,
        'refresh-expired': 'auto',
        'refresh-timeout': 'auto',
        callback: (token: string) => {
          if (!current()) return;
          this.clearChallengeTimer();
          this.setToken(token);
          this.setStatus('ready');
          this.waiting?.resolve(token);
          this.waiting = null;
        },
        'expired-callback': lost,
        'error-callback': lost,
        'timeout-callback': lost,
        'unsupported-callback': () => {
          if (!current()) return;
          this.fail('unsupported');
          this.setStatus('error');
        },
      });
      if (this.token === null) {
        this.setStatus('verifying');
        this.armChallengeTimer();
      }
    } catch {
      this.setStatus('error');
    }
    return true;
  }

  private removeWidget() {
    this.clearChallengeTimer();
    this.generation += 1;
    this.setToken(null);
    if (this.widget !== null && window.turnstile) {
      try {
        window.turnstile.remove(this.widget);
      } catch {
        // A failed iframe can leave a stale id behind; emptying the container below is enough.
      }
    }
    this.widget = null;
    this.container.replaceChildren();
  }

  private scriptLoading = () => {
    this.fail('reset');
    this.removeWidget();
    this.waitingSince = Date.now();
    this.setStatus('loading');
    this.poll();
  };

  private scriptReady = () => {
    if (this.tryRender()) this.stopPolling();
  };

  private scriptFailed = () => {
    this.stopPolling();
    this.fail('not_ready');
    this.removeWidget();
    this.setStatus('error');
  };
}

export const HUMAN_CHECK_OFF_TOKEN = 'turnstile-temporarily-disabled';
