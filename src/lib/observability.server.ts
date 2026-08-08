import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertTrustedRequestOrigin, checkRateLimit, getRequestIdentity } from "./security.server";
import { logServerError, parseServerInput } from "./validation.server";

const browserErrorSchema = z
  .object({
    correlationId: z.string().uuid(),
    action: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-z0-9_.:-]+$/i),
    route: z.string().min(1).max(300).regex(/^\//),
    severity: z.enum(["warning", "error"]),
    errorName: z.string().min(1).max(80),
    context: z.record(z.union([z.string().max(160), z.number(), z.boolean(), z.null()])).optional(),
  })
  .strict();

export const reportBrowserError = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(browserErrorSchema, data))
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      await checkRateLimit(getRequestIdentity("browser-error-report"), 12, 60_000);
      logServerError("Browser application error", null, data);
      return { success: true as const };
    } catch {
      return { success: false as const };
    }
  });
