import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { BoundedTtlCache, PUBLIC_CACHE_TTL_MS } from "./cache.server";
import { databasePool } from "./database.server";
import { getOptionalServerEnv } from "./env.server";
import {
  logServerError,
  optionalAuthTokenSchema,
  parseServerInput,
  publicError,
  safeClientError,
  validateBoundedString,
  validateEmail,
  validateUuid,
} from "./validation.server";
import { authorizeAdminRequest } from "./security.server";
import { normalizeTrackingResources } from "./trackingSanitizer";

type StoreSettingsUpdate = {
  id?: string;
  store_name?: string;
  contact_email?: string;
  contact_phone?: string;
  contact_address?: string;
  facebook_url?: string;
  instagram_url?: string;
  youtube_url?: string;
  return_policy_enabled?: boolean;
  return_window_days?: number | null;
  privacy_policy_url?: string;
  terms_url?: string;
  shipping_info_url?: string;
  currency?: string;
  maintenance_mode?: boolean;
  theme?: string;
  tracking_header_code?: string | null;
  tracking_footer_code?: string | null;
  tracking_body_code?: string | null;
  tracking_enabled?: boolean;
};

const adminSettingsReadSchema = z.object({ authToken: optionalAuthTokenSchema }).strict();
const storeSettingsUpdateSchema = z
  .object({
    id: z
      .string()
      .uuid()
      .or(z.literal(""))
      .optional()
      .nullable()
      .transform((v) => (v ? v : undefined)),
    store_name: z.string().max(120).optional(),
    contact_email: z.string().max(254).optional(),
    contact_phone: z.string().max(40).optional(),
    contact_address: z.string().max(500).optional(),
    facebook_url: z.string().max(500).optional(),
    instagram_url: z.string().max(500).optional(),
    youtube_url: z.string().max(500).optional(),
    return_policy_enabled: z.boolean().optional(),
    return_window_days: z.union([z.coerce.number().int().min(1).max(365), z.null()]).optional(),
    privacy_policy_url: z.string().max(500).optional(),
    terms_url: z.string().max(500).optional(),
    shipping_info_url: z.string().max(500).optional(),
    currency: z.string().max(3).optional(),
    maintenance_mode: z.boolean().optional(),
    theme: z.enum(["light", "dark"]).optional(),
    tracking_header_code: z.string().max(20_000).nullable().optional(),
    tracking_footer_code: z.string().max(20_000).nullable().optional(),
    tracking_body_code: z.string().max(20_000).nullable().optional(),
    tracking_enabled: z.boolean().optional(),
  })
  .strict();
const saveStoreSettingsSchema = z
  .object({ authToken: optionalAuthTokenSchema, settings: storeSettingsUpdateSchema })
  .strict();

const emptyPublicSettings = {
  store_name: "",
  contact_email: "",
  contact_phone: "",
  contact_address: "",
  currency: "BDT",
  maintenance_mode: false,
  facebook_url: "",
  instagram_url: "",
  youtube_url: "",
  return_policy_enabled: false,
  return_window_days: null as number | null,
  privacy_policy_url: "",
  terms_url: "",
  shipping_info_url: "",
  meta_pixel_enabled: false,
  meta_pixel_id: "",
  meta_pixel_custom_code: "",
  meta_capi_enabled: false,
  meta_advanced_matching: true,
  tracking_enabled: false,
  tracking_resources: [] as Array<{
    tag: "script" | "iframe" | "img";
    src: string;
    placement: "head" | "body-start" | "body-end";
  }>,
  tracking_header_code: null as string | null,
  tracking_body_code: null as string | null,
  tracking_footer_code: null as string | null,
  site_origin: "",
};

export type PublicStoreSettings = typeof emptyPublicSettings;
const publicSettingsCache = new BoundedTtlCache<"public-settings", PublicStoreSettings>(
  PUBLIC_CACHE_TTL_MS,
  1,
);
const adminSettingsCache = new BoundedTtlCache<"admin-settings", AdminStoreSettingsRow | null>(
  15_000,
  1,
);

export function invalidatePublicSettingsCache(): void {
  publicSettingsCache.invalidateTag("settings");
  adminSettingsCache.invalidateTag("settings");
}

async function getPublicSiteOrigin() {
  const configured = (await getOptionalServerEnv("APP_ORIGIN"))?.trim();
  if (!configured) return "";
  try {
    const url = new URL(configured);
    const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || (isLocal && url.protocol === "http:") ? url.origin : "";
  } catch {
    return "";
  }
}

function validateOptionalHttpsUrl(value: unknown, field: string) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.length > 500) throw publicError(`${field} is too long.`);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw publicError(`${field} must be a valid URL.`);
  }
  if (url.protocol !== "https:") throw publicError(`${field} must use HTTPS.`);
  url.username = "";
  url.password = "";
  return url.toString();
}

type AdminStoreSettingsRow = {
  id: string;
  store_name: string;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
  facebook_url: string;
  instagram_url: string;
  youtube_url: string;
  currency: string;
  maintenance_mode: boolean;
  theme: string;
  return_policy_enabled: boolean;
  return_window_days: number | null;
  privacy_policy_url: string;
  terms_url: string;
  shipping_info_url: string;
  meta_pixel_enabled: boolean;
  meta_pixel_id: string | null;
  meta_pixel_custom_code: string | null;
  meta_capi_enabled: boolean;
  meta_test_event_code: string | null;
  meta_advanced_matching: boolean;
  meta_debug_logging: boolean;
  tracking_header_code: string | null;
  tracking_footer_code: string | null;
  tracking_body_code: string | null;
  tracking_enabled: boolean;
  tracking_resources: Array<{
    tag: "script" | "iframe" | "img";
    src: string;
    placement: "head" | "body-start" | "body-end";
  }> | null;
  has_meta_capi_token: boolean;
};

export const getAdminStoreSettings = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminSettingsReadSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdminRequest("admin-settings-read", data.authToken, 60, 60_000);
      const row = await adminSettingsCache.getOrLoad(
        "admin-settings",
        async () => {
          const { rows } = await databasePool.query<AdminStoreSettingsRow>(`
            SELECT
              id, store_name, contact_email, contact_phone, contact_address,
              facebook_url, instagram_url, youtube_url, currency, maintenance_mode, theme,
              return_policy_enabled, return_window_days, privacy_policy_url, terms_url,
              shipping_info_url,
              meta_pixel_enabled, meta_pixel_id, meta_pixel_custom_code, meta_capi_enabled, meta_test_event_code,
              meta_advanced_matching, meta_debug_logging, tracking_header_code,
              tracking_footer_code, tracking_body_code, tracking_enabled, tracking_resources,
              (meta_capi_token IS NOT NULL) AS has_meta_capi_token
            FROM public.store_settings
            LIMIT 1
          `);
          return rows[0] || null;
        },
        ["settings"],
      );
      if (!row) return { success: true as const, settings: null };
      const { has_meta_capi_token: hasCapiToken, ...settings } = row;
      return {
        success: true as const,
        settings: {
          ...settings,
          meta_capi_token: hasCapiToken ? "********" : "",
        },
      };
    } catch (error) {
      logServerError("Failed to load admin store settings", error);
      return { success: false as const, error: "Settings could not be loaded." };
    }
  });

export async function readPublicStoreSettings(): Promise<PublicStoreSettings> {
  return publicSettingsCache.getOrLoad(
    "public-settings",
    async () => {
      const siteOrigin = await getPublicSiteOrigin();
      const { rows } = await databasePool.query(`
      SELECT
        store_name,
        contact_email,
        contact_phone,
        contact_address,
        currency,
        maintenance_mode,
        facebook_url,
        instagram_url,
        youtube_url,
        return_policy_enabled,
        return_window_days,
        privacy_policy_url,
        terms_url,
        shipping_info_url,
        meta_pixel_enabled,
        meta_pixel_id,
        meta_pixel_custom_code,
        meta_capi_enabled,
        meta_advanced_matching,
        tracking_enabled,
        tracking_resources,
        tracking_header_code,
        tracking_body_code,
        tracking_footer_code
      FROM public.public_store_settings
      LIMIT 1
    `);

      const settings = rows[0];
      if (!settings) return { ...emptyPublicSettings, site_origin: siteOrigin };

      return {
        store_name: settings.store_name || "",
        contact_email: settings.contact_email || "",
        contact_phone: settings.contact_phone || "",
        contact_address: settings.contact_address || "",
        currency: settings.currency || "BDT",
        maintenance_mode: Boolean(settings.maintenance_mode),
        facebook_url: settings.facebook_url || "",
        instagram_url: settings.instagram_url || "",
        youtube_url: settings.youtube_url || "",
        return_policy_enabled: Boolean(settings.return_policy_enabled),
        return_window_days: settings.return_window_days
          ? Number(settings.return_window_days)
          : null,
        privacy_policy_url: settings.privacy_policy_url || "",
        terms_url: settings.terms_url || "",
        shipping_info_url: settings.shipping_info_url || "",
        meta_pixel_enabled: Boolean(settings.meta_pixel_enabled),
        meta_pixel_id: settings.meta_pixel_id || "",
        meta_pixel_custom_code: settings.meta_pixel_custom_code || "",
        meta_capi_enabled: Boolean(settings.meta_capi_enabled),
        meta_advanced_matching: Boolean(settings.meta_advanced_matching),
        tracking_enabled: Boolean(settings.tracking_enabled),
        tracking_resources: Array.isArray(settings.tracking_resources)
          ? settings.tracking_resources
          : [],
        tracking_header_code: settings.tracking_header_code || null,
        tracking_body_code: settings.tracking_body_code || null,
        tracking_footer_code: settings.tracking_footer_code || null,
        site_origin: siteOrigin,
      };
    },
    ["settings"],
  );
}

export const getPublicStoreSettings = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await readPublicStoreSettings();
  } catch (error) {
    logServerError("Failed to load public store settings", error);
    return emptyPublicSettings;
  }
});

export const saveStoreSettings = createServerFn({ method: "POST" })
  .validator(
    (data: unknown) =>
      parseServerInput(saveStoreSettingsSchema, data) as {
        authToken?: string;
        settings: StoreSettingsUpdate;
      },
  )
  .handler(async ({ data }) => {
    try {
      await authorizeAdminRequest("admin-settings-save", data.authToken, 20, 60_000);

      const settings = data.settings;
      const trackingHeaderCode = settings.tracking_header_code ? String(settings.tracking_header_code).trim().slice(0, 20000) : null;
      const trackingBodyCode = settings.tracking_body_code ? String(settings.tracking_body_code).trim().slice(0, 20000) : null;
      const trackingFooterCode = settings.tracking_footer_code ? String(settings.tracking_footer_code).trim().slice(0, 20000) : null;

      const storeName = validateBoundedString(settings.store_name, "Store name", 1, 120);
      const contactEmail = settings.contact_email ? validateEmail(settings.contact_email) : "";
      const contactPhone = settings.contact_phone
        ? validateBoundedString(settings.contact_phone, "Contact phone", 3, 40)
        : "";
      const contactAddress = settings.contact_address
        ? validateBoundedString(settings.contact_address, "Contact address", 1, 500)
        : "";
      const facebookUrl = validateOptionalHttpsUrl(settings.facebook_url, "Facebook URL");
      const instagramUrl = validateOptionalHttpsUrl(settings.instagram_url, "Instagram URL");
      const youtubeUrl = validateOptionalHttpsUrl(settings.youtube_url, "YouTube URL");
      const privacyPolicyUrl = validateOptionalHttpsUrl(
        settings.privacy_policy_url,
        "Privacy policy URL",
      );
      const termsUrl = validateOptionalHttpsUrl(settings.terms_url, "Terms URL");
      const shippingInfoUrl = validateOptionalHttpsUrl(
        settings.shipping_info_url,
        "Shipping information URL",
      );
      const returnPolicyEnabled = Boolean(settings.return_policy_enabled);
      const returnWindowDays = returnPolicyEnabled ? Number(settings.return_window_days) : null;
      if (
        returnPolicyEnabled &&
        (returnWindowDays === null ||
          !Number.isInteger(returnWindowDays) ||
          returnWindowDays < 1 ||
          returnWindowDays > 365)
      ) {
        throw publicError("Return window must be between 1 and 365 days.");
      }
      const currency = String(settings.currency || "BDT").toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw publicError("Currency is invalid.");
      const theme = String(settings.theme || "light");
      if (!new Set(["light", "dark"]).has(theme)) throw publicError("Theme is invalid.");

      if (settings.id) {
        validateUuid(settings.id, "Settings record");
        const { rows } = await databasePool.query(
          `
            UPDATE public.store_settings
            SET
              store_name = $1,
              contact_email = $2,
              contact_phone = $3,
              contact_address = $4,
              facebook_url = $5,
              instagram_url = $6,
              youtube_url = $7,
              currency = $8,
              maintenance_mode = $9,
              theme = $10,
              return_policy_enabled = $11,
              return_window_days = $12,
              privacy_policy_url = $13,
              terms_url = $14,
              shipping_info_url = $15,
              tracking_header_code = $16,
              tracking_footer_code = $17,
              tracking_body_code = $18,
              tracking_enabled = $19,
              updated_at = CURRENT_TIMESTAMP
            WHERE id = $20
            RETURNING id, tracking_header_code, tracking_footer_code
          `,
          [
            storeName,
            contactEmail,
            contactPhone,
            contactAddress || null,
            facebookUrl || null,
            instagramUrl || null,
            youtubeUrl || null,
            currency,
            Boolean(settings.maintenance_mode),
            theme,
            returnPolicyEnabled,
            returnWindowDays,
            privacyPolicyUrl || null,
            termsUrl || null,
            shippingInfoUrl || null,
            trackingHeaderCode,
            trackingFooterCode,
            trackingBodyCode,
            Boolean(settings.tracking_enabled),
            settings.id,
          ],
        );
        invalidatePublicSettingsCache();
        return { success: true as const, settings: rows[0] };
      }

      const { rows } = await databasePool.query(
        `
          INSERT INTO public.store_settings (
            store_name,
            contact_email,
            contact_phone,
            contact_address,
            facebook_url,
            instagram_url,
            youtube_url,
            currency,
            maintenance_mode,
            theme,
            return_policy_enabled,
            return_window_days,
            privacy_policy_url,
            terms_url,
            shipping_info_url,
            tracking_header_code,
            tracking_footer_code,
            tracking_body_code,
            tracking_enabled
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
          RETURNING id, tracking_header_code, tracking_footer_code
        `,
        [
          storeName,
          contactEmail,
          contactPhone,
          contactAddress || null,
          facebookUrl || null,
          instagramUrl || null,
          youtubeUrl || null,
          currency,
          Boolean(settings.maintenance_mode),
          theme,
          returnPolicyEnabled,
          returnWindowDays,
          privacyPolicyUrl || null,
          termsUrl || null,
          shippingInfoUrl || null,
          trackingHeaderCode,
          trackingFooterCode,
          trackingBodyCode,
          Boolean(settings.tracking_enabled),
        ],
      );

      invalidatePublicSettingsCache();
      return { success: true as const, settings: rows[0] };
    } catch (error) {
      logServerError("Failed to save store settings", error);
      return {
        success: false as const,
        error: safeClientError(error, "Settings could not be saved."),
      };
    }
  });
