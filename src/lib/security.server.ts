import { createClient } from "@insforge/sdk";
import {
  getCookie,
  getRequestHeader,
  getRequestIP,
  getRequestUrl,
} from "@tanstack/react-start/server";
import { getAppOrigin, getDatabaseUrl, getPublicInsforgeConfig } from "./env.server";

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

type AdminUser = {
  id: string;
  email?: string;
};

const rateLimitBuckets = new Map<string, RateLimitEntry>();
let rateLimitPoolPromise: Promise<import("pg").Pool> | null = null;

const SENSITIVE_KEY_PATTERN =
  /token|secret|password|authorization|cookie|api[_-]?key|capi|phone|email|address|shipping|customer|recipient|user[_-]?id/i;

export function redactSensitive(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitive(value.message),
    };
  }

  if (Array.isArray(value)) return value.map((item) => redactSensitive(item));

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, val]) => [
        key,
        SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : redactSensitive(val),
      ]),
    );
  }

  if (typeof value === "string") {
    return value
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
      .replace(/(postgres(?:ql)?:\/\/[^:]+:)[^@]+(@)/gi, "$1[REDACTED]$2")
      .replace(/anon_[a-f0-9]{24,}/gi, "anon_[REDACTED]")
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
      .replace(/(?:\+?880|0)1[3-9]\d{8}/g, "[REDACTED_PHONE]");
  }

  return value;
}

export function logServerError(label: string, error: unknown, details?: Record<string, unknown>) {
  console.error(label, redactSensitive({ error, details }));
}

export function getCorrelationId() {
  return (
    getRequestHeader("x-request-id") || getRequestHeader("x-correlation-id") || crypto.randomUUID()
  );
}

export function getRequestAuthToken(fallbackToken?: string | null) {
  const header = getRequestHeader("authorization");
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim();

  for (const cookieName of [
    "aronnoo_admin_session",
    "insforge_access_token",
    "access_token",
    "Authorization",
  ]) {
    const cookieValue = getCookie(cookieName);
    if (cookieValue) return cookieValue.replace(/^Bearer\s+/i, "").trim();
  }

  return fallbackToken?.trim() || undefined;
}

export function getRequestIdentity(scope: string, token?: string) {
  const ip = getRequestIP({ xForwardedFor: true }) || "unknown-ip";
  return `${scope}:${token ? `user:${token.slice(-16)}` : `ip:${ip}`}`;
}

async function hashRateLimitKey(key: string) {
  const bytes = new TextEncoder().encode(key);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function getRateLimitPool() {
  if (!rateLimitPoolPromise) {
    rateLimitPoolPromise = (async () => {
      const pg = (await import("pg")).default;
      return new pg.Pool({
        connectionString: await getDatabaseUrl(),
        max: 4,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 5_000,
        allowExitOnIdle: true,
      });
    })().catch((error) => {
      rateLimitPoolPromise = null;
      throw error;
    });
  }
  return rateLimitPoolPromise;
}

export async function checkRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const entry = rateLimitBuckets.get(key);

  if (!entry || entry.resetAt <= now) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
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

  const keyHash = await hashRateLimitKey(key);
  const pool = await getRateLimitPool();
  const { rows } = await pool.query<{ allowed: boolean }>(
    "SELECT public.consume_api_rate_limit($1, $2, $3) AS allowed",
    [keyHash, limit, Math.max(1, Math.ceil(windowMs / 1000))],
  );
  if (!rows[0]?.allowed) {
    throw publicError("Too many requests. Please wait a moment and try again.");
  }
}

export function validateUuid(value: string | null | undefined, label: string) {
  if (
    !value ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    throw publicError(`${label} is invalid.`);
  }
  return value;
}

export function validateBoundedString(
  value: unknown,
  label: string,
  minLength: number,
  maxLength: number,
) {
  const normalized = String(value ?? "").trim();
  if (normalized.length < minLength || normalized.length > maxLength) {
    throw publicError(`${label} is invalid.`);
  }
  if (
    [...normalized].some((character) => {
      const code = character.charCodeAt(0);
      return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127;
    })
  ) {
    throw publicError(`${label} contains unsupported characters.`);
  }
  return normalized;
}

export function validateEmail(value: unknown) {
  const email = validateBoundedString(value, "Email", 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw publicError("Email is invalid.");
  }
  return email;
}

export function safeClientError(error: unknown, fallback: string) {
  if (error instanceof Error && error.name === "PublicError") return error.message;
  return fallback;
}

export function publicError(message: string) {
  const error = new Error(message);
  error.name = "PublicError";
  return error;
}

export function assertFiniteMoney(value: unknown, label: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) {
    throw publicError(`${label} is invalid.`);
  }
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function assertPositiveInteger(value: unknown, label: string, max: number) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) {
    throw publicError(`${label} is invalid.`);
  }
  return number;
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
  if (error || !data?.user) return null;

  return {
    id: data.user.id,
    email: data.user.email || undefined,
  };
}

export async function assertAdmin(authToken?: string | null) {
  const { token, client } = await createUserScopedInsforge(authToken);
  if (!token) throw new Error("Admin authentication required.");

  const { data: authData, error: authError } = await client.auth.getCurrentUser();
  if (authError || !authData?.user) throw new Error("Admin authentication required.");

  const { data: adminRow, error } = await client.database
    .from("admins")
    .select("user_id")
    .eq("user_id", authData.user.id)
    .single();

  if (error || !adminRow) throw new Error("Admin access required.");

  return {
    id: authData.user.id,
    email: authData.user.email || undefined,
    token,
  };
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
  if (suppliedOrigin && !allowedOrigins.has(suppliedOrigin)) {
    throw publicError("Request origin is not allowed.");
  }
}
