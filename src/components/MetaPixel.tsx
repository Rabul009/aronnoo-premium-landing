import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { trackMetaPageView, extractPixelIdsFromInput } from "../lib/metaTracking";
import type { PublicStoreSettings } from "../lib/settings.server";
import { useMarketingConsent } from "../lib/consent";

let lastPageViewHref = "";

/**
 * Filter and extract valid 8-32 digit numeric Meta Pixel IDs.
 * Automatically parses raw script blocks, URLs, and numeric strings.
 */
export function getValidPixelIds(raw: string | null | undefined): string[] {
  return extractPixelIdsFromInput(raw);
}

let scriptLoaded = false;
let scriptPromise: Promise<void> | null = null;

function ensurePixelScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (scriptLoaded) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    if (!window.fbq) {
      const fbq = ((...args: unknown[]) => {
        if (fbq.callMethod) fbq.callMethod(...args);
        else fbq.queue.push(args);
      }) as MetaPixelQueue;
      window.fbq = fbq;
      window._fbq = window._fbq || fbq;
      fbq.push = fbq;
      fbq.loaded = true;
      fbq.version = "2.0";
      fbq.queue = [];
    }

    if (!document.querySelector('script[data-aronnoo-meta-pixel="true"]')) {
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";
      script.dataset.aronnooMetaPixel = "true";

      const onComplete = () => {
        scriptLoaded = true;
        resolve();
      };

      script.onload = onComplete;
      script.onerror = onComplete;
      setTimeout(onComplete, 3000); // 3-second fallback
      document.head.appendChild(script);
    } else {
      scriptLoaded = true;
      resolve();
    }
  });

  return scriptPromise;
}

export function MetaPixel({ settings }: { settings: PublicStoreSettings }) {
  const [settingsReady, setSettingsReady] = useState(false);
  const location = useLocation();
  const href = location.href;
  const { choice } = useMarketingConsent();

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      if (choice !== "granted") return;

      try {
        const validPixelIds =
          settings.meta_pixel_enabled && settings.meta_pixel_id
            ? getValidPixelIds(settings.meta_pixel_id)
            : [];

        // Custom Pixel HTML Code Injection (Advanced Escape Hatch)
        const initialized = new Set<string>(window._metaPixelIds || []);
        if (settings.meta_pixel_enabled && (settings as any).meta_pixel_custom_code) {
          const customCode = (settings as any).meta_pixel_custom_code;
          if (!document.querySelector('meta[name="aronnoo-custom-pixel"]')) {
            const marker = document.createElement("meta");
            marker.name = "aronnoo-custom-pixel";
            marker.content = "true";
            document.head.appendChild(marker);

            try {
              const fragment = document.createRange().createContextualFragment(customCode);
              document.head.appendChild(fragment);
              
              // Assume any IDs inside the custom code have been initialized by it
              const customIds = extractPixelIdsFromInput(customCode);
              for (const id of customIds) {
                initialized.add(id);
              }
            } catch (err) {
              console.error("Failed to inject custom Meta Pixel code", err);
            }
          }
        }

        if (cancelled) return;

        if (validPixelIds.length > 0) {
          await ensurePixelScript();
          for (const pixelId of validPixelIds) {
            if (!initialized.has(pixelId)) {
              window.fbq?.("init", pixelId);
              initialized.add(pixelId);
            }
          }
          window._metaPixelIds = [...initialized];
        }

        if (!cancelled) setSettingsReady(true);
      } catch {
        if (!cancelled) setSettingsReady(true);
      }
    }

    void initialize();
    return () => {
      cancelled = true;
    };
  }, [
    settings.meta_pixel_enabled,
    settings.meta_pixel_id,
    (settings as any).meta_pixel_custom_code,
    choice,
  ]);

  // Handle SPA PageView tracking on route changes
  useEffect(() => {
    if (!settingsReady || !href || lastPageViewHref === href) return;
    lastPageViewHref = href;
    void trackMetaPageView(href);
  }, [href, settingsReady]);

  if (!settings.meta_pixel_enabled || choice !== "granted") return null;

  const validPixelIds = getValidPixelIds(settings.meta_pixel_id);
  if (validPixelIds.length === 0) return null;

  return (
    <noscript>
      {validPixelIds.map((id) => (
        <img
          key={id}
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${id}&ev=PageView&noscript=1`}
          alt=""
        />
      ))}
    </noscript>
  );
}
