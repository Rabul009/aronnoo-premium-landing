import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP, getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { extractPixelIdsFromInput } from "./metaTracking";
import { databasePool } from "./database.server";
import { getAppOrigin, getOptionalServerEnv, requireServerEnv } from "./env.server";
import {
  logServerError,
  optionalAuthTokenSchema,
  parseServerInput,
  publicError,
  safeClientError,
  validateBoundedString,
} from "./validation.server";
import {
  assertTrustedRequestOrigin,
  authorizeAdminRequest,
  checkRateLimit,
  getRequestIdentity,
} from "./security.server";
import { readVerifiedMarketingConsent } from "./consent.server";

const TOKEN_MASK = "********";
const ALLOWED_CAPI_EVENTS = new Set([
  "PageView",
  "ViewContent",
  "Search",
  "AddToCart",
  "InitiateCheckout",
  "Purchase",
  "Lead",
  "CompleteRegistration",
]);

type CapiCustomData = {
  currency?: string;
  value?: number;
  content_ids?: string[];
  contents?: Array<Record<string, unknown>>;
  content_type?: string;
  order_id?: string;
  search_string?: string;
  [key: string]: unknown;
};

type MetaApiResponse = {
  error?: { message?: string };
  [key: string]: unknown;
};

const capiEventNameSchema = z.enum([
  "PageView",
  "ViewContent",
  "Search",
  "AddToCart",
  "InitiateCheckout",
  "Purchase",
  "Lead",
  "CompleteRegistration",
]);
const capiCustomDataSchema = z
  .object({
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    value: z.coerce.number().finite().min(0).max(100_000_000).optional(),
    content_ids: z.array(z.string().trim().min(1).max(128)).max(100).optional(),
    contents: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(128),
            quantity: z.coerce.number().int().min(1).max(999),
            item_price: z.coerce.number().finite().min(0).max(100_000_000).optional(),
          })
          .strict(),
      )
      .max(100)
      .optional(),
    content_type: z.string().trim().max(200).optional(),
    content_name: z.string().trim().max(200).optional(),
    content_category: z.string().trim().max(200).optional(),
    order_id: z.string().trim().max(200).optional(),
    search_string: z.string().trim().max(200).optional(),
    quantity: z.coerce.number().int().min(0).max(10_000).optional(),
    num_items: z.coerce.number().int().min(0).max(10_000).optional(),
  })
  .strict();
const capiUserDataSchema = z
  .object({
    em: z.string().max(254).optional(),
    ph: z.string().max(40).optional(),
    fn: z.string().max(100).optional(),
    ln: z.string().max(100).optional(),
    ct: z.string().max(100).optional(),
    st: z.string().max(100).optional(),
    country: z.string().max(2).optional(),
    zp: z.string().max(20).optional(),
  })
  .strict();
const capiEventSchema = z
  .object({
    eventName: capiEventNameSchema,
    eventId: z
      .string()
      .trim()
      .min(8)
      .max(128)
      .regex(/^[A-Za-z0-9._:-]+$/),
    eventSourceUrl: z.string().url().max(2_048),
    userAgent: z.string().max(512).optional(),
    fbp: z.string().max(250).optional(),
    fbc: z.string().max(250).optional(),
    userData: capiUserDataSchema.optional(),
    customData: capiCustomDataSchema.optional(),
    isTest: z.boolean().optional(),
  })
  .strict();
const metaSettingsSchema = z.object({
  authToken: optionalAuthTokenSchema,
  pixelEnabled: z.boolean().optional().transform((v) => Boolean(v)),
  pixelId: z.string().max(20_000).optional().nullable().transform((v) => v || ""),
  customCode: z.string().max(20_000).optional().nullable().transform((v) => v || ""),
  capiEnabled: z.boolean().optional().transform((v) => Boolean(v)),
  capiToken: z.string().max(20_000).optional().nullable().transform((v) => v || ""),
  testEventCode: z.string().max(128).optional().nullable().transform((v) => v || ""),
  advancedMatching: z.boolean().optional().transform((v) => v ?? true),
  debugLogging: z.boolean().optional().transform((v) => v ?? false),
});

function sanitizePixelIds(raw: string | null | undefined) {
  return extractPixelIdsFromInput(raw);
}

function sanitizeCapiTokens(raw: string | null | undefined) {
  if (!raw) return [];
  return raw
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length >= 20 && !/[\s<>"']/.test(token));
}

function normalizeTextForHash(value: string | undefined, maxLength = 256) {
  if (!value) return undefined;
  const normalized = value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .slice(0, maxLength);
  return normalized || undefined;
}

function normalizeEmailForHash(value: string | undefined) {
  const email = normalizeTextForHash(value, 254);
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
}

function normalizePhoneForHash(value: string | undefined) {
  if (!value) return undefined;
  let digits = value.replace(/\D/g, "");
  if (/^01[3-9]\d{8}$/.test(digits)) digits = `88${digits}`;
  else if (/^1[3-9]\d{8}$/.test(digits)) digits = `880${digits}`;
  return /^8801[3-9]\d{8}$/.test(digits) ? digits : undefined;
}

function sanitizeCustomData(value: CapiCustomData | undefined) {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, unknown> = {};
  if (typeof value.currency === "string" && /^[A-Z]{3}$/.test(value.currency)) {
    result.currency = value.currency;
  }
  if (Number.isFinite(Number(value.value)) && Number(value.value) >= 0) {
    result.value = Math.min(100_000_000, Number(value.value));
  }
  if (Array.isArray(value.content_ids)) {
    result.content_ids = value.content_ids
      .slice(0, 100)
      .map((id) => String(id).trim().slice(0, 128))
      .filter(Boolean);
  }
  if (Array.isArray(value.contents)) {
    result.contents = value.contents.slice(0, 100).flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const id = String(entry.id || "")
        .trim()
        .slice(0, 128);
      const quantity = Number(entry.quantity);
      if (!id || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) return [];
      const itemPrice = Number(entry.item_price);
      return [
        {
          id,
          quantity,
          ...(Number.isFinite(itemPrice) && itemPrice >= 0 && itemPrice <= 100_000_000
            ? { item_price: itemPrice }
            : {}),
        },
      ];
    });
  }
  for (const key of ["content_type", "content_name", "content_category", "order_id"] as const) {
    if (typeof value[key] === "string") result[key] = value[key].trim().slice(0, 200);
  }
  if (typeof value.search_string === "string") {
    result.search_string = value.search_string.trim().slice(0, 200);
  }
  for (const key of ["quantity", "num_items"] as const) {
    const amount = Number(value[key]);
    if (Number.isInteger(amount) && amount >= 0 && amount <= 10_000) result[key] = amount;
  }
  return result;
}

async function hashNormalized(value: string | undefined) {
  if (!value) return undefined;
  const crypto = (await import("crypto")).default;
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function sendMetaRequest(
  pixelId: string,
  token: string,
  eventPayload: Record<string, unknown>,
) {
  const configuredVersion = (await getOptionalServerEnv("META_GRAPH_API_VERSION")) || "v25.0";
  const apiVersion = /^v\d{1,2}\.\d$/.test(configuredVersion) ? configuredVersion : "v25.0";
  const url = `https://graph.facebook.com/${apiVersion}/${pixelId}/events`;
  let lastError = "Meta API request failed.";

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...eventPayload, access_token: token }),
        signal: controller.signal,
      });
      const json = (await response.json().catch(() => ({}))) as MetaApiResponse;
      if (response.ok) return { response, json };
      lastError = json.error?.message || `Meta API returned ${response.status}.`;
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      lastError =
        error instanceof Error && error.name === "AbortError"
          ? "Meta API timed out."
          : "Meta API request failed.";
    } finally {
      clearTimeout(timeout);
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
  }

  throw new Error(lastError);
}

async function assertAllowedEventOrigin(eventSourceUrl: string) {
  let eventUrl: URL;
  try {
    eventUrl = new URL(eventSourceUrl);
  } catch {
    throw publicError("Invalid event source URL.");
  }

  await assertTrustedRequestOrigin();

  const configuredOrigin = await getAppOrigin();
  const requestOrigin = getRequestUrl({
    xForwardedHost: true,
    xForwardedProto: true,
  }).origin;
  const allowedOrigins = new Set([requestOrigin, configuredOrigin].filter(Boolean));

  if (!allowedOrigins.has(eventUrl.origin)) {
    throw publicError("Event source origin is not allowed.");
  }
}

export const saveMetaSettings = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(metaSettingsSchema, data))
  .handler(async ({ data: payload }): Promise<{ success: boolean; error?: string }> => {
    try {
      await authorizeAdminRequest("save-meta-settings", payload.authToken, 20, 60_000);

      const encryptionKey = await requireServerEnv("META_CAPI_ENCRYPTION_KEY");
      const client = await databasePool.connect();

      try {
        const rawCapiToken = payload.capiToken || "";
        const testEventCode = payload.testEventCode || "";
        const sanitizedPixelIds = sanitizePixelIds(payload.pixelId).slice(0, 5);
        const pixelIds = sanitizedPixelIds.join(", ");
        const isMasked = rawCapiToken === TOKEN_MASK || rawCapiToken === "";
        const rawTokens = rawCapiToken
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        const tokens = sanitizeCapiTokens(rawCapiToken).slice(0, 5);
        const customCode = payload.customCode?.trim() || "";

        if (sanitizedPixelIds.length > 5) {
          return { success: false, error: "You can only configure up to 5 Meta Pixel IDs." };
        }
        if (
          (payload.pixelEnabled || payload.capiEnabled) &&
          !sanitizedPixelIds.length &&
          !customCode
        ) {
          return {
            success: false,
            error: "No valid numeric Meta Pixel ID could be extracted from your input. Please paste your Meta code snippet or enter numeric Pixel IDs.",
          };
        }
        if (!isMasked && rawTokens.length !== tokens.length) {
          return { success: false, error: "One or more CAPI access tokens are invalid." };
        }
        if (tokens.length > 1 && tokens.length !== sanitizedPixelIds.length) {
          return {
            success: false,
            error: "Provide one CAPI token or one token for every configured Pixel ID.",
          };
        }
        if (testEventCode && !/^[A-Za-z0-9_-]{1,128}$/.test(testEventCode)) {
          return { success: false, error: "Meta test event code is invalid." };
        }

        let tokenSql = "";
        const values: unknown[] = [
          payload.pixelEnabled,
          pixelIds,
          payload.capiEnabled,
          testEventCode.trim() || null,
          payload.advancedMatching,
          payload.debugLogging,
          customCode || null,
        ];

        if (!isMasked && (tokens.length > 0 || rawCapiToken === "")) {
          const joinedTokens = tokens.join(", ");
          tokenSql = ", meta_capi_token = pgp_sym_encrypt($8, $9)";
          values.push(joinedTokens || null, encryptionKey);
        }

        const checkRes = await client.query(
          "SELECT id, (meta_capi_token IS NOT NULL) AS has_capi_token FROM public.store_settings LIMIT 1",
        );
        if (
          payload.capiEnabled &&
          !tokens.length &&
          (!isMasked || !checkRes.rows[0]?.has_capi_token)
        ) {
          return { success: false, error: "A CAPI access token is required." };
        }
        if (checkRes.rowCount === 0) {
          await client.query(
            `
              INSERT INTO public.store_settings (
                meta_pixel_enabled,
                meta_pixel_id,
                meta_capi_enabled,
                meta_test_event_code,
                meta_advanced_matching,
                meta_debug_logging,
                meta_pixel_custom_code
                ${!isMasked && tokens.length > 0 ? ", meta_capi_token" : ""}
              ) VALUES (
                $1, $2, $3, $4, $5, $6, $7
                ${!isMasked && tokens.length > 0 ? ", pgp_sym_encrypt($8, $9)" : ""}
              )
            `,
            values,
          );
        } else {
          await client.query(
            `
              UPDATE public.store_settings SET
                meta_pixel_enabled = $1,
                meta_pixel_id = $2,
                meta_capi_enabled = $3,
                meta_test_event_code = $4,
                meta_advanced_matching = $5,
                meta_debug_logging = $6,
                meta_pixel_custom_code = $7
                ${tokenSql},
                updated_at = CURRENT_TIMESTAMP
            `,
            values,
          );
        }

        return { success: true };
      } finally {
        client.release();
      }
    } catch (error) {
      logServerError("Failed to save Meta settings", error);
      return { success: false, error: safeClientError(error, "Meta settings could not be saved.") };
    }
  });

export const sendCapiEvent = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(capiEventSchema, data))
  .handler(async ({ data: payload }) => {
    try {
      if (!ALLOWED_CAPI_EVENTS.has(payload.eventName)) {
        throw publicError("Event is not allowed.");
      }

      const eventId = validateBoundedString(payload.eventId, "Event ID", 8, 128);
      if (!/^[A-Za-z0-9._:-]+$/.test(eventId)) throw publicError("Event ID is invalid.");
      validateBoundedString(payload.eventSourceUrl, "Event source URL", 8, 2048);

      if (!payload.eventSourceUrl.startsWith("http")) {
        return { success: false, error: "Event source URL is invalid." };
      }

      await assertAllowedEventOrigin(payload.eventSourceUrl);
      const isTestCall = Boolean(payload.isTest || payload.eventId.startsWith("test_"));
      if (!isTestCall && (await readVerifiedMarketingConsent()) !== "granted") {
        return { success: false as const, reason: "Marketing consent is not granted" };
      }
      await checkRateLimit(getRequestIdentity("capi-event"), 120, 60_000);

      const encryptionKey = await requireServerEnv("META_CAPI_ENCRYPTION_KEY");
      const client = await databasePool.connect();

      try {
        const res = await client.query(
          `
            SELECT
              meta_pixel_id,
              meta_capi_enabled,
              meta_advanced_matching,
              meta_test_event_code,
              meta_debug_logging,
              CASE
                WHEN meta_capi_token IS NOT NULL THEN pgp_sym_decrypt(meta_capi_token, $1)
                ELSE NULL
              END AS capi_token
            FROM public.store_settings
            LIMIT 1
          `,
          [encryptionKey],
        );

        const settings = res.rows[0];
        if (
          !settings ||
          !settings.meta_capi_enabled ||
          !settings.capi_token ||
          !settings.meta_pixel_id
        ) {
          return { success: false, reason: "CAPI is not enabled" };
        }

        const pixelIds = sanitizePixelIds(settings.meta_pixel_id);
        const tokens = sanitizeCapiTokens(settings.capi_token);
        if (!pixelIds.length || !tokens.length) {
          return { success: false, reason: "CAPI credentials are not configured" };
        }

        const metaUserData: Record<string, string | string[]> = {};
        const requestIp = getRequestIP({ xForwardedFor: true });
        const userAgent = getRequestHeader("user-agent") || payload.userAgent?.slice(0, 512);
        if (requestIp) metaUserData.client_ip_address = requestIp;
        if (userAgent) metaUserData.client_user_agent = userAgent;

        if (/^fb\.\d+\.\d+\.[A-Za-z0-9._-]{1,200}$/.test(payload.fbp || "")) {
          metaUserData.fbp = payload.fbp as string;
        }
        if (/^fb\.\d+\.\d+\.[A-Za-z0-9._-]{1,200}$/.test(payload.fbc || "")) {
          metaUserData.fbc = payload.fbc as string;
        }

        if (settings.meta_advanced_matching && payload.userData) {
          const normalized = {
            em: normalizeEmailForHash(payload.userData.em),
            ph: normalizePhoneForHash(payload.userData.ph),
            fn: normalizeTextForHash(payload.userData.fn, 100),
            ln: normalizeTextForHash(payload.userData.ln, 100),
            ct: normalizeTextForHash(payload.userData.ct, 100),
            st: normalizeTextForHash(payload.userData.st, 100),
            country: normalizeTextForHash(payload.userData.country, 2),
            zp: normalizeTextForHash(payload.userData.zp, 20)?.replace(/\s/g, ""),
          };
          for (const [key, value] of Object.entries(normalized)) {
            const hashed = await hashNormalized(value);
            if (hashed) metaUserData[key] = [hashed];
          }
        }

        const eventPayload = {
          data: [
            {
              event_name: payload.eventName,
              event_time: Math.floor(Date.now() / 1000),
              action_source: "website",
              event_source_url: payload.eventSourceUrl,
              event_id: eventId,
              user_data: metaUserData,
              custom_data: sanitizeCustomData(payload.customData),
            },
          ],
          ...(settings.meta_test_event_code
            ? { test_event_code: String(settings.meta_test_event_code).slice(0, 128) }
            : {}),
        };

        await Promise.all(
          pixelIds.map(async (pixelId: string, idx: number) => {
            const token = tokens[idx] || tokens[0];
            const { response } = await sendMetaRequest(pixelId, token, eventPayload);

            if (settings.meta_debug_logging) {
              console.info("[CAPI] event result", {
                eventName: payload.eventName,
                eventId,
                pixelId,
                ok: response.ok,
                status: response.status,
              });
            }
          }),
        );

        return { success: true as const };
      } finally {
        client.release();
      }
    } catch (error) {
      logServerError("[CAPI] Failed to send event", error, {
        eventName: payload.eventName,
        eventId: payload.eventId,
      });
      return {
        success: false as const,
        error: safeClientError(error, "CAPI request failed."),
      };
    }
  });
