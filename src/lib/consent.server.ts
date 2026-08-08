import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { getOptionalServerEnv } from "./env.server";
import { assertTrustedRequestOrigin, checkRateLimit, getRequestIdentity } from "./security.server";
import { logServerError, parseServerInput, safeClientError } from "./validation.server";

const CONSENT_COOKIE = "aronnoo_marketing_consent";
const CONSENT_VERSION = "1";
const MAX_AGE_SECONDS = 180 * 24 * 60 * 60;
const consentSchema = z.object({ choice: z.enum(["granted", "denied"]) }).strict();

export type MarketingConsent = "granted" | "denied" | null;

const signingKey = createServerOnlyFn(async () => {
  const key = await getOptionalServerEnv("CONSENT_SIGNING_KEY");
  if (!key || key.length < 32) throw new Error("Consent signing is not configured.");
  return key;
});

const signature = createServerOnlyFn(async (payload: string) => {
  const crypto = await import("node:crypto");
  return crypto
    .createHmac("sha256", await signingKey())
    .update(payload)
    .digest("base64url");
});

export const readVerifiedMarketingConsent = createServerOnlyFn(
  async (): Promise<MarketingConsent> => {
    const raw = getCookie(CONSENT_COOKIE);
    if (!raw) return null;
    const [version, choice, issuedAt, suppliedSignature] = raw.split(".");
    if (
      version !== CONSENT_VERSION ||
      !new Set(["granted", "denied"]).has(choice) ||
      !/^\d{10,13}$/.test(issuedAt || "") ||
      !suppliedSignature
    ) {
      return null;
    }
    const issued = Number(issuedAt);
    if (!Number.isFinite(issued) || Date.now() - issued > MAX_AGE_SECONDS * 1_000) return null;
    const payload = `${version}.${choice}.${issuedAt}`;
    const expected = await signature(payload);
    const crypto = await import("node:crypto");
    const expectedBuffer = Buffer.from(expected);
    const suppliedBuffer = Buffer.from(suppliedSignature);
    if (
      expectedBuffer.length !== suppliedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)
    ) {
      return null;
    }
    return choice as Exclude<MarketingConsent, null>;
  },
);

const writeMarketingConsentCookie = createServerOnlyFn(async (choice: "granted" | "denied") => {
  const issuedAt = String(Date.now());
  const payload = `${CONSENT_VERSION}.${choice}.${issuedAt}`;
  const signedValue = `${payload}.${await signature(payload)}`;
  setCookie(CONSENT_COOKIE, signedValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
});

export const getMarketingConsent = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return { success: true as const, choice: await readVerifiedMarketingConsent() };
  } catch (error) {
    logServerError("Marketing consent lookup failed", error);
    return { success: false as const, choice: null as MarketingConsent };
  }
});

export const setMarketingConsent = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(consentSchema, data))
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      await checkRateLimit(getRequestIdentity("marketing-consent"), 20, 60_000);
      await writeMarketingConsentCookie(data.choice);
      return { success: true as const, choice: data.choice };
    } catch (error) {
      logServerError("Marketing consent update failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Your privacy choice could not be saved."),
      };
    }
  });
