import { publicError } from "./validation.server";
import { createClient } from "@insforge/sdk";
import {
  getCookie,
  getRequestHeader,
  getRequestIP,
  getRequestUrl,
} from "@tanstack/react-start/server";
import { databasePool } from "./database.server";
import { getAppOrigin, getOptionalServerEnv, getPublicInsforgeConfig } from "./env.server";
import { issueSignedAdminSession, readSignedAdminSession } from "./admin-session.server";

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

type AdminUser = {
  id: string;
  email?: string;
};

const rateLimitBuckets = new Map<string, RateLimitEntry>();

export function getCorrelationId() {
  return (
    getRequestHeader("x-request-id") || getRequestHeader("x-correlation-id") || crypto.randomUUID()
  );
}

export function getRequestAuthToken(fallbackToken?: string | null) {
  const header = getRequestHeader("authorization");
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim();

  for (const cookieName of ["insforge_access_token"]) {
    const cookieValue = getCookie(cookieName);
    if (cookieValue) return cookieValue.replace(/^Bearer\s+/i, "").trim();
  }

  return fallbackToken?.trim() || undefined;
}

export function getRequestIdentity(scope: string, verifiedUserId?: string | null) {
  const ip = getRequestIP({ xForwardedFor: true }) || "unknown-ip";
  const userId =
    verifiedUserId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      verifiedUserId,
    )
      ? verifiedUserId
      : null;
  return `${scope}:${userId ? `user:${userId}` : `ip:${ip}`}`;
}

async function hashRateLimitKey(key: string) {
  const bytes = new TextEncoder().encode(key);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function resolveAdminCandidate(authToken?: string | null) {
  const token = getRequestAuthToken(authToken);
  if (!token) throw new Error("Admin authentication required.");

  const signed = await readSignedAdminSession(token);
  if (signed) {
    return { id: signed.userId, token, expiresAt: signed.expiresAt, needsSession: false };
  }

  const { client } = await createUserScopedInsforge(token);
  const { data, error } = await client.auth.getCurrentUser();
  if (error || !data?.user?.id) throw new Error("Admin authentication required.");
  return { id: data.user.id, email: data.user.email || undefined, token, needsSession: true };
}

export async function checkRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const keyHash = await hashRateLimitKey(key);
  const entry = rateLimitBuckets.get(keyHash);

  if (!entry || entry.resetAt <= now) {
    rateLimitBuckets.set(keyHash, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
    if (entry.count > limit) {
      throw publicError("Too many requests. Please wait a moment and try again.");
    }
  }

  if (rateLimitBuckets.size > 10_000) {
    for (const [bucketKey, bucket] of rateLimitBuckets) {
      if (bucket.resetAt <= now) rateLimitBuckets.delete(bucketKey);
    }
  }

  const { rows } = await databasePool.query<{ allowed: boolean }>(
    "SELECT public.consume_api_rate_limit($1, $2, $3) AS allowed",
    [keyHash, limit, Math.max(1, Math.ceil(windowMs / 1000))],
  );
  if (!rows[0]?.allowed) {
    throw publicError("Too many requests. Please wait a moment and try again.");
  }
}

export async function createUserScopedInsforge(authToken?: string | null) {
  const token = getRequestAuthToken(authToken);
  const { baseUrl, anonKey } = await getPublicInsforgeConfig();
  return {
    token,
    client: createClient({
      baseUrl,
      anonKey,
      accessToken: token,
      isServerMode: true,
    }),
  };
}

export async function getRequestUser(authToken?: string | null): Promise<AdminUser | null> {
  const { token, client } = await createUserScopedInsforge(authToken);
  if (!token) return null;

  const { data, error } = await client.auth.getCurrentUser();
  if (error || !data?.user) {
    throw publicError("Your session is invalid or expired. Please sign in again.");
  }

  return {
    id: data.user.id,
    email: data.user.email || undefined,
  };
}

export async function assertAdmin(authToken?: string | null) {
  const candidate = await resolveAdminCandidate(authToken);
  const { rows: adminRows } = await databasePool.query<{ is_admin: boolean }>(
    "SELECT public.check_is_admin_by_id($1::uuid) AS is_admin",
    [candidate.id],
  );
  if (!adminRows[0]?.is_admin) throw new Error("Admin access required.");
  const issuedSession = candidate.needsSession
    ? await issueSignedAdminSession(candidate.id, candidate.token)
    : null;

  return {
    id: candidate.id,
    email: candidate.email,
    token: candidate.token,
    expiresAt: candidate.expiresAt || issuedSession?.expiresAt,
  };
}

export async function authorizeAdminRequest(
  action: string,
  authToken?: string | null,
  limit = 180,
  windowMs = 60_000,
) {
  await assertTrustedRequestOrigin();
  const candidate = await resolveAdminCandidate(authToken);
  const identityHash = await hashRateLimitKey(getRequestIdentity(action, candidate.id));
  const { rows } = await databasePool.query<{ is_admin: boolean; allowed: boolean }>(
    `SELECT * FROM public.check_admin_and_rate_limit($1::uuid, $2, $3, $4)`,
    [candidate.id, identityHash, limit, Math.max(1, Math.ceil(windowMs / 1_000))],
  );
  if (!rows[0]?.is_admin) throw new Error("Admin access required.");
  if (!rows[0]?.allowed)
    throw publicError("Too many requests. Please wait a moment and try again.");
  if (candidate.needsSession) await issueSignedAdminSession(candidate.id, candidate.token);
  return { id: candidate.id, email: candidate.email, token: candidate.token };
}

export function getRequestOrigin() {
  const origin = getRequestHeader("origin");
  if (origin) return origin;
  const referer = getRequestHeader("referer");
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return undefined;
    }
  }
  return getRequestUrl({ xForwardedHost: true, xForwardedProto: true }).origin;
}

export async function assertTrustedRequestOrigin() {
  const suppliedOrigin = getRequestOrigin();
  const requestOrigin = getRequestUrl({ xForwardedHost: true, xForwardedProto: true }).origin;
  const configuredOrigin = await getAppOrigin();

  const allowedOrigins = new Set([requestOrigin, configuredOrigin].filter(Boolean));

  // Also accept any additional aliases (e.g. www subdomain, insforge.site)
  const aliases = (await getOptionalServerEnv("APP_ORIGIN_ALIASES")) ?? "";
  for (const alias of aliases.split(",")) {
    const trimmed = alias.trim();
    if (trimmed) allowedOrigins.add(trimmed);
  }

  if (suppliedOrigin && !allowedOrigins.has(suppliedOrigin)) {
    throw publicError("Request origin is not allowed.");
  }
}
