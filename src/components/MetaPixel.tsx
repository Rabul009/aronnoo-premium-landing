import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { trackMetaEvent } from "../lib/tracking";
import { getPublicStoreSettings } from "../lib/settings.server";

let cachedPixelIds: string[] | null = null;
let settingsRequest: ReturnType<typeof getPublicStoreSettings> | null = null;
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

async function loadPixelIds() {
  if (cachedPixelIds) return cachedPixelIds;
  if (!settingsRequest) settingsRequest = getPublicStoreSettings();
  try {
    const settings = await settingsRequest;
    cachedPixelIds =
      settings?.meta_pixel_enabled && settings.meta_pixel_id
        ? getPixelIds(settings.meta_pixel_id)
        : [];
    return cachedPixelIds;
  } catch (error) {
    settingsRequest = null;
    throw error;
  }
}

function ensurePixelScript() {
  if (window.fbq) return;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fbq: any = (...args: unknown[]) => {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  };
  window.fbq = fbq;
  window._fbq = window._fbq || fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];

  if (!document.querySelector('script[data-aronnoo-meta-pixel="true"]')) {
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    script.dataset.aronnooMetaPixel = "true";
    document.head.appendChild(script);
  }
}

export function MetaPixel() {
  const [ready, setReady] = useState(false);
  const location = useLocation();
  const href = location.href;

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const pixelIds = await loadPixelIds();
        if (cancelled || pixelIds.length === 0) return;
        ensurePixelScript();
        const initialized = new Set(window._metaPixelIds || []);
        for (const pixelId of pixelIds) {
          if (!initialized.has(pixelId)) window.fbq("init", pixelId);
          initialized.add(pixelId);
        }
        window._metaPixelIds = [...initialized];
        if (!cancelled) setReady(true);
      } catch {
        if (!cancelled) setReady(false);
      }
    }
    void initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || !href || lastPageViewHref === href) return;
    lastPageViewHref = href;
    void trackMetaEvent({ eventName: "PageView" });
  }, [href, ready]);

  return null;
}
