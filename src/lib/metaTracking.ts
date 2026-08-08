import { sendCapiEvent } from "./capi.server";
import { hasClientMarketingConsent } from "./consent";
import { clientLogger } from "./logger";

export interface DiagnosticEventLog {
  id: string;
  eventName: string;
  timestamp: string;
  eventId: string;
  value?: number;
  currency?: string;
  browserSent: boolean;
  serverSent: boolean;
  deduplicated: boolean;
  error?: string;
  details?: Record<string, unknown>;
}

const MAX_DIAGNOSTIC_LOGS = 50;
const diagnosticLogs: DiagnosticEventLog[] = [];
const pendingPurchases = new Set<string>();

/**
 * Smart Meta Pixel ID Extractor
 * Parses any raw text, HTML `<script>` blocks, `connect.facebook.net` snippets,
 * `fbq('init', '1858870678421134')` calls, or `id=...` URL queries,
 * and extracts all valid 8-32 digit numeric Meta Pixel IDs.
 */
export function extractPixelIdsFromInput(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== "string") return [];

  const extracted = new Set<string>();

  // 1. Look for fbq('init', '1858870678421134') or fbq("init", "1858870678421134")
  const initRegex = /fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,32})['"]/gi;
  let match: RegExpExecArray | null;
  while ((match = initRegex.exec(raw)) !== null) {
    if (match[1]) extracted.add(match[1]);
  }

  // 2. Look for id=1858870678421134 in URLs or noscript img tags
  const idQueryRegex = /[?&]id=(\d{8,32})/gi;
  while ((match = idQueryRegex.exec(raw)) !== null) {
    if (match[1]) extracted.add(match[1]);
  }

  // 3. Look for standalone 8-32 digit numbers
  const standaloneRegex = /\b(\d{8,32})\b/g;
  while ((match = standaloneRegex.exec(raw)) !== null) {
    if (match[1]) extracted.add(match[1]);
  }

  return Array.from(extracted);
}

/**
 * Get in-memory diagnostic logs for recent Meta events
 */
export function getMetaDiagnosticLogs(): DiagnosticEventLog[] {
  return [...diagnosticLogs];
}

/**
 * Add an event to the diagnostic log history
 */

export function logDiagnosticEvent(entry: Omit<DiagnosticEventLog, "id" | "timestamp">) {
  const logItem: DiagnosticEventLog = {
    ...entry,
    id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: new Date().toLocaleTimeString(),
  };
  diagnosticLogs.unshift(logItem);
  if (diagnosticLogs.length > MAX_DIAGNOSTIC_LOGS) {
    diagnosticLogs.pop();
  }
  // Dispatch custom DOM event so admin UI can update dynamically if listening
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("meta_diagnostic_event", { detail: logItem }));
  }
}

// Helper to generate UUID
function generateUUID() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16),
  );
}

export interface MetaEventOptions {
  eventName: string;
  eventId?: string;
  payload?: Record<string, unknown>;
  userData?: {
    em?: string;
    ph?: string;
    fn?: string;
    ln?: string;
    ct?: string;
    st?: string;
    country?: string;
    zp?: string;
  };
}

/**
 * Centralized function to dispatch Meta Pixel (browser) and CAPI (server) events
 * with matching event_id for Meta deduplication.
 */
export async function trackMetaEvent({
  eventName,
  eventId,
  payload = {},
  userData,
}: MetaEventOptions): Promise<{ eventId: string; sent: boolean }> {
  if (typeof window === "undefined") {
    return { eventId: eventId || "", sent: false };
  }

  // 1. Generate or validate deterministic event_id
  const id = eventId || `evt_${Date.now()}_${generateUUID().slice(0, 8)}`;
  const hasConsent = hasClientMarketingConsent();

  if (!hasConsent) {
    logDiagnosticEvent({
      eventName,
      eventId: id,
      browserSent: false,
      serverSent: false,
      deduplicated: false,
      error: "Blocked by marketing consent",
      details: payload,
    });
    return { eventId: id, sent: false };
  }

  // 2. Deduplication & Idempotency for Purchase events
  let purchaseLockKey: string | null = null;
  if (eventName === "Purchase" && (payload.order_id || eventId)) {
    const rawOrderId = String(payload.order_id || eventId).slice(0, 128);
    purchaseLockKey = `tracked_purchase_${rawOrderId}`;
    try {
      if (sessionStorage.getItem(purchaseLockKey) || pendingPurchases.has(purchaseLockKey)) {
        logDiagnosticEvent({
          eventName,
          eventId: id,
          value: Number(payload.value) || 0,
          currency: String(payload.currency || "BDT"),
          browserSent: false,
          serverSent: false,
          deduplicated: true,
          error: "Prevented duplicate Purchase event (Order refresh lock)",
          details: payload,
        });
        return { eventId: id, sent: false };
      }
    } catch {
      if (pendingPurchases.has(purchaseLockKey)) {
        return { eventId: id, sent: false };
      }
    }
    pendingPurchases.add(purchaseLockKey);
  }

  // 3. Fire Browser Meta Pixel Event (window.fbq)
  let browserEventSent = false;
  if (window.fbq) {
    try {
      window.fbq("track", eventName, payload, { eventID: id });
      browserEventSent = true;
    } catch (err) {
      clientLogger.error("metaTracking.browser_pixel_failed", err);
    }
  }

  // 4. Fire Server Conversions API (CAPI) Event
  let serverEventSent = false;
  let serverError: string | undefined;
  const currentUrl = window.location.href;

  if (currentUrl && currentUrl.startsWith("http")) {
    const userAgent = window.navigator.userAgent;
    let fbp: string | undefined;
    let fbc: string | undefined;
    const cookies = document.cookie.split(";");
    for (let i = 0; i < cookies.length; i++) {
      const cookie = cookies[i].trim();
      if (cookie.startsWith("_fbp=")) fbp = cookie.substring(5);
      if (cookie.startsWith("_fbc=")) fbc = cookie.substring(5);
    }

    try {
      const res = await sendCapiEvent({
        data: {
          eventName: eventName as any,
          eventId: id,
          eventSourceUrl: currentUrl,
          userAgent,
          fbp,
          fbc,
          customData: payload as any,
          userData: userData as any,
        },
      });
      serverEventSent = res?.success === true;
      if (!res?.success) {
        serverError = (res as any)?.reason || (res as any)?.error || "CAPI event failed";
      }
    } catch (err) {
      clientLogger.error("metaTracking.capi_failed", err);
      serverError = err instanceof Error ? err.message : String(err);
    }
  }

  // 5. Release / set purchase lock
  if (purchaseLockKey) {
    pendingPurchases.delete(purchaseLockKey);
    if (browserEventSent || serverEventSent) {
      try {
        sessionStorage.setItem(purchaseLockKey, "true");
      } catch {
        // Session storage error ignored
      }
    }
  }

  // 6. Record diagnostic entry
  logDiagnosticEvent({
    eventName,
    eventId: id,
    value: typeof payload.value === "number" ? payload.value : undefined,
    currency: typeof payload.currency === "string" ? payload.currency : "BDT",
    browserSent: browserEventSent,
    serverSent: serverEventSent,
    deduplicated: browserEventSent && serverEventSent,
    error: serverError,
    details: payload,
  });

  return { eventId: id, sent: browserEventSent || serverEventSent };
}

/* Helper Standard Ecommerce Event Methods */

export function trackMetaPageView(url?: string) {
  return trackMetaEvent({
    eventName: "PageView",
    eventId: `pv_${Date.now()}`,
    payload: url ? { page_url: url } : {},
  });
}

export function trackMetaViewContent(data: {
  productId: string;
  productName: string;
  price: number;
  category?: string;
  currency?: string;
}) {
  return trackMetaEvent({
    eventName: "ViewContent",
    eventId: `view_${data.productId}`,
    payload: {
      content_ids: [data.productId],
      contents: [{ id: data.productId, quantity: 1, item_price: data.price }],
      content_name: data.productName,
      content_category: data.category || "General",
      content_type: "product",
      value: data.price,
      currency: data.currency || "BDT",
    },
  });
}

export function trackMetaAddToCart(data: {
  productId: string;
  productName: string;
  price: number;
  quantity: number;
  currency?: string;
}) {
  const totalValue = data.price * data.quantity;
  return trackMetaEvent({
    eventName: "AddToCart",
    eventId: `cart_${data.productId}_${Date.now()}`,
    payload: {
      content_ids: [data.productId],
      contents: [{ id: data.productId, quantity: data.quantity, item_price: data.price }],
      content_name: data.productName,
      content_type: "product",
      value: totalValue,
      currency: data.currency || "BDT",
    },
  });
}

export function trackMetaInitiateCheckout(data: {
  items: Array<{ id: string; quantity: number; price?: number }>;
  totalValue: number;
  currency?: string;
}) {
  const totalQuantity = data.items.reduce((acc, i) => acc + i.quantity, 0);
  return trackMetaEvent({
    eventName: "InitiateCheckout",
    eventId: `ic_${Date.now()}`,
    payload: {
      content_type: "product",
      content_ids: data.items.map((i) => i.id),
      contents: data.items.map((i) => ({ id: i.id, quantity: i.quantity })),
      num_items: totalQuantity,
      value: data.totalValue,
      currency: data.currency || "BDT",
    },
  });
}

export function trackMetaPurchase(data: {
  orderId: string;
  totalAmount: number;
  currency?: string;
  items: Array<{ id: string; quantity: number; price?: number }>;
  userData?: {
    em?: string;
    ph?: string;
    fn?: string;
    ln?: string;
  };
}) {
  const totalQuantity = data.items.reduce((acc, i) => acc + i.quantity, 0);
  const deterministicEventId = `purchase_${data.orderId}`;

  return trackMetaEvent({
    eventName: "Purchase",
    eventId: deterministicEventId,
    userData: data.userData,
    payload: {
      content_type: "product",
      order_id: data.orderId,
      value: data.totalAmount,
      currency: data.currency || "BDT",
      content_ids: data.items.map((i) => i.id),
      contents: data.items.map((i) => ({ id: i.id, quantity: i.quantity })),
      num_items: totalQuantity,
    },
  });
}

export function trackMetaLead(data: {
  email?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
}) {
  return trackMetaEvent({
    eventName: "Lead",
    eventId: `lead_${Date.now()}`,
    userData: {
      em: data.email,
      fn: data.firstName,
      ln: data.lastName,
      ph: data.phone,
    },
  });
}

export function trackMetaSearch(searchQuery: string) {
  return trackMetaEvent({
    eventName: "Search",
    eventId: `search_${Date.now()}`,
    payload: {
      search_string: searchQuery,
    },
  });
}
