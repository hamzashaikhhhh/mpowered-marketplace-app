import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { supabase } from "../supabase.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload } = await authenticate.webhook(request);
  console.log(`🚀 [WEBHOOK] Received ${topic} for ${shop}`);

  if (topic === "ORDERS_CREATE") {
    try {
      const weightKg = (payload.total_weight || 0) / 1000;
      const orderId = String(payload.id);
      const orderNumber = payload.name;
      const customerName = `${payload.customer?.first_name || ''} ${payload.customer?.last_name || ''}`.trim();
      const customerPhone = payload.customer?.phone || payload.phone || "00000000000";
      const customerAddress = payload.shipping_address?.address1 || "No Address Provided";
      const customerCity = payload.shipping_address?.city || "Karachi";
      const orderValue = payload.current_total_price || "0";

      // 1. Fetch routing rules AND store credentials
      const { data: storeInfo } = await supabase
        .from("stores")
        .select("*")
        .eq("shop_domain", shop)
        .single();

      const { data: rules } = await supabase
        .from("courier_rules")
        .select("*")
        .eq("shop_domain", shop)
        .order("priority_level", { ascending: true });

      // 2. Routing Logic
      let assignedCourier = "leopards_overland";
      if (rules && rules.length > 0) {
        const matchedRule = rules.find((r: any) => weightKg > r.condition_value);
        assignedCourier = matchedRule ? matchedRule.assigned_courier : rules[0].assigned_courier;
      }

      let trackingNumber = "PENDING";
      let bookingStatus = "failed_to_book";

      // 3. The Leopards API Integration
      if (assignedCourier === "leopards_overland" && storeInfo?.leopards_api_key && storeInfo?.leopards_api_password) {
        console.log(`📦 Booking order ${orderNumber} with Leopards...`);
        
        try {
          // Note: This is the standard Leopards API endpoint structure. 
          // You may need to adjust the exact URL and payload based on your specific Leopards account type.
          const leopardsResponse = await fetch("https://track.leopardscourier.com/api/bookPacket/format/json/", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              api_key: storeInfo.leopards_api_key,
              api_password: storeInfo.leopards_api_password,
              booked_packet_weight: weightKg || 1, // Leopards usually requires at least 1kg
              booked_packet_no_piece: 1,
              booked_packet_collect_amount: orderValue,
              booked_packet_order_id: orderNumber,
              consignee_name: customerName,
              consignee_email: payload.email || "",
              consignee_address: customerAddress,
              consignee_phone: customerPhone,
              destination_city: customerCity,
              shipment_name_eng: "E-Commerce Goods",
            }),
          });

          const leopardsData = await leopardsResponse.json();

          // Check if Leopards accepted it
          if (leopardsData.status === 1 || leopardsData.track_number) {
             trackingNumber = leopardsData.track_number;
             bookingStatus = "label_generated";
             console.log(`✅ Leopards Booking Success: ${trackingNumber}`);
          } else {
             console.error("❌ Leopards Booking Failed:", leopardsData.error);
          }
        } catch (apiError) {
          console.error("❌ Leopards API Connection Error:", apiError);
        }
      } else {
        // Fallback for other couriers that aren't built yet
        trackingNumber = `TRK-${Math.floor(Math.random() * 10000000)}`;
        bookingStatus = "label_generated";
      }

      // 4. Save to Database
      const { error } = await supabase.from("shipments").insert({
        shop_domain: shop,
        order_id: orderId,
        order_number: orderNumber,
        customer_name: customerName,
        customer_phone: customerPhone,
        weight_kg: weightKg,
        assigned_courier: assignedCourier,
        tracking_number: trackingNumber,
        status: bookingStatus
      });

      if (error) console.error("❌ [WEBHOOK ERROR] DB insert failed:", error);

    } catch (err) {
      console.error("❌ [WEBHOOK EXCEPTION]", err);
    }
  }

  return new Response("OK", { status: 200 });
};