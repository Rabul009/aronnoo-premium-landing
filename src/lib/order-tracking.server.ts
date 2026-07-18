import { createServerFn } from "@tanstack/react-start";
import crypto from "node:crypto";
import type { Client } from "pg";
import { getDatabaseUrl } from "./env.server";
import {
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  getRequestUser,
  logServerError,
  publicError,
  safeClientError,
  validateBoundedString,
  validateUuid,
} from "./security.server";

type TrackOrderInput = {
  authToken?: string;
  orderReference: string;
  guestToken?: string;
};

function hashGuestToken(token: string) {
  const normalized = validateBoundedString(token, "Tracking token", 64, 64);
  if (!/^[a-f0-9]{64}$/i.test(normalized)) throw publicError("Tracking token is invalid.");
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export const trackOrder = createServerFn({ method: "POST" })
  .validator((data: TrackOrderInput) => data)
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await getRequestUser(data.authToken);
      await checkRateLimit(getRequestIdentity("order-track", data.authToken), 30, 60_000);
      const orderId = validateUuid(data.orderReference, "Order reference");
      const guestTokenHash = data.guestToken ? hashGuestToken(data.guestToken) : null;
      if (!user && !guestTokenHash) throw publicError("A tracking token is required.");

      const pg = (await import("pg")).default;
      client = new pg.Client({ connectionString: await getDatabaseUrl() });
      await client.connect();
      const { rows } = await client.query(
        `SELECT id, status, tracking_id, courier_status, updated_at
         FROM public.orders
         WHERE id = $1
           AND (($2::uuid IS NOT NULL AND user_id = $2)
             OR ($3::text IS NOT NULL AND guest_tracking_token_hash = $3))
         LIMIT 1`,
        [orderId, user?.id || null, guestTokenHash],
      );
      if (!rows[0]) throw publicError("Order could not be found with those tracking details.");
      return {
        success: true as const,
        order: {
          reference: String(rows[0].id),
          status: String(rows[0].status),
          trackingId: rows[0].tracking_id ? String(rows[0].tracking_id) : null,
          courierStatus: String(rows[0].courier_status || "not_requested"),
          updatedAt: String(rows[0].updated_at),
        },
      };
    } catch (error) {
      logServerError("Order tracking failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Order tracking is unavailable. Please try again."),
      };
    } finally {
      if (client) await client.end();
    }
  });
