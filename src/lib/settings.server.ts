import { createServerFn } from "@tanstack/react-start";
import { getDatabaseUrl } from "./env.server";
import {
  assertAdmin,
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  logServerError,
  publicError,
  safeClientError,
  validateBoundedString,
  validateEmail,
  validateUuid,
} from "./security.server";
import { sanitizeTrackingSnippet, trackingSnippetWasChanged } from "./trackingSanitizer";

type StoreSettingsUpdate = {
  id?: string;
  store_name?: string;
  contact_email?: string;
  contact_phone?: string;
  contact_address?: string;
  facebook_url?: string;
  instagram_url?: string;
  youtube_url?: string;
  currency?: string;
  maintenance_mode?: boolean;
  theme?: string;
  tracking_header_code?: string | null;
  tracking_footer_code?: string | null;
  tracking_body_code?: string | null;
  tracking_enabled?: boolean;
};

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
  meta_pixel_enabled: false,
  meta_pixel_id: "",
  meta_capi_enabled: false,
  meta_advanced_matching: true,
  tracking_enabled: false,
};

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

async function createPgClient() {
  const pg = (await import("pg")).default;
  const client = new pg.Client({ connectionString: await getDatabaseUrl() });
  await client.connect();
  return client;
}

export const getAdminStoreSettings = createServerFn({ method: "POST" })
  .validator((data: { authToken?: string }) => data)
  .handler(async ({ data }) => {
    let client: Awaited<ReturnType<typeof createPgClient>> | null = null;
    try {
      const admin = await assertAdmin(data.authToken);
      await checkRateLimit(getRequestIdentity("admin-settings-read", admin.token), 60, 60_000);
      client = await createPgClient();
      const { rows } = await client.query(`
        SELECT
          id, store_name, contact_email, contact_phone, contact_address,
          facebook_url, instagram_url, youtube_url, currency, maintenance_mode, theme,
          meta_pixel_enabled, meta_pixel_id, meta_capi_enabled, meta_test_event_code,
          meta_advanced_matching, meta_debug_logging, tracking_header_code,
          tracking_footer_code, tracking_body_code, tracking_enabled,
          (meta_capi_token IS NOT NULL) AS has_meta_capi_token
        FROM public.store_settings
        LIMIT 1
      `);
      if (!rows[0]) return { success: true as const, settings: null };
      return {
        success: true as const,
        settings: {
          ...rows[0],
          meta_capi_token: rows[0].has_meta_capi_token ? "********" : "",
          has_meta_capi_token: undefined,
        },
      };
    } catch (error) {
      logServerError("Failed to load admin store settings", error);
      return { success: false as const, error: "Settings could not be loaded." };
    } finally {
      if (client) await client.end();
    }
  });

export const getPublicStoreSettings = createServerFn({ method: "GET" }).handler(async () => {
  let client: Awaited<ReturnType<typeof createPgClient>> | null = null;
  try {
    client = await createPgClient();
    const { rows } = await client.query(`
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
        meta_pixel_enabled,
        meta_pixel_id,
        meta_capi_enabled,
        meta_advanced_matching,
        tracking_enabled
      FROM public.public_store_settings
      LIMIT 1
    `);

    const settings = rows[0];
    if (!settings) return emptyPublicSettings;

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
      meta_pixel_enabled: Boolean(settings.meta_pixel_enabled),
      meta_pixel_id: settings.meta_pixel_id || "",
      meta_capi_enabled: Boolean(settings.meta_capi_enabled),
      meta_advanced_matching: Boolean(settings.meta_advanced_matching),
      tracking_enabled: Boolean(settings.tracking_enabled),
    };
  } catch (error) {
    logServerError("Failed to load public store settings", error);
    return emptyPublicSettings;
  } finally {
    if (client) await client.end();
  }
});

export const saveStoreSettings = createServerFn({ method: "POST" })
  .validator((d: { authToken?: string; settings: StoreSettingsUpdate }) => d)
  .handler(async ({ data }) => {
    let client: Awaited<ReturnType<typeof createPgClient>> | null = null;
    try {
      await assertTrustedRequestOrigin();
      const admin = await assertAdmin(data.authToken);
      await checkRateLimit(getRequestIdentity("admin-settings-save", admin.token), 20, 60_000);

      const settings = data.settings;
      for (const snippet of [
        settings.tracking_header_code,
        settings.tracking_body_code,
        settings.tracking_footer_code,
      ]) {
        if (trackingSnippetWasChanged(snippet)) {
          throw publicError(
            "Tracking code may only contain approved external script, image, or iframe URLs.",
          );
        }
      }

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
      const currency = String(settings.currency || "BDT").toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw publicError("Currency is invalid.");
      const theme = String(settings.theme || "light");
      if (!new Set(["light", "dark"]).has(theme)) throw publicError("Theme is invalid.");

      const trackingHeader = sanitizeTrackingSnippet(settings.tracking_header_code);
      const trackingBody = sanitizeTrackingSnippet(settings.tracking_body_code);
      const trackingFooter = sanitizeTrackingSnippet(settings.tracking_footer_code);
      client = await createPgClient();

      if (settings.id) {
        validateUuid(settings.id, "Settings record");
        const { rows } = await client.query(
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
              tracking_header_code = $11,
              tracking_footer_code = $12,
              tracking_body_code = $13,
              tracking_enabled = $14,
              updated_at = CURRENT_TIMESTAMP
            WHERE id = $15
            RETURNING id, tracking_header_code, tracking_footer_code, tracking_body_code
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
            trackingHeader || null,
            trackingFooter || null,
            trackingBody || null,
            Boolean(settings.tracking_enabled),
            settings.id,
          ],
        );
        return { success: true as const, settings: rows[0] };
      }

      const { rows } = await client.query(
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
            tracking_header_code,
            tracking_footer_code,
            tracking_body_code,
            tracking_enabled
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          RETURNING id, tracking_header_code, tracking_footer_code, tracking_body_code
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
          trackingHeader || null,
          trackingFooter || null,
          trackingBody || null,
          Boolean(settings.tracking_enabled),
        ],
      );

      return { success: true as const, settings: rows[0] };
    } catch (error) {
      logServerError("Failed to save store settings", error);
      return {
        success: false as const,
        error: safeClientError(error, "Settings could not be saved."),
      };
    } finally {
      if (client) await client.end();
    }
  });
