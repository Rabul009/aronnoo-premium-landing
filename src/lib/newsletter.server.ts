import { createServerFn } from "@tanstack/react-start";
import { getDatabaseUrl } from "./env.server";
import {
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  logServerError,
  publicError,
  safeClientError,
  validateEmail,
} from "./security.server";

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

async function withDatabase<T>(callback: (client: import("pg").Client) => Promise<T>) {
  const pg = (await import("pg")).default;
  const client = new pg.Client({ connectionString: await getDatabaseUrl() });
  await client.connect();
  try {
    return await callback(client);
  } finally {
    await client.end();
  }
}

function newsletterSecret() {
  const secret = String(process.env.NEWSLETTER_UNSUBSCRIBE_SECRET || "");
  if (secret.length < 32) throw new Error("Newsletter unsubscribe signing is not configured.");
  return secret;
}

async function expectedUnsubscribeSignature(email: string, expires: number) {
  const { createHmac } = await import("node:crypto");
  return createHmac("sha256", newsletterSecret())
    .update(`${email.toLowerCase()}\n${expires}`)
    .digest("hex");
}

export async function createNewsletterUnsubscribeSignature(email: string, expires: number) {
  return expectedUnsubscribeSignature(validateEmail(email), expires);
}

export const subscribeNewsletter = createServerFn({ method: "POST" })
  .validator((data: SubscribeNewsletterInput) => data)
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
  .validator((data: UnsubscribeNewsletterInput) => data)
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
