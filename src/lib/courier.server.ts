import { getOptionalServerEnv, requireServerEnv } from "./env.server";

const DEFAULT_STEADFAST_API_BASE_URL = "https://portal.steadfast.com.bd/api/v1";

export type CourierPayload = {
  invoice: string;
  shippingAddress: string;
  codAmount: number;
};

export class CourierError extends Error {
  readonly ambiguous: boolean;

  constructor(message: string, ambiguous = false) {
    super(message);
    this.name = "CourierError";
    this.ambiguous = ambiguous;
  }
}

export type CourierDeliveryState =
  "pending" | "shipped" | "delivered" | "cancelled" | "returned" | "unknown";

export type CourierLookupResult = {
  found: boolean;
  trackingCode: string | null;
  consignmentId: string | null;
  providerStatus: string | null;
  state: CourierDeliveryState;
};

type ParsedAddress = {
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  note: string;
};

export function normalizeBangladeshPhone(phone: string) {
  let cleanPhone = phone.replace(/[\s\-()+]/g, "");
  if (cleanPhone.startsWith("880") && cleanPhone.length === 13) {
    cleanPhone = `0${cleanPhone.substring(3)}`;
  }
  return cleanPhone;
}

export function parseShippingAddress(shippingAddress: string): ParsedAddress {
  const address = shippingAddress || "";
  const readLine = (label: "Name" | "Phone" | "Note") =>
    address.match(new RegExp(`(?:^|\\r?\\n)${label}:[ \\t]*([^\\r\\n]*)`, "i"))?.[1].trim() || "";
  const name = readLine("Name");
  const phone = readLine("Phone");
  const noteValue = readLine("Note");
  const addressMatch = address.match(
    /(?:^|\r?\n)Address:[ \t]*([\s\S]*?)(?=\r?\n(?:Phone|Note|Name):|$)/i,
  );

  if (/(?:^|\r?\n)Name:/i.test(address)) {
    return {
      recipientName: name,
      recipientPhone: phone,
      recipientAddress: addressMatch ? addressMatch[1].trim() : "",
      note: noteValue,
    };
  }

  const lines = address
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  let recipientName = "Customer";
  let recipientPhone = "";
  let note = "";
  const addressParts: string[] = [];

  for (const line of lines) {
    if (line.startsWith("Phone:")) {
      recipientPhone = line.replace("Phone:", "").trim();
    } else if (line.startsWith("Note:")) {
      note = line.replace("Note:", "").trim();
    } else if (recipientName === "Customer") {
      recipientName = line;
    } else {
      addressParts.push(line);
    }
  }

  return {
    recipientName,
    recipientPhone,
    recipientAddress: addressParts.join(", ") || address,
    note,
  };
}

export function mapDeliveryState(value: unknown): CourierDeliveryState {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (["delivered", "partial_delivered", "partially_delivered"].includes(normalized)) {
    return "delivered";
  }
  if (["returned", "return_received", "returned_to_merchant"].includes(normalized)) {
    return "returned";
  }
  if (["cancelled", "canceled", "partial_cancelled", "partially_cancelled"].includes(normalized)) {
    return "cancelled";
  }
  if (
    ["pending", "in_review", "pickup_requested", "picked_up", "assigned", "in_transit"].includes(
      normalized,
    )
  ) {
    return normalized === "pending" || normalized === "in_review" ? "pending" : "shipped";
  }
  return "unknown";
}

async function getCourierConfig() {
  const apiKey = await requireServerEnv("STEADFAST_API_KEY");
  const secretKey = await requireServerEnv("STEADFAST_SECRET_KEY");
  const configuredBaseUrl = await getOptionalServerEnv("STEADFAST_API_BASE_URL");
  const baseUrl = (configuredBaseUrl || DEFAULT_STEADFAST_API_BASE_URL).replace(/\/+$/, "");
  if (!baseUrl.startsWith("https://")) {
    throw new CourierError("Courier API must use HTTPS.");
  }
  return { apiKey, secretKey, baseUrl };
}

async function courierFetch(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new CourierError("Courier request timed out; reconciliation is required.", true);
    }
    throw new CourierError(
      "Courier service is currently unavailable; reconciliation is required.",
      true,
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function lookupSteadfastConsignmentByInvoice(
  invoice: string,
): Promise<CourierLookupResult> {
  const { apiKey, secretKey, baseUrl } = await getCourierConfig();
  const response = await courierFetch(
    `${baseUrl}/status_by_invoice/${encodeURIComponent(invoice)}`,
    {
      method: "GET",
      headers: { "Api-Key": apiKey, "Secret-Key": secretKey, Accept: "application/json" },
    },
  );
  const result = (await response.json().catch(() => ({}))) as {
    status?: number;
    message?: string;
    delivery_status?: string;
    tracking_code?: string;
    consignment_id?: string | number;
    consignment?: {
      delivery_status?: string;
      tracking_code?: string;
      consignment_id?: string | number;
    };
  };
  if (response.status === 404 || result.status === 404) {
    return {
      found: false,
      trackingCode: null,
      consignmentId: null,
      providerStatus: null,
      state: "unknown",
    };
  }
  if (!response.ok || (result.status && result.status >= 400)) {
    throw new CourierError(
      result.message || "Courier lookup could not be completed; reconciliation is required.",
      response.status === 429 || response.status >= 500,
    );
  }
  const providerStatus = result.delivery_status || result.consignment?.delivery_status || null;
  const trackingCode = result.tracking_code || result.consignment?.tracking_code || null;
  const consignmentId = result.consignment_id || result.consignment?.consignment_id || null;
  return {
    found: Boolean(trackingCode || consignmentId || providerStatus),
    trackingCode,
    consignmentId: consignmentId == null ? null : String(consignmentId),
    providerStatus,
    state: mapDeliveryState(providerStatus),
  };
}

export async function createSteadfastConsignment(data: CourierPayload) {
  const { apiKey, secretKey, baseUrl } = await getCourierConfig();

  const parsed = parseShippingAddress(data.shippingAddress);
  const cleanPhone = normalizeBangladeshPhone(parsed.recipientPhone);

  if (!/^01[3-9]\d{8}$/.test(cleanPhone)) {
    throw new CourierError("Courier phone number must be a valid Bangladesh mobile number.");
  }

  const payload = {
    invoice: data.invoice,
    recipient_name: (parsed.recipientName || "Customer").slice(0, 100),
    recipient_phone: cleanPhone,
    recipient_address: (parsed.recipientAddress || "N/A").slice(0, 250),
    cod_amount: Math.max(0, Number(data.codAmount) || 0),
    note: parsed.note.slice(0, 250),
  };

  const response = await courierFetch(`${baseUrl}/create_order`, {
    method: "POST",
    headers: {
      "Api-Key": apiKey,
      "Secret-Key": secretKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const result = (await response.json().catch(() => ({}))) as {
    status?: number;
    message?: string;
    consignment?: {
      tracking_code?: string;
      consignment_id?: string | number;
    };
  };

  if (!response.ok || result.status !== 200 || !result.consignment?.tracking_code) {
    const ambiguous = response.status === 429 || response.status >= 500;
    throw new CourierError(
      result.message ||
        (ambiguous
          ? "Courier response was ambiguous; reconciliation is required."
          : "Failed to create courier consignment."),
      ambiguous,
    );
  }

  return {
    tracking_code: result.consignment.tracking_code,
    consignment_id: result.consignment.consignment_id,
  };
}
