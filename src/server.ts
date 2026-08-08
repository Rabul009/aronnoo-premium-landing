import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import {
  getOptionalServerEnv,
  getPublicInsforgeConfig,
  isProductionRuntime,
} from "./lib/env.server";
import { logServerError } from "./lib/validation.server";
import { renderRobots, renderSitemap } from "./lib/seo.server";
import { ALLOWED_TRACKING_HOSTS } from "./lib/trackingSanitizer";
import { refreshAuth } from "@insforge/sdk/ssr";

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
  const trackingSources = ALLOWED_TRACKING_HOSTS.map((host) => `https://${host}`);

  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(self), geolocation=(), microphone=()");

  const connectSrc = [
    "'self'",
    "https://*.insforge.app",
    ...insforgeSources,
    "https://*.amazonaws.com",
    ...trackingSources,
  ].join(" ");

  const scriptSrc = ["'self'", `'nonce-${nonce}'`, ...trackingSources].join(" ");

  const imageSrc = [
    "'self'",
    "data:",
    "blob:",
    "https:",
    ...insforgeSources.filter((source) => !source.startsWith("ws")),
    ...trackingSources,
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
      `frame-src 'self' ${trackingSources.join(" ")}`,
      "object-src 'none'",
      "script-src-attr 'none'",
      "base-uri 'self'",
      "form-action 'self' https://www.facebook.com",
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
      const pathname = new URL(request.url).pathname;
      if (pathname === "/api/auth/refresh") {
        if (request.method !== "POST") {
          return await applySecurityHeaders(
            new Response("Method not allowed", { status: 405, headers: { allow: "POST" } }),
            request,
            nonce,
          );
        }
        const requestOrigin = new URL(request.url).origin;
        const suppliedOrigin = request.headers.get("origin");
        if (suppliedOrigin && suppliedOrigin !== requestOrigin) {
          return await applySecurityHeaders(
            new Response("Forbidden", { status: 403 }),
            request,
            nonce,
          );
        }
        const { baseUrl, anonKey } = await getPublicInsforgeConfig();
        const refreshed = await refreshAuth({
          request,
          baseUrl,
          anonKey,
          options: {
            accessToken: {
              httpOnly: false,
              sameSite: "lax",
              secure: isProductionRuntime(),
              path: "/",
            },
            refreshToken: {
              httpOnly: true,
              sameSite: "lax",
              secure: isProductionRuntime(),
              path: "/",
            },
          },
        });
        return await applySecurityHeaders(refreshed.response, request, nonce);
      }
      if (pathname === "/sitemap.xml") {
        const sitemap = await renderSitemap(request.url);
        const response = sitemap
          ? new Response(sitemap, {
              headers: {
                "content-type": "application/xml; charset=utf-8",
                "cache-control": "public, max-age=300, stale-while-revalidate=3600",
              },
            })
          : new Response("Sitemap origin is not configured.", { status: 503 });
        return await applySecurityHeaders(response, request, nonce);
      }
      if (pathname === "/robots.txt") {
        return await applySecurityHeaders(
          new Response(await renderRobots(request.url), {
            headers: {
              "content-type": "text/plain; charset=utf-8",
              "cache-control": "public, max-age=300",
            },
          }),
          request,
          nonce,
        );
      }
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
