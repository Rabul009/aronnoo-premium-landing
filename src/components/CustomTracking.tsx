import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { clientLogger } from "../lib/logger";
import { appendTrackingResources } from "../lib/trackingSanitizer";
import { useMarketingConsent } from "../lib/consent";
import type { PublicStoreSettings } from "../lib/settings.server";

export function CustomTracking({ settings }: { settings: PublicStoreSettings }) {
  const routerState = useRouterState();
  const { choice } = useMarketingConsent();

  // Determine if we are on an admin route
  const isAdminRoute = routerState.location.pathname.startsWith("/admin");

  useEffect(() => {
    // Only inject if loaded, enabled, and NOT on an admin route
    if (choice !== "granted" || !settings.tracking_enabled || isAdminRoute) return;

    // Track the injected elements so we can clean them up if needed
    // Note: Usually we don't want to clean up pixels on route changes in SPAs,
    // they should persist. We only inject them once.
    if ((window as unknown as Record<string, unknown>)._customTrackingInjected) return;
    (window as unknown as Record<string, unknown>)._customTrackingInjected = true;

    try {
      appendTrackingResources(settings.tracking_resources || []);
    } catch {
      clientLogger.error("tracking.resource_injection_failed");
    }
  }, [choice, settings, isAdminRoute]);

  // This component doesn't render anything visible
  return null;
}
