import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { insforge } from "../lib/insforge";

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
        const { data, error } = await insforge.database
          .from("store_settings")
          .select("tracking_enabled,tracking_header_code,tracking_body_code,tracking_footer_code")
          .limit(1)
          .single();

        if (error) {
          console.error("Failed to fetch tracking settings", error);
          return;
        }

        if (data) {
          _cachedSettings = data as NonNullable<typeof _cachedSettings>;
          setSettings(_cachedSettings);
        }
      } catch (err) {
        console.error("Error fetching tracking settings", err);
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

    const createAndAppendSnippet = (
      code: string | null,
      target: "head" | "bodyStart" | "bodyEnd",
    ) => {
      if (!code || !code.trim()) return;

      // We use a DocumentFragment and Range to parse the string into DOM nodes
      // This allows <script>, <noscript>, <iframe> etc. to be properly constructed and executed by the browser
      try {
        const range = document.createRange();
        // Set the context for parsing based on target
        if (target === "head") {
          range.selectNode(document.head);
        } else {
          range.selectNode(document.body);
        }

        const fragment = range.createContextualFragment(code);

        if (target === "head") {
          document.head.appendChild(fragment);
        } else if (target === "bodyStart") {
          document.body.insertBefore(fragment, document.body.firstChild);
        } else if (target === "bodyEnd") {
          document.body.appendChild(fragment);
        }
      } catch (err) {
        console.error(`Failed to inject custom tracking code (${target}):`, err);
      }
    };

    createAndAppendSnippet(settings.tracking_header_code, "head");
    createAndAppendSnippet(settings.tracking_body_code, "bodyStart");
    createAndAppendSnippet(settings.tracking_footer_code, "bodyEnd");
  }, [isLoaded, settings, isAdminRoute]);

  // This component doesn't render anything visible
  return null;
}
