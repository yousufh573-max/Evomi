import type { AppDeps } from "../deps.ts";
import { createOverview, type Overview } from "../admin/overview.ts";
import { transactionCard } from "../billing/transaction-alert.ts";
import { logFailure, logNotice } from "../logger.ts";
import { OVERVIEW_ACTION, OVERVIEW_KEYBOARD } from "./notifications.ts";

// The bot answers an Overview button under every alert, and a persistent 📊 Overview / ⏳ Pending keyboard (with
// /overview and /pending) as in the Supproxy bot. Updates arrive by long polling, so the API can stay on a loopback
// bind with no public webhook. Only the chats in TELEGRAM_CHAT_ID get an answer; anyone else who finds the bot gets nothing.

type BotDeps = Pick<AppDeps, "db" | "evomi" | "config" | "fetch" | "now">;

const TELEGRAM_API = "https://api.telegram.org";
const POLL_TIMEOUT_S = 25;
const PENDING_LIMIT = 5;
/** The keyboard under the message box. Channels cannot show one, so they keep the inline Overview button. */
export const MENU_KEYBOARD = { keyboard: [[{ text: "📊 Overview" }, { text: "⏳ Pending" }]], resize_keyboard: true, is_persistent: true };
type Markup = typeof MENU_KEYBOARD | typeof OVERVIEW_KEYBOARD;

type Chat = { id: number | string; username?: string; type?: string };
type Message = { chat: Chat; text?: string; message_thread_id?: number; is_topic_message?: boolean };
type Update = {
  update_id: number;
  message?: Message;
  channel_post?: Message;
  callback_query?: { id: string; data?: string; message?: Message };
};

/** Replies go to the chat they came from, and to the same topic in a forum group. */
const replyTo = (message: Message) => ({ chat_id: message.chat.id, ...(message.is_topic_message && message.message_thread_id ? { message_thread_id: message.message_thread_id } : {}) });
const markupFor = (chat: Chat) => chat.type === "channel" ? OVERVIEW_KEYBOARD : MENU_KEYBOARD;

const gb = (value: number) => `${Number(value.toFixed(2)).toLocaleString("en-US")} GB`;

/**
 * The Overview card, one emoji-led line per figure. Pending top-ups counts orders still waiting for payment and those
 * waiting for an operator's review, so nothing that needs attention drops out of the count.
 */
export async function overviewCard(overview: Overview) {
  const [totals, balance, reviews] = await Promise.all([overview.totals(), overview.resellerBalance(), overview.reviews()]);
  return [
    "📊 Opproxy Overview",
    `👥 Users: ${totals.users.toLocaleString("en-US")}`,
    `💰 Provider balance: ${balance ? gb(balance.balance) : "unavailable"}`,
    `⏳ Pending top-ups: ${(totals.pendingTopUps + reviews.transactions).toLocaleString("en-US")}`,
    `✅ Completed top-ups: ${totals.completedTopUps.toLocaleString("en-US")}`,
    `📦 Completed traffic: ${gb(totals.completedTrafficGB)}`,
  ].join("\n");
}

/** As in the Supproxy bot: a count, then each top-up waiting for an operator as its own card, newest first. */
export async function pendingList(overview: Overview) {
  const { total, transactions } = await overview.reviewQueue(PENDING_LIMIT);
  if (transactions.length === 0) return ["✅ No pending top-up requests."];
  // The count is read apart from the rows; never show fewer than the cards below it.
  return [`⏳ Pending top-up requests: ${Math.max(total, transactions.length)}`, ...transactions.map((row) => transactionCard(row, "review", row.updatedAt))];
}

export function createTelegramBot(deps: BotDeps) {
  const { config } = deps;
  const overview = createOverview(deps);

  /** Calls one Bot API method. The token is in the URL, so neither the URL nor a raw error is ever logged. */
  async function call<T>(method: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
    let response: Response;
    try {
      response = await deps.fetch(`${TELEGRAM_API}/bot${config.telegram.botToken}/${method}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout((POLL_TIMEOUT_S + 10) * 1000)]) : AbortSignal.timeout(10_000),
      });
    } catch {
      return { ok: false, error: "NETWORK" };
    }
    const json = await response.json().catch(() => null) as { ok?: boolean; result?: T; error_code?: number } | null;
    if (response.ok && json?.ok === true) return { ok: true, result: json.result as T };
    return { ok: false, error: `HTTP_${json?.error_code ?? response.status}` };
  }

  /** A configured chat, by numeric ID or by "@name" for a public channel or group. */
  function allowed(chat: Chat | undefined) {
    if (!chat) return false;
    const ids = config.telegram.chatIds;
    if (ids.includes(String(chat.id))) return true;
    return Boolean(chat.username) && ids.some((id) => id.toLowerCase() === `@${chat.username!.toLowerCase()}`);
  }

  /** Sends a reply, the keyboard riding on its first message; a failed load still answers, so a tap never goes silent. */
  async function reply(target: ReturnType<typeof replyTo>, markup: Markup, kind: string, build: () => Promise<string[]>) {
    let texts: string[];
    try {
      texts = await build();
    } catch (error) {
      logFailure("telegram-bot", `${kind.toUpperCase().replaceAll(" ", "_")}_FAILED`, error);
      texts = [`⚠️ The ${kind} could not be loaded. Try again shortly.`];
    }
    for (const [index, text] of texts.entries()) {
      const sent = await call("sendMessage", { ...target, text, disable_web_page_preview: true, ...(index === 0 ? { reply_markup: markup } : {}) });
      if (!sent.ok) return logNotice("telegram-bot", `The ${kind} reply was refused (${sent.error}).`);
    }
  }
  const sendOverview = (target: ReturnType<typeof replyTo>, markup: Markup) => reply(target, markup, "overview", async () => [await overviewCard(overview)]);
  const sendPending = (target: ReturnType<typeof replyTo>, markup: Markup) => reply(target, markup, "pending list", () => pendingList(overview));

  /** Handles one update; anything not from a configured chat is ignored (a button press is still acknowledged). */
  async function handle(update: Update) {
    const query = update.callback_query;
    if (query) {
      const message = query.message;
      const permitted = allowed(message?.chat) && query.data === OVERVIEW_ACTION;
      // Stops the button's loading spinner either way.
      await call("answerCallbackQuery", { callback_query_id: query.id, ...(permitted ? {} : { text: "Not available in this chat." }) });
      // The reply brings the keyboard, so a chat that only ever tapped alert buttons gets ⏳ Pending too.
      if (permitted) await sendOverview(replyTo(message!), markupFor(message!.chat));
      return;
    }
    const message = update.message ?? update.channel_post;
    if (!message || !allowed(message.chat)) return;
    const markup = update.channel_post ? OVERVIEW_KEYBOARD : markupFor(message.chat);
    const text = (message.text ?? "").trim().toLowerCase();
    // A command may be addressed as "/overview@SomeBot" in a group; the keyboard sends its button's label.
    if (/^\/(?:overview|start|help|stats)(?:@\w+)?(?:\s|$)/u.test(text) || text === "📊 overview") await sendOverview(replyTo(message), markup);
    else if (/^\/pending(?:@\w+)?(?:\s|$)/u.test(text) || text === "⏳ pending") await sendPending(replyTo(message), markup);
  }

  /** Long-polls for updates until the signal aborts. Backlog from while the server was down is skipped. */
  async function run(signal: AbortSignal) {
    let offset: number | undefined;
    let reported: string | null = null;
    const pause = (ms: number) => new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
    });
    // Shows /overview and /pending in the bot's command menu; best effort.
    await call("setMyCommands", { commands: [{ command: OVERVIEW_ACTION, description: "Show the overview" }, { command: "pending", description: "Show pending top-ups" }] });
    // Offset -1 returns only the newest pending update; starting after it drops presses made while we were offline.
    const latest = await call<Update[]>("getUpdates", { offset: -1, timeout: 0 });
    const newest = latest.ok ? latest.result.at(-1) : undefined;
    if (newest) offset = newest.update_id + 1;
    while (!signal.aborted) {
      const polled = await call<Update[]>("getUpdates", { offset, timeout: POLL_TIMEOUT_S, allowed_updates: ["message", "channel_post", "callback_query"] }, signal);
      if (signal.aborted) return;
      if (!polled.ok) {
        // 409: another process polls with this token, or a webhook is set. 401/404: a wrong token. Said once per error.
        if (polled.error !== reported && polled.error !== "NETWORK") {
          const hint = polled.error === "HTTP_409" ? " Another server (or a webhook) is reading this bot's updates; only one can." : " Check TELEGRAM_BOT_TOKEN.";
          logNotice("telegram-bot", `Reading bot updates failed (${polled.error}); the bot will not answer until it recovers.${hint}`);
        }
        reported = polled.error;
        await pause(polled.error === "NETWORK" ? 5_000 : 60_000);
        continue;
      }
      reported = null;
      for (const update of polled.result) {
        offset = update.update_id + 1;
        await handle(update).catch((error: unknown) => logFailure("telegram-bot", "UPDATE_FAILED", error));
      }
    }
  }

  return { handle, run, allowed };
}

/** Answers the bot's buttons and commands while a bot is configured. The returned function stops it. */
export function startTelegramBot(deps: BotDeps) {
  if (!deps.config.telegram.enabled) return async () => {};
  const controller = new AbortController();
  const running = createTelegramBot(deps).run(controller.signal)
    .catch((error: unknown) => logFailure("telegram-bot", "BOT_STOPPED", error));
  return async () => {
    controller.abort();
    await running;
  };
}
