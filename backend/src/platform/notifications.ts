import type { AppDeps } from "../deps.ts";
import { logFailure, logNotice } from "../logger.ts";

// Operator alerts through a Telegram bot. Events are written to an outbox after the change they
// describe has committed; a background sender delivers them with retries, so a slow or failing
// Telegram never blocks a payment or a credit. Nothing is queued unless the bot is configured.
// Each configured chat gets its own copy of an alert, so a failing chat never resends to the others.

type NotifyDeps = Pick<AppDeps, "db" | "config" | "now">;
type SendDeps = NotifyDeps & Pick<AppDeps, "fetch">;

export type NotificationKind = "SERVER_STARTED" | "CREDIT_APPLIED" | "TRANSACTION_REVIEW" | "PROVIDER_REVIEW" | "BINANCE_REVIEW";

const TELEGRAM_API = "https://api.telegram.org";
const MAX_ATTEMPTS = 8;
const SEND_LEASE_MS = 60_000;
const MAX_TEXT = 3500;
export const OVERVIEW_ACTION = "overview";
/** Every alert carries an Overview button; `telegram-bot.ts` answers it. */
export const OVERVIEW_KEYBOARD = { inline_keyboard: [[{ text: "📊 Overview", callback_data: OVERVIEW_ACTION }]] };

/** "Oct 21, 2026, 1:13 AM GMT+6", in the server's time zone (set TZ to choose another). */
export function alertTime(date: Date) {
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(date);
}

/** Line breaks and other control characters become spaces, so a value can never add a line of its own. */
const oneLine = (value: string) => value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim();

/**
 * An alert reads as a card: a headline, then one "Label: value" line per field. Empty fields are left out, and every
 * value is kept to one line, since some come from customers (a name) or outside services (a Binance reference).
 */
export function alertCard(headline: string, fields: Array<[label: string, value: string | null | undefined]>) {
  const lines = fields.map(([label, value]) => [label, value ? oneLine(value) : ""] as const).filter(([, value]) => value);
  return [headline, ...lines.map(([label, value]) => `${label}: ${value}`)].join("\n");
}

/**
 * "“Arifin Al Azad” <arifin@example.com>", or the address alone when no name was given. The name is the customer's own
 * text, so it is quoted: words in it such as "Change: +100 GB" read as part of the name, not as another field.
 */
export function alertUser(user: { email: string; fullName?: string | null }) {
  const name = user.fullName?.replace(/[“”"]/gu, "'").trim();
  return name ? `“${name}” <${user.email}>` : user.email;
}

/** Exponential back-off between attempts, capped at an hour. */
export const retryDelayMs = (attempts: number) => Math.min(60 * 60_000, 30_000 * 2 ** Math.max(0, attempts - 1));

export function createNotifier(deps: NotifyDeps) {
  /**
   * Best effort: a lost alert must never undo or delay the change it reports. The text may be a
   * function, so nothing is looked up to build it while alerts are off.
   */
  async function notify(kind: NotificationKind, text: string | (() => Promise<string>)) {
    if (!deps.config.telegram.enabled) return;
    try {
      const message = typeof text === "string" ? text : await text();
      const nextAttemptAt = deps.now();
      await deps.db.notificationOutbox.createMany({
        data: deps.config.telegram.chatIds.map((chatId) => ({ kind, chatId, text: message.slice(0, MAX_TEXT), nextAttemptAt })),
      });
    } catch (error) {
      logFailure("notifications", "NOTIFICATION_NOT_QUEUED", error);
    }
  }
  /**
   * One message per chat at each start, so a wrong token or a chat that never pressed Start in the bot shows up
   * in the log straight away. Skipped under `pnpm dev`, whose watcher restarts the server on every save.
   */
  function notifyStarted(port: number, watching = process.execArgv.some((arg) => arg.startsWith("--watch"))) {
    if (watching) return Promise.resolve();
    const mode = deps.config.production ? "production" : "development";
    return notify("SERVER_STARTED", alertCard("🟢 Backend started", [["Mode", mode], ["Port", String(port)], ["Started", alertTime(deps.now())], ["Alerts", "will arrive in this chat"], ["Overview", "tap the button below or send /overview"]]));
  }
  return { notify, notifyStarted };
}

export type Notifier = ReturnType<typeof createNotifier>;

export function createNotificationSender(deps: SendDeps) {
  const { db, config } = deps;

  async function send(chatId: string, text: string): Promise<{ ok: true } | { ok: false; retryAfterMs?: number; error: string }> {
    let response: Response;
    try {
      // The token is part of the URL, so neither the URL nor the raw error is ever logged.
      response = await deps.fetch(`${TELEGRAM_API}/bot${config.telegram.botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true, reply_markup: OVERVIEW_KEYBOARD }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return { ok: false, error: "NETWORK" };
    }
    const body = await response.json().catch(() => null) as { ok?: boolean; error_code?: number; parameters?: { retry_after?: number } } | null;
    if (response.ok && body?.ok === true) return { ok: true };
    const retryAfter = body?.parameters?.retry_after;
    return { ok: false, error: `HTTP_${body?.error_code ?? response.status}`, retryAfterMs: typeof retryAfter === "number" ? retryAfter * 1000 : undefined };
  }

  /** Sends due alerts oldest first. Each is claimed before sending, so a slow tick never sends one twice. */
  async function runOnce(limit = 10) {
    if (!config.telegram.enabled) return 0;
    const due = await db.notificationOutbox.findMany({ where: { status: "PENDING", nextAttemptAt: { lte: deps.now() } }, orderBy: { createdAt: "asc" }, take: limit });
    let sent = 0;
    for (const row of due) {
      const claimed = await db.notificationOutbox.updateMany({
        where: { id: row.id, status: "PENDING", attempts: row.attempts },
        data: { attempts: { increment: 1 }, nextAttemptAt: new Date(deps.now().getTime() + SEND_LEASE_MS) },
      });
      if (claimed.count !== 1) continue;
      // A chat removed from the settings no longer gets alerts, including ones already queued for it.
      const chatId = row.chatId ?? config.telegram.chatIds[0];
      if (!config.telegram.chatIds.includes(chatId)) {
        await db.notificationOutbox.updateMany({ where: { id: row.id }, data: { status: "FAILED", lastError: "CHAT_NOT_CONFIGURED", text: "" } });
        continue;
      }
      const result = await send(chatId, row.text);
      const attempts = row.attempts + 1;
      if (result.ok) {
        // Alerts name customers; once delivered, the copy kept here is not needed.
        await db.notificationOutbox.updateMany({ where: { id: row.id }, data: { status: "SENT", sentAt: deps.now(), lastError: null, text: "" } });
        sent += 1;
        continue;
      }
      if (result.retryAfterMs !== undefined) {
        // A rate limit says when to come back and is not counted as a failed attempt.
        await db.notificationOutbox.updateMany({ where: { id: row.id }, data: { attempts: { decrement: 1 }, lastError: result.error, nextAttemptAt: new Date(deps.now().getTime() + result.retryAfterMs) } });
        // Telegram is rate-limiting the whole bot; the rest of this batch would fail the same way.
        break;
      }
      const giveUp = attempts >= MAX_ATTEMPTS;
      await db.notificationOutbox.updateMany({
        where: { id: row.id },
        data: giveUp ? { status: "FAILED", lastError: result.error, text: "" } : { lastError: result.error, nextAttemptAt: new Date(deps.now().getTime() + retryDelayMs(attempts)) },
      });
      // A wrong token or chat fails every alert; say so instead of failing quietly.
      if (giveUp || ["HTTP_400", "HTTP_401", "HTTP_403", "HTTP_404"].includes(result.error)) {
        // 403 from a person's chat almost always means they never opened the bot and pressed Start.
        const hint = result.error === "HTTP_403" ? ` Chat ${chatId} must open the bot and press Start, or the bot must be added to that group.` : ` Check TELEGRAM_BOT_TOKEN and chat ${chatId} in TELEGRAM_CHAT_ID.`;
        logNotice("notifications", `A Telegram alert ${giveUp ? "was given up" : "was refused"} (${result.error}).${hint}`, row.id);
      }
    }
    return sent;
  }

  return { runOnce };
}

/** Sends alerts every 10 seconds while a bot is configured. The returned function stops it. */
export function startNotificationSender(deps: SendDeps, intervalMs = 10_000) {
  const sender = createNotificationSender(deps);
  let running: Promise<unknown> | null = null;
  const timer = setInterval(() => {
    if (running || !deps.config.telegram.enabled) return;
    running = sender.runOnce()
      .catch((error: unknown) => logFailure("notifications", "NOTIFICATION_SEND_FAILED", error))
      .finally(() => { running = null; });
  }, intervalMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
