import { createServerFn } from "@tanstack/react-start";

export const createCourierConsignment = createServerFn({ method: "POST" })
  .validator(
    (d: {
      invoice: string;
      shippingAddress: string;
      codAmount: number;
    }) => d,
  )
  .handler(async ({ data }) => {
    let apiKey = process.env.STEADFAST_API_KEY;
    let secretKey = process.env.STEADFAST_SECRET_KEY;

    if (!apiKey || !secretKey) {
      try {
        const dotenv = await import("dotenv");
        dotenv.config();
        apiKey = process.env.STEADFAST_API_KEY;
        secretKey = process.env.STEADFAST_SECRET_KEY;
      } catch (e) {
        // Ignored
      }
    }

    if (!apiKey || !secretKey) {
      throw new Error("Steadfast Courier API credentials are not configured.");
    }

    // Parse shipping address
    // Format is assumed to be: "Name: John Doe\nPhone: 01700000000\nAddress: Dhaka\nNote: test"
    const nameMatch = data.shippingAddress.match(/Name:\s*(.*)/);
    const phoneMatch = data.shippingAddress.match(/Phone:\s*(.*)/);
    const addressMatch = data.shippingAddress.match(/Address:\s*(.*)/);
    const noteMatch = data.shippingAddress.match(/Note:\s*(.*)/);

    const recipientName = nameMatch ? nameMatch[1].trim() : "N/A";
    const recipientPhone = phoneMatch ? phoneMatch[1].trim() : "";
    const recipientAddress = addressMatch ? addressMatch[1].trim() : data.shippingAddress;
    const note = noteMatch ? noteMatch[1].trim() : "";

    const payload = {
      invoice: data.invoice,
      recipient_name: recipientName.substring(0, 100),
      recipient_phone: recipientPhone,
      recipient_address: recipientAddress.substring(0, 250),
      cod_amount: Math.max(0, data.codAmount),
      note: note,
    };

    try {
      const response = await fetch("https://portal.packzy.com/api/v1/create_order", {
        method: "POST",
        headers: {
          "Api-Key": apiKey,
          "Secret-Key": secretKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (result.status === 200 && result.consignment) {
        return {
          success: true,
          tracking_code: result.consignment.tracking_code,
          consignment_id: result.consignment.consignment_id,
        };
      } else {
        console.error("Steadfast API Error:", result);
        return { success: false, error: result?.message || "Failed to create consignment." };
      }
    } catch (err: any) {
      console.error("Steadfast API Request Failed:", err);
      return { success: false, error: err?.message || "Network error while calling Courier API." };
    }
  });
