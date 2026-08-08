import { createServerFn } from "@tanstack/react-start";
import { readVerifiedMarketingConsent } from "./consent.server";
import { readSessionUser } from "./session.server";
import { readPublicStoreSettings } from "./settings.server";

export const getPublicBootstrap = createServerFn({ method: "GET" }).handler(async () => {
  const [settings, consent, sessionUser] = await Promise.all([
    readPublicStoreSettings(),
    readVerifiedMarketingConsent().catch(() => null),
    readSessionUser().catch(() => null),
  ]);

  return { settings, consent, sessionUser };
});
