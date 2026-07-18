import { sendCapiEvent } from "./capi.server";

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
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fbq?: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    _fbq?: any;
    _metaPixelIds?: string[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    gtag?: (...args: any[]) => void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ttq?: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    dataLayer?: any[];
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
      console.error("[Tracking] Meta Pixel event could not be sent.");
    }
  }

  // 2. Google Analytics (gtag)
  if (window.gtag) {
    try {
      window.gtag("event", eventName, payload);
      browserEventSent = true;
    } catch {
      console.error("[Tracking] Google event could not be sent.");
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
      console.error("[Tracking] DataLayer event could not be sent.");
    }
  }

  // 4. TikTok Pixel
  if (window.ttq && window.ttq.track) {
    try {
      window.ttq.track(eventName, payload, { event_id: id });
      browserEventSent = true;
    } catch {
      console.error("[Tracking] TikTok event could not be sent.");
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

    try {
      const response = await sendCapiEvent({
        data: {
          eventName,
          eventId: id,
          eventSourceUrl: window.location.href,
          userAgent,
          fbp,
          fbc,
          customData: payload,
          userData,
        },
      });
      capiEventSent = response?.success === true;
    } catch {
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
