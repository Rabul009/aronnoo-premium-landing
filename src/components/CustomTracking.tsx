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
      const injectRawHtml = (html: string, target: HTMLElement, position: "start" | "end" = "end") => {
        if (!html.trim()) return;
        const template = document.createElement("template");
        template.innerHTML = html;
        const fragment = document.createDocumentFragment();
        
        for (const node of Array.from(template.content.childNodes)) {
          if (node instanceof HTMLScriptElement) {
            const script = document.createElement("script");
            if (node.src) script.src = node.src;
            script.textContent = node.textContent;
            script.async = node.async;
            script.type = node.type || "text/javascript";
            fragment.appendChild(script);
          } else {
            fragment.appendChild(node.cloneNode(true));
          }
        }
        if (position === "start") target.insertBefore(fragment, target.firstChild);
        else target.appendChild(fragment);
      };

      if ((settings as any).tracking_header_code) {
        injectRawHtml((settings as any).tracking_header_code, document.head, "end");
      }
      if ((settings as any).tracking_body_code) {
        injectRawHtml((settings as any).tracking_body_code, document.body, "start");
      }
      if ((settings as any).tracking_footer_code) {
        injectRawHtml((settings as any).tracking_footer_code, document.body, "end");
      }
    } catch {
      clientLogger.error("tracking.resource_injection_failed");
    }
  }, [choice, settings, isAdminRoute]);

  // This component doesn't render anything visible
  return null;
}
