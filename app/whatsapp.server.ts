import { supabase } from "./supabase.server";

interface SendNDRMessageProps {
  shopDomain: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  courierName: string;
}

export async function sendWhatsAppNDR({
  shopDomain,
  orderNumber,
  customerName,
  customerPhone,
  courierName
}: SendNDRMessageProps) {
  
  // 1. Retrieve the store's Meta API credentials
  const { data: store } = await supabase
    .from("stores")
    .select("whatsapp_api_key, whatsapp_phone_number_id")
    .eq("shop_domain", shopDomain)
    .single();

  if (!store?.whatsapp_api_key || !store?.whatsapp_phone_number_id) {
    console.error(`❌ [WhatsApp] Missing Meta credentials for ${shopDomain}`);
    return { success: false, error: "Missing Credentials" };
  }

  // Ensure phone number is in international format without the '+' 
  // (Assuming Pakistani numbers for this logic: 0300... -> 92300...)
  let formattedPhone = customerPhone.replace(/\D/g, "");
  if (formattedPhone.startsWith("0")) {
    formattedPhone = "92" + formattedPhone.substring(1);
  }

  const endpoint = `https://graph.facebook.com/v19.0/${store.whatsapp_phone_number_id}/messages`;

  try {
    // 2. Dispatch the Meta Cloud API Request
    // Note: To use interactive buttons, you must use a pre-approved Meta Template in production.
    // For development, we are sending a standard text message.
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${store.whatsapp_api_key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: formattedPhone,
        type: "text",
        text: {
          preview_url: false,
          body: `Hi ${customerName},\n\nYour order ${orderNumber} was just marked as "Delivery Failed" by ${courierName}. \n\nDid the rider attempt to deliver this parcel to you today?\n\nPlease reply with YES or NO so we can assist you.`
        }
      }),
    });

    const result = await response.json();

    if (result.error) {
       console.error("❌ [WhatsApp API Error]", result.error);
       return { success: false, error: result.error.message };
    }

    console.log(`✅ [WhatsApp] NDR Audit sent to ${formattedPhone} for Order ${orderNumber}`);
    
    // 3. Log the audit in the database
    await supabase.from("shipments")
      .update({ status: "ndr_audit_sent" })
      .eq("order_number", orderNumber)
      .eq("shop_domain", shopDomain);

    return { success: true, data: result };

  } catch (error) {
    console.error("❌ [WhatsApp Exception]", error);
    return { success: false, error: "Network Failure" };
  }
}