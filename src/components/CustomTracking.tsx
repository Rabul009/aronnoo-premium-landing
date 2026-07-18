import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { getPublicStoreSettings } from "../lib/settings.server";
import { appendSanitizedTrackingSnippet } from "../lib/trackingSanitizer";

let _cachedSettings: {
  tracking_enabled: boolean;
  tracking_header_code: string | null;
  tracking_body_code: string | null;
  tracking_footer_code: string | null;
} | null = null;

export function CustomTracking() {
  const routerState = useRouterState();
  const [settings, setSettings] = useState(_cachedSettings);
  const [isLoaded, setIsLoaded] = useState(!!_cachedSettings);

  // Determine if we are on an admin route
  const isAdminRoute = routerState.location.pathname.startsWith("/admin");

  useEffect(() => {
    async function fetchTrackingSettings() {
      if (_cachedSettings) return;

      try {
        const data = await getPublicStoreSettings();
        if (data) {
          _cachedSettings = data as NonNullable<typeof _cachedSettings>;
          setSettings(_cachedSettings);
        }
      } catch {
        console.error("Failed to fetch tracking settings");
      } finally {
        setIsLoaded(true);
      }
    }

    fetchTrackingSettings();
  }, []);

  useEffect(() => {
    // Only inject if loaded, enabled, and NOT on an admin route
    if (!isLoaded || !settings?.tracking_enabled || isAdminRoute) return;

    // Track the injected elements so we can clean them up if needed
    // Note: Usually we don't want to clean up pixels on route changes in SPAs,
    // they should persist. We only inject them once.
    if ((window as unknown as Record<string, unknown>)._customTrackingInjected) return;
    (window as unknown as Record<string, unknown>)._customTrackingInjected = true;

    try {
      appendSanitizedTrackingSnippet(settings.tracking_header_code, document.head);
      appendSanitizedTrackingSnippet(settings.tracking_body_code, document.body, "start");
      appendSanitizedTrackingSnippet(settings.tracking_footer_code, document.body);
    } catch {
      console.error("Failed to inject sanitized tracking snippets");
    }
  }, [isLoaded, settings, isAdminRoute]);

  // This component doesn't render anything visible
  return null;
}
