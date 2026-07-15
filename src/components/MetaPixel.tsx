import { useEffect, useState } from "react";
import { insforge } from "../lib/insforge";
import { trackMetaEvent } from "../lib/tracking";
import { useRouter } from "@tanstack/react-router";

// ── PERFORMANCE: Cache pixel settings globally ──
// Prevents re-querying store_settings on every page navigation
let cachedPixelId: string | null = null;
let pixelFetched = false;

export function MetaPixel() {
  const [pixelId, setPixelId] = useState<string | null>(cachedPixelId);
  const router = useRouter();

  useEffect(() => {
    // If already fetched, use cached value
    if (pixelFetched) {
      setPixelId(cachedPixelId);
      return;
    }

    async function initPixel() {
      const { data, error } = await insforge.database
        .from("store_settings")
        .select("meta_pixel_enabled, meta_pixel_id")
        .limit(1)
        .single();

      pixelFetched = true;

      if (!error && data?.meta_pixel_enabled && data.meta_pixel_id) {
        cachedPixelId = data.meta_pixel_id;
        setPixelId(data.meta_pixel_id);

        // Inject Base Script
        if (!window.fbq) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const fbq: any = (...args: unknown[]) => {
            if (fbq.callMethod) {
              fbq.callMethod(...args);
              return;
            }

            fbq.queue?.push(args);
          };

          window.fbq = fbq;
          window._fbq = window._fbq || fbq;
          fbq.push = fbq;
          fbq.loaded = true;
          fbq.version = "2.0";
          fbq.queue = [];

          const script = document.createElement("script");
          script.async = true;
          script.src = "https://connect.facebook.net/en_US/fbevents.js";
          const firstScript = document.getElementsByTagName("script")[0];
          firstScript?.parentNode?.insertBefore(script, firstScript);

          // Initialize ALL pixel IDs (comma-separated support)
          const pixelIds = data.meta_pixel_id
            .split(",")
            .map((id: string) => id.trim())
            .filter(Boolean);
          for (const pid of pixelIds) {
            window.fbq("init", pid);
          }
        }
      }
    }
    initPixel();
  }, []);

  // Track PageView on route changes
  useEffect(() => {
    if (pixelId) {
      // Small timeout ensures the DOM has updated and URL has changed
      const timeout = setTimeout(() => {
        trackMetaEvent({ eventName: "PageView" });
      }, 100);
      return () => clearTimeout(timeout);
    }
  }, [router.state.location.pathname, pixelId]);

  return null;
}
