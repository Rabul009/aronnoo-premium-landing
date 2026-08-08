import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import {
  createAuthActions,
  updateSession,
  type CookieOptions,
  type CookieStore,
} from "@insforge/sdk/ssr";
import { z } from "zod";
import { logServerError, parseServerInput, validateEmail } from "./validation.server";
import {
  assertAdmin,
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
} from "./security.server";
import { databasePool } from "./database.server";
import { getPublicInsforgeConfig, isProductionRuntime } from "./env.server";
import { clearSignedAdminSession, issueSignedAdminSession } from "./admin-session.server";

const adminLoginAttemptSchema = z.object({ email: z.string().max(254) }).strict();
const adminLoginSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(128),
  })
  .strict();

function getAuthCookieStore(): CookieStore {
  return {
    get: (name) => getCookie(name),
    set: (
      nameOrOptions: string | ({ name: string; value: string } & CookieOptions),
      value?: string,
      options?: CookieOptions,
    ) => {
      if (typeof nameOrOptions === "string") {
        setCookie(nameOrOptions, value || "", options);
        return;
      }
      const { name, value: cookieValue, ...cookieOptions } = nameOrOptions;
      setCookie(name, cookieValue, cookieOptions);
    },
    delete: (nameOrOptions: string | ({ name: string } & CookieOptions)) => {
      if (typeof nameOrOptions === "string") {
        deleteCookie(nameOrOptions, { path: "/" });
        return;
      }
      const { name, ...cookieOptions } = nameOrOptions;
      deleteCookie(name, cookieOptions);
    },
  };
}

export const getServerAuthActions = createServerOnlyFn(async () => {
  const { baseUrl, anonKey } = await getPublicInsforgeConfig();
  const secure = isProductionRuntime();
  return createAuthActions({
    baseUrl,
    anonKey,
    cookies: getAuthCookieStore(),
    options: {
      accessToken: { httpOnly: false, sameSite: "lax", secure, path: "/" },
      refreshToken: { httpOnly: true, sameSite: "lax", secure, path: "/" },
    },
  });
});

export const refreshServerAuthSession = createServerOnlyFn(async () => {
  const { baseUrl, anonKey } = await getPublicInsforgeConfig();
  const cookies = getAuthCookieStore();
  const secure = isProductionRuntime();
  return updateSession({
    baseUrl,
    anonKey,
    requestCookies: cookies,
    responseCookies: cookies,
    refreshLeewaySeconds: 60,
    options: {
      accessToken: { httpOnly: false, sameSite: "lax", secure, path: "/" },
      refreshToken: { httpOnly: true, sameSite: "lax", secure, path: "/" },
    },
  });
});

async function isRegisteredAdmin(userId: string) {
  const { rows } = await databasePool.query<{ is_admin: boolean }>(
    "SELECT public.check_is_admin_by_id($1::uuid) AS is_admin",
    [userId],
  );
  return rows[0]?.is_admin === true;
}

export const checkAdminLoginRateLimit = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminLoginAttemptSchema, data))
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

export const signInAdmin = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminLoginSchema, data))
  .handler(async ({ data }) => {
    const normalizedEmail = validateEmail(data.email);
    let auth: Awaited<ReturnType<typeof getServerAuthActions>> | null = null;
    try {
      await assertTrustedRequestOrigin();
      await checkRateLimit(getRequestIdentity("admin-login-attempt"), 50, 15 * 60_000);
      await checkRateLimit(`admin-login-attempt:account:${normalizedEmail}`, 10, 15 * 60_000);
      auth = await getServerAuthActions();
      const { data: signedIn, error } = await auth.signInWithPassword({
        email: normalizedEmail,
        password: data.password,
      });
      if (error || !signedIn?.user?.id || !(await isRegisteredAdmin(signedIn.user.id))) {
        await auth.signOut().catch(() => undefined);
        return { success: false as const, error: "Sign-in failed or admin access is unavailable." };
      }
      const accessToken = getCookie("insforge_access_token")
        ?.replace(/^Bearer\s+/i, "")
        .trim();
      if (!accessToken) {
        await auth.signOut().catch(() => undefined);
        return { success: false as const, error: "Sign-in failed or admin access is unavailable." };
      }
      await issueSignedAdminSession(signedIn.user.id, accessToken);
      return {
        success: true as const,
        user: { id: signedIn.user.id, email: signedIn.user.email || normalizedEmail },
      };
    } catch (error) {
      await auth?.signOut().catch(() => undefined);
      logServerError("Admin sign-in failed", error);
      return {
        success: false as const,
        error: /too many|rate limit/i.test(error instanceof Error ? error.message : "")
          ? "Too many sign-in attempts. Please wait and try again."
          : "Sign-in failed or admin access is unavailable.",
      };
    }
  });

export const verifyAdminSession = createServerFn({ method: "GET" }).handler(async () => {
  try {
    let admin: Awaited<ReturnType<typeof assertAdmin>>;
    try {
      admin = await assertAdmin();
    } catch {
      // Only pay the remote refresh cost when the short-lived signed session
      // cannot be used (expired token, first login, or a restarted dev server).
      await refreshServerAuthSession();
      admin = await assertAdmin();
    }
    return {
      authorized: true as const,
      user: { id: admin.id, email: admin.email || null },
      expiresAt: admin.expiresAt || null,
    };
  } catch {
    clearSignedAdminSession();
    return { authorized: false as const, user: null, expiresAt: null };
  }
});

export const clearAdminSession = createServerFn({ method: "POST" }).handler(async () => {
  await assertTrustedRequestOrigin();
  const auth = await getServerAuthActions();
  await auth.signOut().catch(() => undefined);
  clearSignedAdminSession();
  return { success: true as const };
});
