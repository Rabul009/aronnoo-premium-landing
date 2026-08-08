import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withTransaction } from "./database.server";
import { getRequestUser } from "./security.server";
import { logServerError, parseServerInput, safeClientError } from "./validation.server";

const productIdSchema = z.string().uuid();
const syncWishlistSchema = z
  .object({ guestProductIds: z.array(productIdSchema).max(100) })
  .strict();
const toggleWishlistSchema = z.object({ productId: productIdSchema }).strict();

export type ServerWishlistMutationResult = {
  success: boolean;
  acceptedDelta: number;
  quantity: number;
  productIds?: string[];
  reason?: "invalid_product" | "not_found" | "request_failed";
  error?: string;
};

export const syncWishlist = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(syncWishlistSchema, data))
  .handler(async ({ data }): Promise<ServerWishlistMutationResult> => {
    try {
      const user = await getRequestUser();
      if (!user) throw new Error("Authentication required.");
      const guestIds = [...new Set(data.guestProductIds)];

      return await withTransaction(async (client) => {
        const existing = await client.query<{ product_id: string }>(
          `
            SELECT w.product_id
            FROM public.wishlists w
            JOIN public.products p ON p.id = w.product_id
            WHERE w.user_id = $1 AND p.is_active IS TRUE
          `,
          [user.id],
        );
        const existingIds = new Set(existing.rows.map((row) => row.product_id));

        if (guestIds.length > 0) {
          await client.query(
            `
              INSERT INTO public.wishlists (user_id, product_id)
              SELECT $1, candidate.id
              FROM public.products candidate
              WHERE candidate.id = ANY($2::uuid[])
                AND candidate.is_active IS TRUE
              ON CONFLICT (user_id, product_id) DO NOTHING
            `,
            [user.id, guestIds],
          );
        }

        const merged = await client.query<{ product_id: string }>(
          `
            SELECT w.product_id
            FROM public.wishlists w
            JOIN public.products p ON p.id = w.product_id
            WHERE w.user_id = $1 AND p.is_active IS TRUE
            ORDER BY w.created_at ASC, w.product_id ASC
          `,
          [user.id],
        );
        const productIds = merged.rows.map((row) => row.product_id);
        return {
          success: true,
          acceptedDelta: productIds.filter((id) => !existingIds.has(id)).length,
          quantity: productIds.length,
          productIds,
        };
      });
    } catch (error) {
      logServerError("Wishlist sync failed", error);
      return {
        success: false,
        acceptedDelta: 0,
        quantity: 0,
        reason: "request_failed",
        error: safeClientError(error, "Wishlist could not be synchronized."),
      };
    }
  });

export const toggleWishlist = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(toggleWishlistSchema, data))
  .handler(async ({ data }): Promise<ServerWishlistMutationResult> => {
    try {
      const user = await getRequestUser();
      if (!user) throw new Error("Authentication required.");

      return await withTransaction(async (client) => {
        const product = await client.query(
          "SELECT 1 FROM public.products WHERE id = $1 AND is_active IS TRUE LIMIT 1",
          [data.productId],
        );
        if (product.rowCount !== 1) {
          return {
            success: false,
            acceptedDelta: 0,
            quantity: 0,
            reason: "not_found",
          };
        }

        const removed = await client.query(
          "DELETE FROM public.wishlists WHERE user_id = $1 AND product_id = $2 RETURNING id",
          [user.id, data.productId],
        );
        let acceptedDelta = -1;
        if (removed.rowCount !== 1) {
          const inserted = await client.query(
            `
              INSERT INTO public.wishlists (user_id, product_id)
              VALUES ($1, $2)
              ON CONFLICT (user_id, product_id) DO NOTHING
              RETURNING id
            `,
            [user.id, data.productId],
          );
          acceptedDelta = inserted.rowCount === 1 ? 1 : 0;
        }

        const count = await client.query<{ count: string }>(
          "SELECT COUNT(*)::text AS count FROM public.wishlists WHERE user_id = $1",
          [user.id],
        );
        return {
          success: true,
          acceptedDelta,
          quantity: Number(count.rows[0]?.count || 0),
        };
      });
    } catch (error) {
      logServerError("Wishlist mutation failed", error);
      return {
        success: false,
        acceptedDelta: 0,
        quantity: 0,
        reason: "request_failed",
        error: safeClientError(error, "Wishlist could not be updated."),
      };
    }
  });
