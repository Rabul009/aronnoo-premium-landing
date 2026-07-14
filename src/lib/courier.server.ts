import { createServerFn } from "@tanstack/react-start";

// Hardcoded fallback credentials — ensures the function works regardless
// of whether InsForge injects secrets into process.env or not.
const FALLBACK_API_KEY = "***REDACTED***";
const FALLBACK_SECRET_KEY = "***REDACTED***";

// Official Steadfast API endpoint (packzy.com also works as alias)
const STEADFAST_API_URL = "https://portal.packzy.com/api/v1/create_order";

export const createCourierConsignment = createServerFn({ method: "POST" })
  .validator(
    (d: {
      invoice: string;
      shippingAddress: string;
      codAmount: number;
    }) => d,
  )
  .handler(async ({ data }) => {
    // 1. Resolve API credentials with fallback chain
    let apiKey = process.env.STEADFAST_API_KEY;
    let secretKey = process.env.STEADFAST_SECRET_KEY;

    if (!apiKey || !secretKey) {
      try {
        const dotenv = await import("dotenv");
        dotenv.config();
        apiKey = process.env.STEADFAST_API_KEY;
        secretKey = process.env.STEADFAST_SECRET_KEY;
      } catch (e) {
        // dotenv not available in production — expected
      }
    }

    // Final fallback to hardcoded keys
    if (!apiKey) apiKey = FALLBACK_API_KEY;
    if (!secretKey) secretKey = FALLBACK_SECRET_KEY;

    console.log("[Courier] Creating consignment for invoice:", data.invoice);
    console.log("[Courier] API Key available:", !!apiKey, "Secret Key available:", !!secretKey);

    // 2. Parse shipping address — handle BOTH old and new formats
    //
    // NEW format (from checkout.tsx): "Name: John\nPhone: 017...\nAddress: Dhaka\nNote: test"
    // OLD format (legacy orders):    "rabbul\nmohammodpur dhaka\nPhone: 017...\nNote: "
    //
    const addr = data.shippingAddress;
    const nameMatch = addr.match(/Name:\s*(.*)/);
    const phoneMatch = addr.match(/Phone:\s*(.*)/);
    const addressMatch = addr.match(/Address:\s*([\s\S]*?)(?=\nPhone:|\nNote:|\nName:|$)/);
    const noteMatch = addr.match(/Note:\s*(.*)/);

    let recipientName: string;
    let recipientPhone: string;
    let recipientAddress: string;
    let note: string;

    if (nameMatch) {
      // NEW format — structured with prefixes
      recipientName = nameMatch[1].trim();
      recipientPhone = phoneMatch ? phoneMatch[1].trim() : "";
      recipientAddress = addressMatch ? addressMatch[1].trim() : "";
      note = noteMatch ? noteMatch[1].trim() : "";
    } else {
      // OLD format — first line is name, second line is address, then Phone:/Note:
      const lines = addr.split("\n").map((l: string) => l.trim()).filter(Boolean);
      recipientName = "N/A";
      recipientPhone = "";
      const addressParts: string[] = [];

      for (const line of lines) {
        if (line.startsWith("Phone:")) {
          recipientPhone = line.replace("Phone:", "").trim();
        } else if (line.startsWith("Note:")) {
          note = line.replace("Note:", "").trim();
        } else if (recipientName === "N/A") {
          recipientName = line;
        } else {
          addressParts.push(line);
        }
      }
      recipientAddress = addressParts.join(", ") || addr;
      note = note! || "";
    }

    // 3. Validate phone — Steadfast requires 11-digit BD number
    let cleanPhone = recipientPhone.replace(/[\s\-\(\)\+]/g, "");
    // Handle +880 prefix → convert to 0-prefix (e.g. +8801710... → 01710...)
    if (cleanPhone.startsWith("880") && cleanPhone.length === 13) {
      cleanPhone = "0" + cleanPhone.substring(3);
    }
    // Ensure exactly 11 digits
    if (!/^0\d{10}$/.test(cleanPhone)) {
      console.warn("[Courier] Phone number may be invalid:", cleanPhone, "original:", recipientPhone);
    }

    const payload = {
      invoice: data.invoice,
      recipient_name: (recipientName || "Customer").substring(0, 100),
      recipient_phone: cleanPhone || recipientPhone,
      recipient_address: (recipientAddress || "N/A").substring(0, 250),
      cod_amount: Math.max(0, data.codAmount),
      note: note || "",
    };

    console.log("[Courier] Payload:", JSON.stringify(payload));

    // 4. Call Steadfast API
    try {
      const response = await fetch(STEADFAST_API_URL, {
        method: "POST",
        headers: {
          "Api-Key": apiKey,
          "Secret-Key": secretKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();
      console.log("[Courier] API Response:", JSON.stringify(result));

      if (result.status === 200 && result.consignment) {
        return {
          success: true,
          tracking_code: result.consignment.tracking_code,
          consignment_id: result.consignment.consignment_id,
        };
      } else {
        console.error("[Courier] API Error:", result);
        return { success: false, error: result?.message || "Failed to create consignment." };
      }
    } catch (err: any) {
      console.error("[Courier] Request Failed:", err);
      return { success: false, error: err?.message || "Network error while calling Courier API." };
    }
  });
