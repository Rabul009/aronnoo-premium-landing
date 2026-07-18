import { requireServerEnv } from "./env.server";

const STEADFAST_API_URL = "https://portal.packzy.com/api/v1/create_order";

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
  const nameMatch = address.match(/Name:\s*(.*)/);
  const phoneMatch = address.match(/Phone:\s*(.*)/);
  const addressMatch = address.match(/Address:\s*([\s\S]*?)(?=\nPhone:|\nNote:|\nName:|$)/);
  const noteMatch = address.match(/Note:\s*(.*)/);

  if (nameMatch) {
    return {
      recipientName: nameMatch[1].trim(),
      recipientPhone: phoneMatch ? phoneMatch[1].trim() : "",
      recipientAddress: addressMatch ? addressMatch[1].trim() : "",
      note: noteMatch ? noteMatch[1].trim() : "",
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

export async function createSteadfastConsignment(data: CourierPayload) {
  const apiKey = await requireServerEnv("STEADFAST_API_KEY");
  const secretKey = await requireServerEnv("STEADFAST_SECRET_KEY");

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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  let response: Response;
  try {
    response = await fetch(STEADFAST_API_URL, {
      method: "POST",
      headers: {
        "Api-Key": apiKey,
        "Secret-Key": secretKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new CourierError("Courier request timed out; reconciliation is required.", true);
    }
    throw new CourierError("Courier service is currently unavailable; reconciliation is required.", true);
  } finally {
    clearTimeout(timeout);
  }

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
