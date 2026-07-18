import { createServerFn } from "@tanstack/react-start";
import {
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  validateEmail,
} from "./security.server";

type CustomerAuthAttempt = {
  action:
    "signin" | "signup" | "verify" | "resend-verification" | "request-reset" | "reset-password";
  email: string;
};

export const checkCustomerAuthRateLimit = createServerFn({ method: "POST" })
  .validator((data: CustomerAuthAttempt) => data)
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      const email = validateEmail(data.email);
      const sensitiveAction = ["signup", "resend-verification", "request-reset"].includes(
        data.action,
      );
      const perAccountLimit = sensitiveAction ? 5 : 10;
      const perIpLimit = sensitiveAction ? 20 : 50;

      await checkRateLimit(
        getRequestIdentity(`customer-${data.action}-attempt`),
        perIpLimit,
        15 * 60_000,
      );
      await checkRateLimit(
        `customer-${data.action}-attempt:account:${email}`,
        perAccountLimit,
        15 * 60_000,
      );

      return { success: true as const };
    } catch {
      return {
        success: false as const,
        error: "Too many attempts. Please wait and try again.",
      };
    }
  });
