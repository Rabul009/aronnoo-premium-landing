import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { databasePool } from "./database.server";
import { refreshServerAuthSession } from "./admin-auth.server";
import { getRequestUser } from "./security.server";
import { logServerError } from "./validation.server";
import type { User } from "./auth";

const hasAuthCookies = createServerOnlyFn(() =>
  Boolean(getCookie("insforge_access_token") || getCookie("insforge_refresh_token")),
);

export const readSessionUser = createServerOnlyFn(async (): Promise<User | null> => {
  if (!hasAuthCookies()) return null;

  await refreshServerAuthSession();
  const authenticated = await getRequestUser();
  if (!authenticated) return null;

  const { rows } = await databasePool.query<{
    name: string | null;
    is_admin: boolean;
  }>(
    `
      SELECT
        u.name,
        public.check_is_admin_by_id($1::uuid) AS is_admin
      FROM (SELECT $1::uuid AS id) identity
      LEFT JOIN public.users u ON u.id = identity.id
      LIMIT 1
    `,
    [authenticated.id],
  );

  return {
    id: authenticated.id,
    email: authenticated.email || "",
    name: rows[0]?.name || "",
    role: rows[0]?.is_admin ? "admin" : "customer",
  };
});

export const getSessionUser = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return { success: true as const, user: await readSessionUser() };
  } catch (error) {
    logServerError("Session bootstrap failed", error);
    return { success: false as const, user: null };
  }
});
