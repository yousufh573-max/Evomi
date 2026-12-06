import type { AddressInfo } from "node:net";
import { createApp } from "../../src/app.ts";
import type { AppDeps } from "../../src/deps.ts";

export type TestResponse = { status: number; headers: Headers; body: Record<string, unknown> & { code?: string; error?: string }; text: string };
type RequestOptions = { body?: unknown; cookie?: string; headers?: Record<string, string>; csrf?: boolean };

/** Starts the assembled application on an ephemeral loopback port. */
export async function startApp(deps: AppDeps) {
  const server = createApp(deps).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function request(method: string, path: string, options: RequestOptions = {}): Promise<TestResponse> {
    const headers: Record<string, string> = { ...options.headers };
    if (options.cookie) headers.Cookie = options.cookie;
    if (options.csrf !== false && method !== "GET") headers["x-opproxy-request"] = "1";
    let body: string | undefined;
    if (options.body !== undefined) {
      body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
      headers["Content-Type"] ??= "application/json";
    }
    const response = await fetch(`${url}${path}`, { method, headers, body });
    const text = await response.text();
    let parsed: TestResponse["body"] = {};
    try { parsed = text ? JSON.parse(text) : {}; } catch { /* non-JSON body */ }
    return { status: response.status, headers: response.headers, body: parsed, text };
  }

  return {
    url,
    request,
    get: (path: string, options?: RequestOptions) => request("GET", path, options),
    post: (path: string, options?: RequestOptions) => request("POST", path, options),
    put: (path: string, options?: RequestOptions) => request("PUT", path, options),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export type TestApp = Awaited<ReturnType<typeof startApp>>;
