import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { trackMetaEvent } from "../lib/tracking";
import type { PublicStoreSettings } from "../lib/settings.server";
import { useMarketingConsent } from "../lib/consent";

let lastPageViewHref = "";

function getPixelIds(raw: string) {
  return [
    ...new Set(
      raw
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^\d{8,32}$/.test(id)),
    ),
  ];
}

let scriptLoaded = false;
let scriptPromise: Promise<void> | null = null;

function ensurePixelScript(): Promise<void> {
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
  const { choice } = useMarketingConsent();
  const location = useLocation();
  const href = location.href;

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      if (choice !== "granted") {
        setSettingsReady(false);
        return;
      }
      try {
        const pixelIds =
          settings.meta_pixel_enabled && settings.meta_pixel_id
            ? getPixelIds(settings.meta_pixel_id)
            : [];
        if (cancelled) return;
        if (pixelIds.length > 0) {
          await ensurePixelScript();
          const initialized = new Set(window._metaPixelIds || []);
          for (const pixelId of pixelIds) {
            if (!initialized.has(pixelId)) window.fbq?.("init", pixelId);
            initialized.add(pixelId);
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
  }, [choice, settings.meta_pixel_enabled, settings.meta_pixel_id]);

  useEffect(() => {
    if (choice !== "granted" || !settingsReady || !href || lastPageViewHref === href) return;
    lastPageViewHref = href;
    void trackMetaEvent({ eventName: "PageView" });
  }, [choice, href, settingsReady]);

  return null;
}
