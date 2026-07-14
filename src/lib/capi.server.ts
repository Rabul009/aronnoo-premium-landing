import { createServerFn } from "@tanstack/react-start";
import { getErrorMessage } from "./utils";

// Connection string resolution moved inside handlers to support dynamic dotenv fallback

const SECRET_KEY = "meta_capi_secret_key_aronnoo_2026";
const TOKEN_MASK = "********";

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

export const saveMetaSettings = createServerFn({ method: "POST" })
  .validator(
    (d: {
      pixelEnabled: boolean;
      pixelId: string;
      capiEnabled: boolean;
      capiToken: string;
      testEventCode: string;
      advancedMatching: boolean;
      debugLogging: boolean;
    }) => d,
  )
  .handler(async ({ data: payload }): Promise<{ success: boolean }> => {
    let connectionString =
      process.env.DATABASE_URL ||
      process.env.DB_URL ||
      (process.env.VITE_SUPABASE_URL
        ? process.env.VITE_SUPABASE_URL.replace("https://", "postgres://postgres.").replace(
            ".supabase.co",
            ":6543/postgres",
          )
        : undefined);

    if (!connectionString) {
      try {
        const dotenv = await import("dotenv");
        dotenv.config();
        connectionString = process.env.DATABASE_URL || process.env.DB_URL;
      } catch (e) {
        // Ignored
      }
    }

    const pg = (await import("pg")).default;
    const { Client } = pg;
    const client = new Client({ connectionString });

    try {
      await client.connect();

      // Check if token needs updating (not masked).
      const isMasked = payload.capiToken === TOKEN_MASK || payload.capiToken === "";

      let tokenSql = "";
      const values: Array<string | boolean> = [
        payload.pixelEnabled,
        payload.pixelId,
        payload.capiEnabled,
        payload.testEventCode,
        payload.advancedMatching,
        payload.debugLogging,
      ];

      if (!isMasked && payload.capiToken) {
        tokenSql = `, meta_capi_token = pgp_sym_encrypt($7, '${SECRET_KEY}')`;
        values.push(payload.capiToken);
      } else if (payload.capiToken === "") {
        tokenSql = ", meta_capi_token = NULL";
      }

      const checkRes = await client.query("SELECT id FROM store_settings LIMIT 1");
      if (checkRes.rowCount === 0) {
        const insertSql = `
          INSERT INTO store_settings (
            meta_pixel_enabled,
            meta_pixel_id,
            meta_capi_enabled,
            meta_test_event_code,
            meta_advanced_matching,
            meta_debug_logging
            ${!isMasked && payload.capiToken ? ", meta_capi_token" : ""}
          ) VALUES ($1, $2, $3, $4, $5, $6 ${!isMasked && payload.capiToken ? `, pgp_sym_encrypt($7, '${SECRET_KEY}')` : ""})
        `;
        await client.query(insertSql, values);
      } else {
        const updateSql = `
          UPDATE store_settings SET
            meta_pixel_enabled = $1,
            meta_pixel_id = $2,
            meta_capi_enabled = $3,
            meta_test_event_code = $4,
            meta_advanced_matching = $5,
            meta_debug_logging = $6
            ${tokenSql}
        `;
        await client.query(updateSql, values);
      }

      return { success: true };
    } catch (err) {
      console.error("Failed to save Meta settings:", err);
      throw new Error(getErrorMessage(err, "Database error"));
    } finally {
      await client.end();
    }
  });

export const sendCapiEvent = createServerFn({ method: "POST" })
  .validator(
    (d: {
      eventName: string;
      eventId: string;
      eventSourceUrl: string;
      clientIp?: string;
      userAgent?: string;
      fbp?: string;
      fbc?: string;
      userData?: {
        em?: string;
        ph?: string;
        fn?: string;
        ln?: string;
        ct?: string;
        st?: string;
        country?: string;
        zp?: string;
      };
      customData?: CapiCustomData;
    }) => d,
  )
  .handler(async ({ data: payload }) => {
    let connectionString =
      process.env.DATABASE_URL ||
      process.env.DB_URL ||
      (process.env.VITE_SUPABASE_URL
        ? process.env.VITE_SUPABASE_URL.replace("https://", "postgres://postgres.").replace(
            ".supabase.co",
            ":6543/postgres",
          )
        : undefined);

    if (!connectionString) {
      try {
        const dotenv = await import("dotenv");
        dotenv.config();
        connectionString = process.env.DATABASE_URL || process.env.DB_URL;
      } catch (e) {
        // Ignored
      }
    }

    const pg = (await import("pg")).default;
    const crypto = (await import("crypto")).default;

    function hashData(value: string | undefined | null) {
      if (!value) return undefined;
      return crypto.createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
    }

    const { Client } = pg;
    const client = new Client({ connectionString });

    try {
      await client.connect();

      const res = await client.query(`
        SELECT
          meta_pixel_id,
          meta_capi_enabled,
          meta_advanced_matching,
          meta_test_event_code,
          meta_debug_logging,
          CASE
            WHEN meta_capi_token IS NOT NULL THEN encode(pgp_sym_decrypt(meta_capi_token, '${SECRET_KEY}'), 'escape')
            ELSE NULL
          END AS capi_token
        FROM store_settings
        LIMIT 1
      `);

      const settings = res.rows[0];

      if (
        !settings ||
        !settings.meta_capi_enabled ||
        !settings.capi_token ||
        !settings.meta_pixel_id
      ) {
        return { success: false, reason: "CAPI not enabled or missing credentials" };
      }

      const { eventName, eventId, eventSourceUrl, userData, customData } = payload;

      const metaUserData: Record<string, string | string[]> = {
        client_ip_address: payload.clientIp || "0.0.0.0",
        client_user_agent: payload.userAgent || "Unknown",
      };

      if (payload.fbp) metaUserData.fbp = payload.fbp;
      if (payload.fbc) metaUserData.fbc = payload.fbc;

      if (settings.meta_advanced_matching && userData) {
        if (userData.em) metaUserData.em = [hashData(userData.em) as string];
        if (userData.ph) metaUserData.ph = [hashData(userData.ph) as string];
        if (userData.fn) metaUserData.fn = [hashData(userData.fn) as string];
        if (userData.ln) metaUserData.ln = [hashData(userData.ln) as string];
        if (userData.ct) metaUserData.ct = [hashData(userData.ct) as string];
        if (userData.st) metaUserData.st = [hashData(userData.st) as string];
        if (userData.country) metaUserData.country = [hashData(userData.country) as string];
        if (userData.zp) metaUserData.zp = [hashData(userData.zp) as string];
      }

      const eventPayload = {
        data: [
          {
            event_name: eventName,
            event_time: Math.floor(Date.now() / 1000),
            action_source: "website",
            event_source_url: eventSourceUrl,
            event_id: eventId,
            user_data: metaUserData,
            custom_data: customData || {},
          },
        ],
        ...(settings.meta_test_event_code
          ? { test_event_code: settings.meta_test_event_code }
          : {}),
      };

      const pixelIds = settings.meta_pixel_id
        .split(",")
        .map((id: string) => id.trim())
        .filter(Boolean);
      const tokens = settings.capi_token
        .split(",")
        .map((t: string) => t.trim())
        .filter(Boolean);

      const fetchPromises = pixelIds.map((pixelId: string, idx: number) => {
        const token = tokens[idx] || tokens[0]; // fallback to first token if only one is provided
        const url = `https://graph.facebook.com/v20.0/${pixelId}/events?access_token=${token}`;

        return fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(eventPayload),
        }).then(async (response) => {
          const json = (await response.json()) as MetaApiResponse;
          if (settings.meta_debug_logging) {
            console.log(`[CAPI] ${eventName} (${eventId}) -> Pixel ${pixelId}:`, json);
          }
          if (!response.ok) {
            throw new Error(json.error?.message || `Unknown Meta API error for pixel ${pixelId}`);
          }
          return true;
        });
      });

      await Promise.all(fetchPromises);

      return { success: true as const };
    } catch (err) {
      console.error("[CAPI] Failed to send event:", err);
      return { success: false, error: getErrorMessage(err, "CAPI request failed") };
    } finally {
      await client.end();
    }
  });
