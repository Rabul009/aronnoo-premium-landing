import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { getServerAuthActions } from "./admin-auth.server";
import { issueSignedAdminSession } from "./admin-session.server";
import { databasePool } from "./database.server";
import { assertTrustedRequestOrigin, checkRateLimit, getRequestIdentity } from "./security.server";
import {
  logServerError,
  parseServerInput,
  plainTextSchema,
  validateEmail,
} from "./validation.server";

const passwordSchema = z.string().min(1).max(128);
const customerSignUpSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: passwordSchema,
    name: plainTextSchema(2, 100),
  })
  .strict();
const customerSignInSchema = z
  .object({ email: z.string().trim().email().max(254), password: passwordSchema })
  .strict();
const verifyCustomerSchema = z
  .object({
    email: z.string().trim().email().max(254),
    otp: z.string().regex(/^\d{6}$/),
  })
  .strict();

async function upsertCustomerProfile(
  user: {
    id: string;
    email?: string | null;
    profile?: { name?: string } | null;
  },
  preferredName = "",
) {
  const name = preferredName.trim() || user.profile?.name?.trim() || "";
  await databasePool.query(
    `
      INSERT INTO public.users (id, email, name, role)
      VALUES ($1, $2, $3, 'customer')
      ON CONFLICT (id) DO UPDATE
      SET email = EXCLUDED.email,
          name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE public.users.name END
    `,
    [user.id, user.email || "", name],
  );
}

export const signUpCustomer = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(customerSignUpSchema, data))
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      const email = validateEmail(data.email);
      await checkRateLimit(getRequestIdentity("customer-signup"), 20, 15 * 60_000);
      await checkRateLimit(`customer-signup:account:${email}`, 8, 15 * 60_000);
      const auth = await getServerAuthActions();
      const { data: result, error } = await auth.signUp({
        email,
        password: data.password,
        name: data.name,
        redirectTo: new URL("/auth", getRequestUrl()).toString(),
      });
      if (error || !result) {
        return { success: false as const, error: "Account creation could not be completed." };
      }
      if (result.user?.id) await upsertCustomerProfile(result.user, data.name);
      return {
        success: true as const,
        requireEmailVerification: Boolean(result.requireEmailVerification),
      };
    } catch (error) {
      logServerError("Customer sign-up failed", error);
      return { success: false as const, error: "Account creation could not be completed." };
    }
  });

export const signInCustomer = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(customerSignInSchema, data))
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      const email = validateEmail(data.email);
      await checkRateLimit(getRequestIdentity("customer-signin"), 50, 15 * 60_000);
      await checkRateLimit(`customer-signin:account:${email}`, 10, 15 * 60_000);
      const auth = await getServerAuthActions();
      const { data: result, error } = await auth.signInWithPassword({
        email,
        password: data.password,
      });
      if (error || !result?.user) {
        return {
          success: false as const,
          requiresVerification: error?.statusCode === 403 && /verif/i.test(error.message || ""),
          error: "Unable to sign in with those credentials.",
        };
      }
      await upsertCustomerProfile(result.user);

      // If the user is a registered admin, issue the signed admin session
      // cookie so that the /admin route's beforeLoad check will pass.
      try {
        const { rows } = await databasePool.query<{ is_admin: boolean }>(
          "SELECT public.check_is_admin_by_id($1::uuid) AS is_admin",
          [result.user.id],
        );
        if (rows[0]?.is_admin) {
          const accessToken = getCookie("insforge_access_token")
            ?.replace(/^Bearer\s+/i, "")
            .trim();
          if (accessToken) {
            await issueSignedAdminSession(result.user.id, accessToken);
          }
        }
      } catch {
        // Non-fatal: admin session issuance failure should not block sign-in.
      }

      return { success: true as const };
    } catch (error) {
      logServerError("Customer sign-in failed", error);
      return { success: false as const, error: "Unable to sign in with those credentials." };
    }
  });

export const verifyCustomerEmail = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(verifyCustomerSchema, data))
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      const email = validateEmail(data.email);
      await checkRateLimit(getRequestIdentity("customer-verify"), 30, 15 * 60_000);
      await checkRateLimit(`customer-verify:account:${email}`, 10, 15 * 60_000);
      const auth = await getServerAuthActions();
      const { data: result, error } = await auth.verifyEmail({ email, otp: data.otp });
      if (error || !result?.user) {
        return { success: false as const, error: "The verification code is invalid or expired." };
      }
      await upsertCustomerProfile(result.user);
      return { success: true as const };
    } catch (error) {
      logServerError("Customer verification failed", error);
      return { success: false as const, error: "The verification code is invalid or expired." };
    }
  });
