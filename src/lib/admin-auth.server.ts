import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, setCookie } from "@tanstack/react-start/server";
import { isProductionRuntime } from "./env.server";
import {
  assertAdmin,
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  logServerError,
  validateEmail,
} from "./security.server";

const ADMIN_COOKIE = "aronnoo_admin_session";
const ADMIN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: isProductionRuntime(),
  path: "/",
  maxAge: 60 * 60,
};

export const checkAdminLoginRateLimit = createServerFn({ method: "POST" })
  .validator((data: { email: string }) => data)
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      const email = validateEmail(data.email);
      await checkRateLimit(getRequestIdentity("admin-login-attempt"), 50, 15 * 60_000);
      await checkRateLimit(`admin-login-attempt:account:${email}`, 10, 15 * 60_000);
      return { success: true as const };
    } catch {
      return {
        success: false as const,
        error: "Too many sign-in attempts. Please wait and try again.",
      };
    }
  });

export const establishAdminSession = createServerFn({ method: "POST" })
  .validator((data: { authToken?: string }) => data)
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      const admin = await assertAdmin(data.authToken);
      await checkRateLimit(getRequestIdentity("admin-session-create", admin.token), 10, 60_000);
      setCookie(ADMIN_COOKIE, admin.token, ADMIN_COOKIE_OPTIONS);
      return { success: true as const };
    } catch (error) {
      logServerError("Admin session establishment failed", error);
      deleteCookie(ADMIN_COOKIE, { path: "/" });
      return { success: false as const, error: "Admin access required." };
    }
  });

export const verifyAdminSession = createServerFn({ method: "GET" }).handler(async () => {
  try {
    await assertAdmin();
    return { authorized: true as const };
  } catch {
    return { authorized: false as const };
  }
});

export const clearAdminSession = createServerFn({ method: "POST" }).handler(async () => {
  deleteCookie(ADMIN_COOKIE, { path: "/" });
  return { success: true as const };
});
