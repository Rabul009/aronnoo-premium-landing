import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertTrustedRequestOrigin, checkRateLimit, getRequestIdentity } from "./security.server";
import { logServerError, parseServerInput } from "./validation.server";

const webVitalSchema = z
  .object({
    name: z.enum(["CLS", "FCP", "INP", "LCP", "TTFB"]),
    value: z.number().finite().nonnegative().max(10_000_000),
    rating: z.enum(["good", "needs-improvement", "poor"]),
    route: z.string().min(1).max(300).regex(/^\//),
    navigationType: z
      .string()
      .min(1)
      .max(40)
      .regex(/^[a-z-]+$/),
  })
  .strict();

export const reportWebVitals = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(webVitalSchema, data))
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      await checkRateLimit(getRequestIdentity("web-vital-report"), 20, 60_000);
      if (data.rating === "poor") {
        logServerError("Web performance budget exceeded", null, data);
      }
      return { success: true as const };
    } catch {
      return { success: false as const };
    }
  });
