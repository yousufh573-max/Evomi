import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { Prisma } from "@prisma/client";
import { createAuthRoutes } from "./auth/routes.ts";
import { createCustomerRoutes } from "./customer/routes.ts";
import { asnCode, isPlaceCode, ISP_KEY, placeCode } from "./customer/proxy-lines.ts";
import { countriesByRegion } from "./provider/region-countries.ts";
import { createAdminRoutes } from "./admin/routes.ts";
import type { AppDeps } from "./deps.ts";
import { EvomiError } from "./provider/evomi-client.ts";
import { publicProviderError } from "./provider/errors.ts";
import { badRequest, HttpError } from "./http/errors.ts";
import { logFailure, logRequest } from "./logger.ts";
import { createMaintenanceGuard } from "./platform/maintenance.ts";

export function createApp(deps: AppDeps) {
  const { db, evomi, config } = deps;
  const app = express();
  const maintenance = createMaintenanceGuard(deps);

  app.disable("x-powered-by");
  // Behind a reverse proxy, request.ip must be the client, not the proxy, for login throttling and Turnstile.
  if (config.trustProxyHops > 0) app.set("trust proxy", config.trustProxyHops);
  app.use(helmet());
  app.use(cors({ origin: config.frontendOrigin, credentials: true }));
  app.use(express.json({ limit: "32kb" }));
  app.use((request, response, next) => {
    const requestId = randomUUID().slice(0, 12);
    const startedAt = Date.now();
    response.locals.requestId = requestId;
    response.setHeader("X-Request-Id", requestId);
    response.setHeader("Cache-Control", "no-store");
    response.once("finish", () => logRequest(request, response, startedAt, requestId));
    next();
  });
  app.use((request, _response, next) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return next();
    if (!request.headers.cookie?.includes(`${config.cookieName}=`)) return next();
    if (request.headers["x-opproxy-request"] !== "1") return next(new HttpError(403, "CSRF_REQUIRED", "Request header required."));
    next();
  });

  app.get("/api/health", (_request, response) => response.json({ ok: true }));
  app.get("/api/ready", async (_request, response) => {
    await db.$queryRaw`SELECT 1`;
    response.json({ ok: true });
  });
  app.get("/api/status/maintenance", async (_request, response) => {
    const state = await maintenance.read();
    response.json({ websiteMaintenance: state.websiteMaintenance, rechargeMaintenance: state.rechargeMaintenance, updatedAt: state.updatedAt?.toISOString() ?? null });
  });

  // Maintenance closes the customer area and public proxy data; admin routes and sign-in stay open.
  app.use("/api/auth", (_request, response, next) => { response.locals.routePrefix = "/api/auth"; next(); }, createAuthRoutes(deps, maintenance));
  app.use("/api/user", (_request, response, next) => { response.locals.routePrefix = "/api/user"; next(); }, maintenance.requireWebsiteAvailable, createCustomerRoutes(deps, maintenance));
  app.use("/api/admin", (_request, response, next) => { response.locals.routePrefix = "/api/admin"; next(); }, createAdminRoutes(deps, maintenance));
  // The browser gets purpose-built lists below; the provider's raw settings (about 1.5 MB) are never served.
  app.use("/api/proxy", maintenance.requireWebsiteAvailable);

  app.get("/api/proxy/countries", async (request, response) => {
    const poolType = request.query.poolType ?? "residential";
    if (poolType !== "residential") throw badRequest("Only residential targeting is available.", "UNSUPPORTED_PRODUCT");
    const settings = await evomi.getResidentialProxySettings();
    // Only codes the city list and proxy lines accept back.
    const countries = Object.entries(settings.data.countries).filter(([code]) => /^[A-Za-z]{2}$/u.test(code)).map(([code, name]) => ({ code, name, count: 0 })).sort(byName);
    response.json({ poolType, countries });
  });
  app.get("/api/proxy/cities", async (request, response) => {
    if (request.query.poolType && request.query.poolType !== "residential") throw badRequest("Only residential targeting is available.", "UNSUPPORTED_PRODUCT");
    const country = request.query.country;
    if (typeof country !== "string" || !/^[a-z]{2}$/iu.test(country)) throw badRequest("Country code is required.", "INVALID_COUNTRY");
    const settings = await evomi.getResidentialProxySettings();
    const cities = placeOptions(settings.data.cities.data.filter((item) => item.country_code.toLowerCase() === country.toLowerCase()));
    response.json({ poolType: "residential", cities });
  });
  // Regions are states and provinces. The provider's list carries no country, so each region is tagged with the
  // countries its name belongs to (region-countries.ts), and `country` narrows the list to one country's regions.
  // A line still sends the region alone: the gateway takes a country or a region, never both.
  app.get("/api/proxy/regions", async (request, response) => {
    if (request.query.poolType && request.query.poolType !== "residential") throw badRequest("Only residential targeting is available.", "UNSUPPORTED_PRODUCT");
    const country = request.query.country;
    if (country !== undefined && (typeof country !== "string" || !/^[a-z]{2}$/iu.test(country))) throw badRequest("Invalid country code.", "INVALID_COUNTRY");
    const settings = await evomi.getResidentialProxySettings();
    const tagged = regionsWithCountries(settings.data.regions.data);
    const wanted = typeof country === "string" ? country.toUpperCase() : "";
    const listed = wanted ? tagged.filter((region) => region.countries.includes(wanted)) : tagged;
    const countries = new Map(listed.map((region) => [region.id, region.countries]));
    const regions = placeOptions(listed).map((option) => ({ ...option, countries: countries.get(option.code) ?? [] }));
    response.json({ poolType: "residential", regions });
  });
  app.get("/api/proxy/continents", async (request, response) => {
    if (request.query.poolType && request.query.poolType !== "residential") throw badRequest("Only residential targeting is available.", "UNSUPPORTED_PRODUCT");
    const settings = await evomi.getResidentialProxySettings();
    response.json({ poolType: "residential", continents: placeOptions(Object.entries(settings.data.continents).map(([id, item]) => ({ id, name: item.name }))) });
  });
  app.get("/api/proxy/isps", async (request, response) => {
    if (request.query.poolType && request.query.poolType !== "residential") throw badRequest("Only residential targeting is available.", "UNSUPPORTED_PRODUCT");
    const country = request.query.country;
    if (country !== undefined && (typeof country !== "string" || !/^[a-z]{2}$/iu.test(country))) throw badRequest("Invalid country code.", "INVALID_COUNTRY");
    const settings = await evomi.getResidentialProxySettings();
    const isps = Object.entries(settings.data.isp)
      // Only keys a proxy line can carry are offered.
      .filter(([code, item]) => ISP_KEY.test(code) && (!country || item.countries.some((code) => code.toLowerCase() === country.toLowerCase())))
      .map(([code, item]) => ({ code, name: item.label, count: 0 }))
      .sort(byName);
    response.json({ poolType: "residential", isps });
  });
  app.get("/api/proxy/asns", async (request, response) => {
    if (request.query.poolType && request.query.poolType !== "residential") throw badRequest("Only residential targeting is available.", "UNSUPPORTED_PRODUCT");
    const settings = await evomi.getResidentialProxySettings();
    response.json({ poolType: "residential", asns: asnOptions(settings.data.asn) });
  });

  app.use("/api", (_request, _response, next) => next(new HttpError(404, "NOT_FOUND", "API route not found.")));
  app.use(errorHandler);
  return app;
}

// Tagged once per cached settings list (see countriesByRegion), and the tagged copies are kept alongside.
const taggedRegions = new WeakMap<object, Array<{ id: string; name: string; countries: string[] }>>();
function regionsWithCountries(regions: Array<{ id: string; name: string }>) {
  let tagged = taggedRegions.get(regions);
  if (!tagged) {
    const byId = countriesByRegion(regions);
    taggedRegions.set(regions, tagged = regions.map((region) => ({ ...region, countries: byId.get(region.id) ?? [] })));
  }
  return tagged;
}

// One option per usable code. The provider's id is the gateway code; ids a proxy line cannot carry are dropped.
// Different places can share a name (regions carry no country), so a shared name gets a display label with its code.
// The name itself is left as the provider gives it, so selections saved by name still match.
function placeOptions(items: Array<{ id: string; name: string }>) {
  const options = new Map<string, { code: string; name: string; label?: string; count: number }>();
  for (const item of items) {
    const code = item.id;
    if (isPlaceCode(code) && !options.has(code)) options.set(code, { code, name: item.name.trim(), count: 0 });
  }
  const uses = new Map<string, number>();
  // Names are grouped the way typed names are resolved, so every name the server would refuse as shared is labelled.
  for (const option of options.values()) uses.set(placeCode(option.name), (uses.get(placeCode(option.name)) ?? 0) + 1);
  for (const option of options.values()) if ((uses.get(placeCode(option.name)) ?? 0) > 1) option.label = `${option.name} (${option.code})`;
  return [...options.values()].sort(byName);
}

// Only ASNs a proxy-list request accepts back, once each, in numeric order.
function asnOptions(values: string[]) {
  const codes = [...new Set(values.map(asnCode))].filter((code) => /^AS\d{1,10}$/u.test(code));
  return codes.sort((left, right) => Number(left.slice(2)) - Number(right.slice(2))).map((code) => ({ code, name: code, count: 0 }));
}

// Lists are shown to people, so they are ordered by name, ignoring case and accents.
const nameCollator = new Intl.Collator("en", { sensitivity: "base" });
const byName = (left: { name: string; label?: string }, right: { name: string; label?: string }) => nameCollator.compare(left.label ?? left.name, right.label ?? right.name);

const errorHandler: ErrorRequestHandler = (error: unknown, request, response, next) => {
  if (response.headersSent) return next(error);
  let status = 500;
  let code = "INTERNAL_ERROR";
  let message = "Unexpected server error.";
  let retryable: boolean | undefined;
  let logCode: string | undefined;
  if (error instanceof HttpError) ({ status, code, message } = error);
  else if (error instanceof EvomiError) {
    const mapped = publicProviderError(error, request.user?.role === "ADMIN" ? "admin" : "customer");
    ({ status, code, message, retryable } = mapped);
    logCode = error.code;
    if (mapped.retryAfter) response.setHeader("Retry-After", mapped.retryAfter);
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
    status = 404; code = "NOT_FOUND"; message = "Record not found.";
  } else if (error instanceof SyntaxError && "body" in error) {
    status = 400; code = "INVALID_JSON"; message = "Request body must be valid JSON.";
  } else if (typeof error === "object" && error && "type" in error && error.type === "entity.too.large") {
    status = 413; code = "PAYLOAD_TOO_LARGE"; message = "Request body is too large.";
  }
  if (status >= 500) {
    const route = request.route?.path ? `${response.locals.routePrefix ?? request.baseUrl}${request.route.path}` : "route";
    response.locals.failureLogged = true;
    logFailure(String(response.locals.requestId), logCode ?? code, error, { method: request.method, route: String(route), status });
  }
  retryable ??= status === 408 || status === 429 || status >= 500;
  response.status(status).json({ error: message, code, retryable, requestId: response.locals.requestId });
};
