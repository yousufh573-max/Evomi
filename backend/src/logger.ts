import type { Request, Response } from "express";

type Level = "INFO" | "WARN" | "ERROR";
export type LogEntry = { timestamp: string; level: "warn" | "error"; source: string; message: string; requestId?: string; method?: string; path?: string; statusCode?: number; errorName?: string };
const recent: LogEntry[] = [];

function remember(entry: LogEntry) {
  recent.push(entry);
  if (recent.length > 500) recent.shift();
}

export function logDates() { return [...new Set(recent.map((item) => item.timestamp.slice(0, 10)))].sort().reverse(); }
export function logEntries(date: string, level?: "warn" | "error") {
  return recent.filter((item) => item.timestamp.startsWith(date) && (!level || item.level === level)).slice(-200).reverse();
}

function log(level: Level, message: string) {
  const line = `${new Date().toISOString()} ${level.padEnd(5)} ${message}`;
  if (level === "ERROR") console.error(line);
  else console.log(line);
}

export function logReady(host: string, port: number) { log("INFO", `API ready at http://${host}:${port}`); }
export function logStartupFailure(message: string) { log("ERROR", `Startup failed: ${message}`); }
export function logStartupWarning(message: string) { log("WARN", message); }

/** An operator-relevant event from a background job. Pass identifiers only, never credentials or bodies. */
export function logNotice(source: string, message: string, reference?: string) {
  log("WARN", `${source}: ${message}${reference ? ` ref=${reference}` : ""}`);
  remember({ timestamp: new Date().toISOString(), level: "warn", source, message, requestId: reference });
}

export function logRequest(request: Request, response: Response, startedAt: number, requestId: string) {
  if (response.locals.failureLogged && process.env.LOG_REQUESTS !== "true") return;
  if (response.statusCode < 500 && response.statusCode !== 429 && process.env.LOG_REQUESTS !== "true") return;
  const level: Level = response.statusCode >= 500 ? "ERROR" : response.statusCode >= 400 ? "WARN" : "INFO";
  // Only the route pattern is logged. Query strings, credentials and bodies never enter logs.
  const route = request.route?.path ? `${response.locals.routePrefix ?? request.baseUrl}${request.route.path}` : (response.statusCode === 404 ? "unmatched" : "route");
  if (level !== "INFO" || process.env.LOG_REQUESTS === "true") {
    log(level, `${request.method} ${route} ${response.statusCode} ${Date.now() - startedAt}ms id=${requestId}`);
  }
  if (level !== "INFO") remember({ timestamp: new Date().toISOString(), level: level.toLowerCase() as "warn" | "error", source: "http", message: response.statusCode >= 500 ? "Request failed" : "Request rejected", requestId, method: request.method, path: String(route), statusCode: response.statusCode });
}

export function logFailure(requestId: string, code: string, error: unknown, context?: { method: string; route: string; status: number }) {
  const prismaCode = typeof error === "object" && error && "code" in error && typeof error.code === "string" && /^P\d{4}$/u.test(error.code) ? `:${error.code}` : "";
  const kind = error instanceof Error ? `${error.name}${prismaCode}` : "UnknownError";
  // The provider's HTTP status is the one upstream detail worth logging; it is never sensitive.
  const upstream = typeof error === "object" && error && "upstreamStatus" in error && typeof error.upstreamStatus === "number" ? ` upstream=${error.upstreamStatus}` : "";
  const location = context ? `${context.method} ${context.route} ${context.status} ` : "";
  log("ERROR", `${location}id=${requestId} code=${code} kind=${kind}${upstream}`);
  remember({ timestamp: new Date().toISOString(), level: "error", source: "backend", message: code, requestId, errorName: kind, method: context?.method, path: context?.route, statusCode: context?.status });
}
