# 2026-11-02 — Telegram admin UI from Supproxy

## Goal
Give opproxy the same Telegram admin bot UI as the Supproxy reference (`Desktop/supproxy/supproxy/backend/src/services/telegram.ts`): alerts in its card format and the persistent 📊 Overview / ⏳ Pending keyboard.

## Findings
- A first local version (commit `d5d414a`, kept on `backup/telegram-webhook-d5d414a`) used a public webhook. Pushing it failed: `origin/main` was 47 commits ahead and already had Supproxy-style alert cards, an inline Overview button, `/overview`, several chats, and a long-polling bot that keeps the API on loopback.
- Telegram serves a bot either by webhook or by polling, never both, so the two designs could not coexist.
- Reference Pending lists MANUAL top-ups with Accept/Decline. opproxy creates only `BINANCE_PAY` and `CDK` transactions, so there are no manual top-ups.

## Plan
- [x] Merge `origin/main`, keeping the remote's long-polling bot and alert cards; drop the webhook module and `TELEGRAM_WEBHOOK_SECRET`.
- [x] Add the persistent keyboard, `/pending`, and the Pending list to `platform/telegram-bot.ts`.
- [x] Test: keyboard replies, empty Pending, Pending cards newest first with the keyboard only on the first message.
- [x] Docs: AGENTS.md, `.env.example`, PLAN.md.

## Review round 1 (2026-11-03)
- Listing Binance payments missed late matches (payment stays CANCELLED/EXPIRED with its transaction in review) and stuck credits, and showed `PROOF_REQUIRED` payments that wait on the customer. Pending now lists transactions in `REVIEW_REQUIRED` (`overview.reviewQueue`), newest first, as the shared `transactionCard` from `billing/transaction-alert.ts`.
- Also fixed: an alert's Overview button now brings the keyboard to a chat; keyboard text and commands match regardless of case (as the reference does); forum topics are answered in their topic.

## Review round 2 (2026-11-03)
- Round 1 had also merged Pending into one message, reworded it to "Needs review", and dropped `/help` and `/stats`. All three departed from the reference (`sendPendingList`, `handleMessage`), so they were restored: "⏳ Pending top-up requests: N" with the keyboard, then one card per message; "✅ No pending top-up requests."; `/stats`, `/help`, `/start` answer with the Overview.
- Stale docs and comments fixed (`.env.example`, the bot's command-menu, log and start comments, AGENTS.md's wording of what Pending lists).

## Review round 3 (2026-11-03)
- The reference card shows the customer's proof; ours had lost it. A Binance order held for its payment now shows `Proof` (the Binance transaction ID, "Screenshot", or "not provided"); fulfilment alerts never reach that branch, so they are unchanged.
- `.env.example` notes that keyboard taps in a group need the bot to be an admin or privacy mode off; commands always arrive.
- Left: the Overview counts a Binance order under both transactions and Binance payments (the remote's existing figure, unchanged). The emoji set follows Supproxy because the user asked for the same UI.

## Decisions
- Pending lists the transactions in review, the ones the Overview counts under "Needs review" as transactions, so the figure and the list agree. A Binance order held for an operator is always among them. No Accept/Decline: confirming needs a Binance transaction ID, so it stays in the web admin.
- Channels get the inline Overview button instead of the keyboard, because Telegram channels cannot show a reply keyboard.
- The keyboard appears with the first reply in a chat (a command, or the Overview button under an alert); the alerts keep the inline button, since they also go to channels.
