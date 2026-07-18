import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { getOptionalServerEnv, isProductionRuntime } from "./lib/env.server";
import { logServerError } from "./lib/security.server";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  logServerError(
    "Catastrophic SSR response",
    consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`),
  );
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function getCspOriginSources(rawUrl: string | undefined) {
  if (!rawUrl) return [];
  try {
    const url = new URL(rawUrl);
    const sources = [url.origin];
    if (url.protocol === "https:") sources.push(`wss://${url.host}`);
    if (url.protocol === "http:") sources.push(`ws://${url.host}`);
    return sources;
  } catch {
    return [];
  }
}

function getViteEnv(name: string) {
  return (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[name];
}

function createCspNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function applySecurityHeaders(response: Response, request: Request, nonce: string) {
  const headers = new Headers(response.headers);
  const requestUrl = new URL(request.url);
  const isHttps = requestUrl.protocol === "https:";
  const insforgeSources = getCspOriginSources(
    getViteEnv("VITE_INSFORGE_URL") || (await getOptionalServerEnv("VITE_INSFORGE_URL")),
  );

  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(self), geolocation=(), microphone=()");

  const connectSrc = [
    "'self'",
    "https://*.insforge.app",
    ...insforgeSources,
    "https://graph.facebook.com",
    "https://www.google-analytics.com",
    "https://analytics.google.com",
    "https://analytics.tiktok.com",
    "https://bat.bing.com",
    "https://*.clarity.ms",
  ].join(" ");

  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "https://connect.facebook.net",
    "https://www.googletagmanager.com",
    "https://www.google-analytics.com",
    "https://analytics.tiktok.com",
    "https://static.ads-twitter.com",
    "https://bat.bing.com",
    "https://www.clarity.ms",
  ].join(" ");

  const imageSrc = [
    "'self'",
    "data:",
    "blob:",
    "https:",
    ...insforgeSources.filter((source) => !source.startsWith("ws")),
    "https://www.facebook.com",
    "https://www.google-analytics.com",
  ].join(" ");

  headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      `img-src ${imageSrc}`,
      `connect-src ${connectSrc}`,
      "frame-src 'self' https://www.facebook.com https://www.googletagmanager.com",
      "object-src 'none'",
      "script-src-attr 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );

  if (isProductionRuntime() && isHttps) {
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const nonce = createCspNonce();
    const requestWithNonce = request.clone();
    requestWithNonce.headers.set("x-csp-nonce", nonce);

    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(requestWithNonce, env, ctx);
      return await applySecurityHeaders(
        await normalizeCatastrophicSsrResponse(response),
        request,
        nonce,
      );
    } catch (error) {
      logServerError("Unhandled server request failure", error);
      return await applySecurityHeaders(
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        request,
        nonce,
      );
    }
  },
};
