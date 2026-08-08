import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { databasePool } from "./database.server";
import {
  logServerError,
  parseServerInput,
  plainTextSchema,
  safeClientError,
  validateBoundedString,
  validateEmail,
} from "./validation.server";
import { assertTrustedRequestOrigin, checkRateLimit, getRequestIdentity } from "./security.server";

type ContactMessageInput = {
  firstName: string;
  lastName: string;
  email: string;
  subject?: string;
  message: string;
  website?: string;
};

const contactMessageSchema = z
  .object({
    firstName: plainTextSchema(1, 100),
    lastName: plainTextSchema(1, 100),
    email: z.string().max(254),
    subject: plainTextSchema(1, 160).optional(),
    message: plainTextSchema(10, 5_000),
    website: z.string().max(200).optional(),
  })
  .strict();

export const submitContactMessage = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(contactMessageSchema, data) as ContactMessageInput)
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

      await databasePool.query(
        `INSERT INTO public.contact_messages
           (first_name, last_name, email, subject, message)
         VALUES ($1, $2, $3, $4, $5)`,
        [firstName, lastName, email, subject, message],
      );

      return { success: true as const };
    } catch (error) {
      logServerError("Contact message submission failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Your message could not be sent. Please try again."),
      };
    }
  });
