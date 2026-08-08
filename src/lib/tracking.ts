import { sendCapiEvent } from "./capi.server";
import { hasClientMarketingConsent } from "./consent";
import { clientLogger } from "./logger";

export type TrackingPayload = Record<string, unknown>;

const CAPI_EVENTS = new Set([
  "PageView",
  "ViewContent",
  "Search",
  "AddToCart",
  "InitiateCheckout",
  "Purchase",
  "Lead",
  "CompleteRegistration",
]);
const pendingPurchases = new Set<string>();

// Global typings for tracking pixels
declare global {
  type MetaPixelQueue = ((...args: unknown[]) => void) & {
    callMethod?: (...args: unknown[]) => void;
    queue: unknown[];
    push: MetaPixelQueue;
    loaded: boolean;
    version: string;
  };
  interface Window {
    fbq?: MetaPixelQueue;
    _fbq?: MetaPixelQueue;
    _metaPixelIds?: string[];
    gtag?: (...args: unknown[]) => void;
    ttq?: { track?: (...args: unknown[]) => void };
    dataLayer?: Array<Record<string, unknown>>;
  }
}

// Generate UUID for deduplication
function uuidv4() {
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16),
  );
}

interface TrackEventParams {
  eventName: string;
  payload?: TrackingPayload;
  eventId?: string;
  userData?: Record<string, string | undefined>;
}

/**
 * Universal eCommerce Event Tracker
 * Safely detects and fires events to Meta Pixel, Google Analytics (gtag/dataLayer), and TikTok Pixel.
 * Deduplicates Purchase events based on orderId.
 */
export async function trackEvent({ eventName, payload = {}, eventId, userData }: TrackEventParams) {
  if (typeof window === "undefined") return { eventId: eventId || "", sent: false };

  const id = eventId || uuidv4();
  if (!hasClientMarketingConsent()) return { eventId: id, sent: false };
  let purchaseLockKey: string | null = null;

  if (eventName === "Purchase" && payload.order_id) {
    purchaseLockKey = `tracked_purchase_${String(payload.order_id).slice(0, 128)}`;
    try {
      if (sessionStorage.getItem(purchaseLockKey) || pendingPurchases.has(purchaseLockKey)) {
        return { eventId: id, sent: false };
      }
    } catch {
      if (pendingPurchases.has(purchaseLockKey)) return { eventId: id, sent: false };
    }
    pendingPurchases.add(purchaseLockKey);
  }

  let browserEventSent = false;
  if (window.fbq) {
    try {
      window.fbq("track", eventName, payload, { eventID: id });
      browserEventSent = true;
    } catch {
      clientLogger.error("tracking.pixel_failed");
    }
  }

  // 2. Google Analytics (gtag)
  if (window.gtag) {
    try {
      window.gtag("event", eventName, payload);
      browserEventSent = true;
    } catch {
      clientLogger.error("tracking.google_failed");
    }
  }

  // 3. Google Tag Manager (dataLayer)
  if (window.dataLayer) {
    try {
      window.dataLayer.push({
        event: eventName,
        ...payload,
        eventId: id,
      });
      browserEventSent = true;
    } catch {
      clientLogger.error("tracking.datalayer_failed");
    }
  }

  // 4. TikTok Pixel
  if (window.ttq?.track) {
    try {
      window.ttq.track(eventName, payload, { event_id: id });
      browserEventSent = true;
    } catch {
      clientLogger.error("tracking.tiktok_failed");
    }
  }

  let capiEventSent = false;
  if (CAPI_EVENTS.has(eventName)) {
    let fbp: string | undefined;
    let fbc: string | undefined;
    const userAgent = window.navigator.userAgent;
    const cookies = document.cookie.split(";");
    for (let i = 0; i < cookies.length; i++) {
      const cookie = cookies[i].trim();
      if (cookie.startsWith("_fbp=")) {
        fbp = cookie.substring(5);
      }
      if (cookie.startsWith("_fbc=")) {
        fbc = cookie.substring(5);
      }
    }

    const currentUrl = window.location.href;
    if (currentUrl && currentUrl.startsWith("http")) {
      try {
        const response = await sendCapiEvent({
          data: {
            eventName,
            eventId: id,
            eventSourceUrl: currentUrl,
            userAgent,
            fbp,
            fbc,
            customData: payload,
            userData,
          },
        });
        capiEventSent = response?.success === true;
      } catch (err) {
        clientLogger.error("tracking.capi_failed", err);
        capiEventSent = false;
      }
    } else {
      capiEventSent = false;
    }
  }

  if (purchaseLockKey) {
    pendingPurchases.delete(purchaseLockKey);
    if (browserEventSent || capiEventSent) {
      try {
        sessionStorage.setItem(purchaseLockKey, "true");
      } catch {
        // The in-memory guard still protects duplicate calls in this page lifecycle.
      }
    }
  }

  return { eventId: id, sent: browserEventSent || capiEventSent };
}

// Keep legacy alias for backward compatibility across the app
export const trackMetaEvent = trackEvent;
