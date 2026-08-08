import { trackMetaEvent as sendMetaTrackEvent, type MetaEventOptions } from "./metaTracking";
import { hasClientMarketingConsent } from "./consent";
import { clientLogger } from "./logger";

export type TrackingPayload = Record<string, unknown>;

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
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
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
 * Delegates Meta Pixel & CAPI tracking to metaTracking service while supporting
 * Google Analytics (gtag/dataLayer) and TikTok Pixel.
 */
export async function trackEvent({ eventName, payload = {}, eventId, userData }: TrackEventParams) {
  if (typeof window === "undefined") return { eventId: eventId || "", sent: false };

  const id = eventId || uuidv4();
  const hasConsent = hasClientMarketingConsent();

  // 1. Meta Pixel & CAPI (handled centrally in metaTracking.ts)
  const metaResult = await sendMetaTrackEvent({
    eventName,
    eventId: id,
    payload,
    userData,
  });

  let otherSent = false;

  // 2. Google Analytics (gtag)
  if (window.gtag && hasConsent) {
    try {
      window.gtag("event", eventName, payload);
      otherSent = true;
    } catch {
      clientLogger.error("tracking.google_failed");
    }
  }

  // 3. Google Tag Manager (dataLayer)
  if (window.dataLayer && hasConsent) {
    try {
      window.dataLayer.push({
        event: eventName,
        ...payload,
        eventId: id,
      });
      otherSent = true;
    } catch {
      clientLogger.error("tracking.datalayer_failed");
    }
  }

  // 4. TikTok Pixel
  if (window.ttq?.track && hasConsent) {
    try {
      window.ttq.track(eventName, payload, { event_id: id });
      otherSent = true;
    } catch {
      clientLogger.error("tracking.tiktok_failed");
    }
  }

  return { eventId: metaResult.eventId || id, sent: metaResult.sent || otherSent };
}

// Keep legacy alias for backward compatibility across the app
export const trackMetaEvent = trackEvent;
