import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  logServerError,
  parseServerInput,
  publicError,
  safeClientError,
  validateEmail,
} from "./validation.server";
import {
  assertTrustedRequestOrigin,
  authorizeAdminRequest,
  checkRateLimit,
  getRequestIdentity,
} from "./security.server";
import { optionalAuthTokenSchema } from "./validation.server";

type SubscribeNewsletterInput = {
  email: string;
  consent: boolean;
  website?: string;
};

type UnsubscribeNewsletterInput = {
  email: string;
  expires: number;
  signature: string;
};

const subscribeNewsletterSchema = z
  .object({
    email: z.string().max(254),
    consent: z.literal(true),
    website: z.string().max(200).optional(),
  })
  .strict();
const unsubscribeNewsletterSchema = z
  .object({
    email: z.string().max(254),
    expires: z.coerce.number().int().safe(),
    signature: z.string().regex(/^[a-f0-9]{64}$/i),
  })
  .strict();
const exportNewsletterSchema = z.object({ authToken: optionalAuthTokenSchema }).strict();

import { withDatabase, expectedUnsubscribeSignature } from "./newsletter-utils.server";

export const subscribeNewsletter = createServerFn({ method: "POST" })
  .validator(
    (data: unknown) =>
      parseServerInput(subscribeNewsletterSchema, data) as SubscribeNewsletterInput,
  )
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      await checkRateLimit(getRequestIdentity("newsletter-subscribe"), 5, 15 * 60_000);

      // Do not reveal honeypot detection to automated submitters.
      if (String(data.website || "").trim()) return { success: true as const };
      if (data.consent !== true) throw publicError("Email updates require your consent.");

      const email = validateEmail(data.email);
      await withDatabase(async (client) => {
        await client.query(
          `INSERT INTO public.newsletter_subscriptions
             (email, status, consented_at, unsubscribed_at, source, updated_at)
           VALUES ($1, 'active', CURRENT_TIMESTAMP, NULL, 'footer', CURRENT_TIMESTAMP)
           ON CONFLICT (normalized_email) DO UPDATE
           SET email = EXCLUDED.email,
               status = 'active',
               consented_at = CURRENT_TIMESTAMP,
               unsubscribed_at = NULL,
               source = 'footer',
               updated_at = CURRENT_TIMESTAMP`,
          [email],
        );
      });

      return { success: true as const };
    } catch (error) {
      logServerError("Newsletter subscription failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Subscription could not be saved. Please try again."),
      };
    }
  });

export const unsubscribeNewsletter = createServerFn({ method: "POST" })
  .validator(
    (data: unknown) =>
      parseServerInput(unsubscribeNewsletterSchema, data) as UnsubscribeNewsletterInput,
  )
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      await checkRateLimit(getRequestIdentity("newsletter-unsubscribe"), 10, 15 * 60_000);

      const email = validateEmail(data.email);
      const expires = Number(data.expires);
      if (!Number.isSafeInteger(expires) || expires < Math.floor(Date.now() / 1000)) {
        throw publicError("This unsubscribe link has expired.");
      }

      const expected = await expectedUnsubscribeSignature(email, expires);
      const supplied = String(data.signature || "").toLowerCase();
      const { timingSafeEqual } = await import("node:crypto");
      const expectedBuffer = Buffer.from(expected, "hex");
      const suppliedBuffer = /^[a-f0-9]{64}$/.test(supplied)
        ? Buffer.from(supplied, "hex")
        : Buffer.alloc(0);
      if (
        suppliedBuffer.length !== expectedBuffer.length ||
        !timingSafeEqual(expectedBuffer, suppliedBuffer)
      ) {
        throw publicError("This unsubscribe link is invalid.");
      }

      await withDatabase(async (client) => {
        await client.query(
          `UPDATE public.newsletter_subscriptions
           SET status = 'unsubscribed',
               unsubscribed_at = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP
           WHERE normalized_email = lower(btrim($1))`,
          [email],
        );
      });
      return { success: true as const };
    } catch (error) {
      logServerError("Newsletter unsubscribe failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Unsubscribe request could not be completed."),
      };
    }
  });

function csvCell(value: unknown) {
  const normalized = String(value ?? "").replace(/[\r\n]+/g, " ");
  const formulaSafe = /^[=+\-@]/.test(normalized) ? `'${normalized}` : normalized;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export const exportNewsletterSubscriptions = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(exportNewsletterSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdminRequest("newsletter-export", data.authToken, 5, 60_000);
      const rows = await withDatabase(async (client) => {
        const result = await client.query(
          `SELECT email, status, consented_at, unsubscribed_at, source, created_at
           FROM public.newsletter_subscriptions
           ORDER BY created_at DESC
           LIMIT 10000`,
        );
        return result.rows;
      });
      const header = ["email", "status", "consented_at", "unsubscribed_at", "source", "created_at"];
      const csv = [
        header.join(","),
        ...rows.map((row) => header.map((column) => csvCell(row[column])).join(",")),
      ].join("\r\n");
      return { success: true as const, csv, count: rows.length };
    } catch (error) {
      logServerError("Newsletter export failed", error);
      return { success: false as const, error: "Newsletter data could not be exported." };
    }
  });
