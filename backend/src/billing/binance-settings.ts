import type { AppDeps } from "../deps.ts";
import { badRequest, HttpError } from "../http/errors.ts";
import { decryptWithKey, encryptWithKey, purposeKey } from "../secrets.ts";
import type { BinanceCredentials, BinancePayClient } from "./binance-pay.ts";

// Binance Pay settings. Credentials are stored encrypted under their own purpose key and are
// never returned; a new key is accepted only after Binance confirms it can read and do nothing
// else. Settings cannot change while a customer has an open payment.

type SettingsDeps = Pick<AppDeps, "db" | "config" | "now">;

const SETTINGS_ID = 1;
const PAY_ID_PATTERN = /^[\x21-\x7E]{1,128}$/u;
const CREDENTIAL_PATTERN = /^[\x21-\x7E]{1,512}$/u;

export type BinanceSettingsInput = { enabled: unknown; payId: unknown; apiKey?: unknown; apiSecret?: unknown; clearCredentials?: unknown };

function credentialKey(config: SettingsDeps["config"]) {
  return purposeKey(config.proxyKeyEncryptionKey, "binance-credentials");
}

function optionalCredential(value: unknown, name: string) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" || !CREDENTIAL_PATTERN.test(value.trim())) throw badRequest(`${name} must be 1 to 512 visible characters.`, "INVALID_BINANCE_SETTINGS");
  return value.trim();
}

export function parseBinanceSettings(body: BinanceSettingsInput) {
  if (typeof body.enabled !== "boolean") throw badRequest("Enabled must be true or false.", "INVALID_BINANCE_SETTINGS");
  const payId = typeof body.payId === "string" ? body.payId.trim() : "";
  if (body.payId !== undefined && typeof body.payId !== "string") throw badRequest("Pay ID must be text.", "INVALID_BINANCE_SETTINGS");
  if (payId && !PAY_ID_PATTERN.test(payId)) throw badRequest("Pay ID must be 1 to 128 visible characters without spaces.", "INVALID_BINANCE_SETTINGS");
  const apiKey = optionalCredential(body.apiKey, "API key");
  const apiSecret = optionalCredential(body.apiSecret, "API secret");
  if (Boolean(apiKey) !== Boolean(apiSecret)) throw badRequest("Provide the API key and API secret together.", "INVALID_BINANCE_SETTINGS");
  if (body.clearCredentials !== undefined && typeof body.clearCredentials !== "boolean") throw badRequest("clearCredentials must be true or false.", "INVALID_BINANCE_SETTINGS");
  const clearCredentials = body.clearCredentials === true;
  if (clearCredentials && apiKey) throw badRequest("Either replace or clear the credentials, not both.", "INVALID_BINANCE_SETTINGS");
  return { enabled: body.enabled, payId, apiKey, apiSecret, clearCredentials };
}

type SettingsRow = { enabled: boolean; payId: string | null; apiKeyEncrypted: string | null; apiSecretEncrypted: string | null; updatedAt: Date } | null;

function publicSettings(row: SettingsRow) {
  return {
    enabled: row?.enabled ?? false,
    payId: row?.payId ?? "",
    apiCredentialsConfigured: Boolean(row?.apiKeyEncrypted && row.apiSecretEncrypted),
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

export function createBinanceSettings(deps: SettingsDeps, client: BinancePayClient) {
  const { db } = deps;

  async function read() {
    return publicSettings(await db.binanceSettings.findUnique({ where: { id: SETTINGS_ID } }));
  }

  /** The decrypted credentials and Pay ID for the worker. Never sent to a browser. */
  async function runtime() {
    const row = await db.binanceSettings.findUnique({ where: { id: SETTINGS_ID } });
    const key = credentialKey(deps.config);
    const credentials: BinanceCredentials = {
      apiKey: row?.apiKeyEncrypted ? decryptWithKey(row.apiKeyEncrypted, key) : "",
      apiSecret: row?.apiSecretEncrypted ? decryptWithKey(row.apiSecretEncrypted, key) : "",
    };
    return { enabled: row?.enabled ?? false, payId: row?.payId ?? "", credentials };
  }

  async function update(body: BinanceSettingsInput, actorId: string) {
    const input = parseBinanceSettings(body);
    const current = await runtime();
    const credentials: BinanceCredentials = input.clearCredentials
      ? { apiKey: "", apiSecret: "" }
      : input.apiKey ? { apiKey: input.apiKey, apiSecret: input.apiSecret } : current.credentials;
    if (input.enabled && (!input.payId || !credentials.apiKey || !credentials.apiSecret)) {
      throw badRequest("A Pay ID and read-only API credentials are required before Binance Pay can be enabled.", "BINANCE_SETTINGS_INCOMPLETE");
    }
    // Two read-only Binance calls. Done before the database transaction so it is never held open on the network.
    if (input.apiKey || (input.enabled && !current.enabled)) await client.validateCredentials(credentials);

    const key = credentialKey(deps.config);
    const data = {
      enabled: input.enabled,
      payId: input.payId || null,
      apiKeyEncrypted: credentials.apiKey ? encryptWithKey(credentials.apiKey, key) : null,
      apiSecretEncrypted: credentials.apiSecret ? encryptWithKey(credentials.apiSecret, key) : null,
      updatedById: actorId,
    };
    const saved = await db.$transaction(async (tx) => {
      await tx.binanceSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID }, update: {} });
      // Payment creation bumps the same row, so no payment can open between this count and the write.
      await tx.binanceSettings.updateMany({ where: { id: SETTINGS_ID }, data: { version: { increment: 1 } } });
      // Switching off or removing the key is always allowed; an open order still finishes from its own Pay ID snapshot.
      const changesTerms = (input.payId || null) !== (current.payId || null) || Boolean(input.apiKey) || (input.enabled && !current.enabled);
      const open = changesTerms ? await tx.binancePayment.count({ where: { activeUserKey: { not: null } } }) : 0;
      if (open > 0) throw new HttpError(409, "BINANCE_PAYMENTS_OPEN", "The Pay ID or key cannot change while customer payments are open. Pause recharges, wait for them to finish, then try again.");
      const row = await tx.binanceSettings.update({ where: { id: SETTINGS_ID }, data });
      await tx.auditLog.create({ data: { userId: actorId, action: "BINANCE_SETTINGS_UPDATED", metadata: {
        enabled: row.enabled, payId: row.payId ?? "", apiCredentialsConfigured: Boolean(row.apiKeyEncrypted),
        credentialsReplaced: Boolean(input.apiKey), credentialsCleared: input.clearCredentials,
      } } });
      return row;
    });
    return publicSettings(saved);
  }

  return { read, runtime, update };
}

export type BinanceSettingsService = ReturnType<typeof createBinanceSettings>;
