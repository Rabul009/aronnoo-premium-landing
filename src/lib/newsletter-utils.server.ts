import { withDatabaseClient } from "./database.server";
import { validateEmail } from "./validation.server";

export async function withDatabase<T>(callback: (client: import("pg").PoolClient) => Promise<T>) {
  return withDatabaseClient(callback);
}

export function newsletterSecret() {
  const secret = String(process.env.NEWSLETTER_UNSUBSCRIBE_SECRET || "");
  if (secret.length < 32) throw new Error("Newsletter unsubscribe signing is not configured.");
  return secret;
}

export async function expectedUnsubscribeSignature(email: string, expires: number) {
  const { createHmac } = await import("node:crypto");
  return createHmac("sha256", newsletterSecret())
    .update(`${email.toLowerCase()}\n${expires}`)
    .digest("hex");
}

export async function createNewsletterUnsubscribeSignature(email: string, expires: number) {
  return expectedUnsubscribeSignature(validateEmail(email), expires);
}
