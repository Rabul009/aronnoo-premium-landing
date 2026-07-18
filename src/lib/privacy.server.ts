import { createServerFn } from "@tanstack/react-start";
import { getDatabaseUrl } from "./env.server";
import {
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  getRequestUser,
  logServerError,
} from "./security.server";

async function createPgClient() {
  const pg = (await import("pg")).default;
  const client = new pg.Client({ connectionString: await getDatabaseUrl() });
  await client.connect();
  return client;
}

export const deleteMyAppData = createServerFn({ method: "POST" })
  .validator((d: { authToken?: string; confirmation: string }) => d)
  .handler(async ({ data }) => {
    let client: Awaited<ReturnType<typeof createPgClient>> | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await getRequestUser(data.authToken);
      if (!user) return { success: false as const, error: "Sign in is required." };
      if (data.confirmation !== "DELETE") {
        return { success: false as const, error: "Confirmation text did not match." };
      }
      await checkRateLimit(getRequestIdentity("delete-my-data", data.authToken), 3, 60 * 60 * 1000);

      client = await createPgClient();
      await client.query("BEGIN");

      await client.query("DELETE FROM public.wishlists WHERE user_id = $1", [user.id]);
      await client.query("DELETE FROM public.reviews WHERE user_id = $1", [user.id]);
      await client.query("DELETE FROM public.incomplete_orders WHERE user_id = $1", [user.id]);
      await client.query(
        `
          UPDATE public.orders
          SET user_id = NULL,
              shipping_address = '[deleted by customer]',
              updated_at = CURRENT_TIMESTAMP
          WHERE user_id = $1
        `,
        [user.id],
      );
      await client.query("DELETE FROM public.users WHERE id = $1", [user.id]);

      await client.query("COMMIT");
      return { success: true as const };
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      logServerError("Data deletion failed", error);
      return { success: false as const, error: "Your data could not be deleted right now." };
    } finally {
      if (client) await client.end();
    }
  });
