import { createServerOnlyFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { getOptionalServerEnv, isProductionRuntime } from "./env.server";

const ADMIN_SESSION_COOKIE = "aronnoo_admin_session";
const ADMIN_SESSION_VERSION = 1;
const MAX_SESSION_SECONDS = 5 * 60;

type AdminSessionPayload = {
  version: number;
  userId: string;
  tokenHash: string;
  issuedAt: number;
  expiresAt: number;
};

type AdminSessionGlobal = typeof globalThis & {
  __aronnooAdminSessionDevelopmentKey?: string;
};

const sessionGlobal = globalThis as AdminSessionGlobal;

function encode(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

async function getSigningKey() {
  const configured = await getOptionalServerEnv("ADMIN_SESSION_SIGNING_KEY");
  if (configured && configured.length >= 32) return configured;
  if (isProductionRuntime()) {
    throw new Error("ADMIN_SESSION_SIGNING_KEY must contain at least 32 characters.");
  }

  if (!sessionGlobal.__aronnooAdminSessionDevelopmentKey) {
    const crypto = await import("node:crypto");
    sessionGlobal.__aronnooAdminSessionDevelopmentKey = crypto
      .randomBytes(32)
      .toString("base64url");
  }
  return sessionGlobal.__aronnooAdminSessionDevelopmentKey;
}

async function digest(value: string) {
  const crypto = await import("node:crypto");
  return crypto.createHash("sha256").update(value).digest("base64url");
}

async function sign(value: string) {
  const crypto = await import("node:crypto");
  return crypto
    .createHmac("sha256", await getSigningKey())
    .update(value)
    .digest("base64url");
}

function accessTokenExpiry(token: string) {
  try {
    const [, payload] = token.split(".");
    if (!payload) return null;
    const parsed = JSON.parse(decode(payload)) as { exp?: unknown };
    return typeof parsed.exp === "number" && Number.isFinite(parsed.exp) ? parsed.exp : null;
  } catch {
    return null;
  }
}

export const clearSignedAdminSession = createServerOnlyFn(() => {
  deleteCookie(ADMIN_SESSION_COOKIE, { path: "/" });
});

export const issueSignedAdminSession = createServerOnlyFn(
  async (userId: string, accessToken: string) => {
    const nowSeconds = Math.floor(Date.now() / 1_000);
    const tokenExpiresAt = accessTokenExpiry(accessToken) ?? nowSeconds + MAX_SESSION_SECONDS;
    const expiresAt = Math.min(tokenExpiresAt, nowSeconds + MAX_SESSION_SECONDS);
    if (expiresAt <= nowSeconds) throw new Error("Admin access token has expired.");

    const payload: AdminSessionPayload = {
      version: ADMIN_SESSION_VERSION,
      userId,
      tokenHash: await digest(accessToken),
      issuedAt: nowSeconds,
      expiresAt,
    };
    const encodedPayload = encode(JSON.stringify(payload));
    setCookie(ADMIN_SESSION_COOKIE, `${encodedPayload}.${await sign(encodedPayload)}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProductionRuntime(),
      path: "/",
      maxAge: Math.max(1, expiresAt - nowSeconds),
    });
    return payload;
  },
);

export const readSignedAdminSession = createServerOnlyFn(
  async (accessToken: string): Promise<AdminSessionPayload | null> => {
    const raw = getCookie(ADMIN_SESSION_COOKIE);
    if (!raw) return null;
    const [encodedPayload, suppliedSignature] = raw.split(".");
    if (!encodedPayload || !suppliedSignature) return null;

    const expectedSignature = await sign(encodedPayload);
    const crypto = await import("node:crypto");
    const expected = Buffer.from(expectedSignature);
    const supplied = Buffer.from(suppliedSignature);
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
      return null;
    }

    try {
      const payload = JSON.parse(decode(encodedPayload)) as AdminSessionPayload;
      const nowSeconds = Math.floor(Date.now() / 1_000);
      if (
        payload.version !== ADMIN_SESSION_VERSION ||
        !/^[0-9a-f-]{36}$/i.test(payload.userId) ||
        payload.expiresAt <= nowSeconds ||
        payload.issuedAt > nowSeconds + 30 ||
        payload.expiresAt - payload.issuedAt > MAX_SESSION_SECONDS ||
        payload.tokenHash !== (await digest(accessToken))
      ) {
        return null;
      }
      return payload;
    } catch {
      return null;
    }
  },
);
