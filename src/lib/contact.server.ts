import { createServerFn } from "@tanstack/react-start";
import { getDatabaseUrl } from "./env.server";
import {
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  logServerError,
  safeClientError,
  validateBoundedString,
  validateEmail,
} from "./security.server";

type ContactMessageInput = {
  firstName: string;
  lastName: string;
  email: string;
  subject?: string;
  message: string;
  website?: string;
};

export const submitContactMessage = createServerFn({ method: "POST" })
  .validator((data: ContactMessageInput) => data)
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      await checkRateLimit(getRequestIdentity("contact-message"), 5, 15 * 60_000);

      // A filled honeypot is treated as accepted so automated senders get no useful signal.
      if (String(data.website || "").trim()) return { success: true as const };

      const firstName = validateBoundedString(data.firstName, "First name", 1, 100);
      const lastName = validateBoundedString(data.lastName, "Last name", 1, 100);
      const email = validateEmail(data.email);
      const subject = data.subject
        ? validateBoundedString(data.subject, "Subject", 1, 160)
        : "Website inquiry";
      const message = validateBoundedString(data.message, "Message", 10, 5000);

      const pg = (await import("pg")).default;
      const client = new pg.Client({ connectionString: await getDatabaseUrl() });
      await client.connect();
      try {
        await client.query(
          `INSERT INTO public.contact_messages
             (first_name, last_name, email, subject, message)
           VALUES ($1, $2, $3, $4, $5)`,
          [firstName, lastName, email, subject, message],
        );
      } finally {
        await client.end();
      }

      return { success: true as const };
    } catch (error) {
      logServerError("Contact message submission failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Your message could not be sent. Please try again."),
      };
    }
  });
