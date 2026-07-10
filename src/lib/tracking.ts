import { sendCapiEvent } from "./capi.server";

export type TrackingPayload = Record<string, unknown>;

// Global typings for tracking pixels
declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fbq?: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    _fbq?: any;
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
  if (typeof window === "undefined") return;

  const id = eventId || uuidv4();

  // Handle Deduplication for Purchase
  if (eventName === "Purchase" && payload.order_id) {
    const lockKey = `tracked_purchase_${payload.order_id}`;
    if (sessionStorage.getItem(lockKey)) {
      console.warn(`[Tracking] Purchase for order ${payload.order_id} already tracked. Skipping.`);
      return;
    }
    sessionStorage.setItem(lockKey, "true");
  }

  // 1. Meta Pixel
  if (window.fbq) {
    try {
      window.fbq("track", eventName, payload, { eventID: id });
    } catch (e) {
      console.error("[Tracking] Meta Pixel error:", e);
    }
  }

  // 2. Google Analytics (gtag)
  if (window.gtag) {
    try {
      window.gtag("event", eventName, payload);
    } catch (e) {
      console.error("[Tracking] Google Tag error:", e);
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
    } catch (e) {
      console.error("[Tracking] DataLayer error:", e);
    }
  }

  // 4. TikTok Pixel
  if (window.ttq && window.ttq.track) {
    try {
      window.ttq.track(eventName, payload, { event_id: id });
    } catch (e) {
      console.error("[Tracking] TikTok Pixel error:", e);
    }
  }

  // 5. Server-Side CAPI Event (Legacy support for existing setup)
  if (
    eventName === "Purchase" ||
    eventName === "Lead" ||
    eventName === "AddToCart" ||
    eventName === "InitiateCheckout" ||
    eventName === "ViewContent"
  ) {
    let fbp, fbc, clientIp;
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
      sendCapiEvent({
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
      }).catch(() => {}); // Fire and forget gracefully
    } catch (error) {
      // Ignore background errors
    }
  }
}

// Keep legacy alias for backward compatibility across the app
export const trackMetaEvent = trackEvent;
