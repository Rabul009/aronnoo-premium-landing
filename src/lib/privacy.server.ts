import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { databasePool } from "./database.server";
import { logServerError, optionalAuthTokenSchema, parseServerInput } from "./validation.server";
import {
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  getRequestUser,
} from "./security.server";

async function createPgClient() {
  return databasePool.connect();
}

export const deleteMyAppData = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    parseServerInput(
      z.object({ authToken: optionalAuthTokenSchema, confirmation: z.literal("DELETE") }).strict(),
      data,
    ),
  )
  .handler(async ({ data }) => {
    let client: Awaited<ReturnType<typeof createPgClient>> | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await getRequestUser(data.authToken);
      if (!user) return { success: false as const, error: "Sign in is required." };
      if (data.confirmation !== "DELETE") {
        return { success: false as const, error: "Confirmation text did not match." };
      }
      await checkRateLimit(getRequestIdentity("delete-my-data", user.id), 3, 60 * 60 * 1000);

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
      client?.release();
    }
  });
