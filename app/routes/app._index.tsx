import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useSubmit, useNavigation } from "react-router";
import {
  AppProvider,
  Page,
  Layout,
  Card,
  TextField,
  Select,
  BlockStack,
  InlineStack,
  Text,
  DataTable,
  Banner,
  Button,
  FormLayout,
  Box
} from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";
import "@shopify/polaris/build/esm/styles.css";
import { authenticate } from "../shopify.server";
import { supabase } from "../supabase.server";
import { sendWhatsAppNDR } from "../whatsapp.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const { data: store } = await supabase
    .from("stores")
    .select("*")
    .eq("shop_domain", shop)
    .maybeSingle();

  const { data: rules } = await supabase
    .from("courier_rules")
    .select("*")
    .eq("shop_domain", shop)
    .order("created_at", { ascending: false });

  const { data: shipments } = await supabase
    .from("shipments")
    .select("*")
    .eq("shop_domain", shop)
    .order("created_at", { ascending: false })
    .limit(10);

  return { 
    shop, 
    storeSettings: store || null, 
    rules: rules || [],
    shipments: shipments || [] 
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  try {
    const { session } = await authenticate.admin(request);
    const shop = session.shop;
    const formData = await request.formData();
    const intent = formData.get("intent");

    if (intent === "save_settings") {
      const whatsappApiKey = String(formData.get("whatsappApiKey") || "");
      const whatsappPhoneId = String(formData.get("whatsappPhoneId") || "");
      const leopardsApiKey = String(formData.get("leopardsApiKey") || "");
      const leopardsApiPassword = String(formData.get("leopardsApiPassword") || "");

      await supabase.from("stores").upsert({
        shop_domain: shop,
        whatsapp_api_key: whatsappApiKey,
        whatsapp_phone_number_id: whatsappPhoneId,
        leopards_api_key: leopardsApiKey,
        leopards_api_password: leopardsApiPassword,
      });
    }

    if (intent === "add_rule") {
      const conditionValue = Number(formData.get("conditionValue") || 0);
      const assignedCourier = String(formData.get("assignedCourier") || "leopards_overland");

      await supabase.from("courier_rules").insert({
        shop_domain: shop,
        condition_type: "weight_greater_than_kg",
        condition_value: conditionValue,
        assigned_courier: assignedCourier,
        priority_level: 1,
      });
    }

    if (intent === "trigger_ndr") {
      const orderNumber = String(formData.get("orderNumber") || "");
      const customerName = String(formData.get("customerName") || "");
      const customerPhone = String(formData.get("customerPhone") || "");
      const courierName = String(formData.get("courierName") || "");

      await sendWhatsAppNDR({
        shopDomain: shop,
        orderNumber,
        customerName,
        customerPhone,
        courierName
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Critical Backend Error:", err);
    return new Response(JSON.stringify({ error: "Server Error" }), { status: 500 });
  }
};

export default function Index() {
  const { shop, storeSettings, rules, shipments } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state !== "idle";

  const [apiKey, setApiKey] = useState(storeSettings?.whatsapp_api_key || "");
  const [phoneId, setPhoneId] = useState(storeSettings?.whatsapp_phone_number_id || "");
  const [leopardsKey, setLeopardsKey] = useState(storeSettings?.leopards_api_key || "");
  const [leopardsPassword, setLeopardsPassword] = useState(storeSettings?.leopards_api_password || "");
  
  const [weightValue, setWeightValue] = useState("1.0");
  const [selectedCourier, setSelectedCourier] = useState("leopards_overland");

  const handleAddRule = () => {
    submit(
      { intent: "add_rule", conditionValue: weightValue, assignedCourier: selectedCourier },
      { method: "POST" }
    );
  };

  const handleSaveSettings = () => {
    submit(
      { 
        intent: "save_settings", 
        whatsappApiKey: apiKey, 
        whatsappPhoneId: phoneId,
        leopardsApiKey: leopardsKey,
        leopardsApiPassword: leopardsPassword
      },
      { method: "POST" }
    );
  };

  const handleTriggerNDR = (shipment: any) => {
    submit(
      { 
        intent: "trigger_ndr", 
        orderNumber: shipment.order_number,
        customerName: shipment.customer_name,
        customerPhone: shipment.customer_phone,
        courierName: shipment.assigned_courier
      },
      { method: "POST" }
    );
  };

  const courierOptions = [
    { label: "Leopards Overland", value: "leopards_overland" },
    { label: "Trax Logistics", value: "trax_logistics" },
    { label: "PostEx Expedited", value: "postex_expedited" },
    { label: "Call Courier", value: "call_courier" },
  ];

  const ruleRows = rules.map((r: any) => [
    `Weight > ${r.condition_value} kg`,
    (r.assigned_courier || "").replace(/_/g, " ").toUpperCase(),
    String(r.priority_level ?? 1),
  ]);

  const shipmentRows = shipments.map((s: any) => [
    s.order_number,
    `${s.weight_kg} kg`,
    (s.assigned_courier || "").replace(/_/g, " ").toUpperCase(),
    s.tracking_number,
    s.status.toUpperCase(),
    <InlineStack gap="200" wrap={false}>
      <Button url={`/awb/${s.id}`} external size="micro">Print</Button>
      <Button onClick={() => handleTriggerNDR(s)} size="micro" tone="critical">Audit NDR</Button>
    </InlineStack>
  ]);

  return (
    <AppProvider i18n={enTranslations}>
      <Page 
        title="Fulfillment Engine & NDR Auditor" 
        subtitle="Automate your shipping routing and customer communications"
      >
        <BlockStack gap="500">
          <Banner title="Live Store Connected" tone="success">
            <p>Configured for <strong>{shop}</strong>. All webhooks and dynamic routing rules are actively monitoring your store.</p>
          </Banner>

          <Layout>
            <Layout.Section>
              <Card padding="400">
                <BlockStack gap="400">
                  <BlockStack gap="200">
                    <Text as="h2" variant="headingLg">Dynamic Routing Rule Builder</Text>
                    <Text as="p" tone="subdued">Automatically assign incoming orders to specific couriers based on parcel weight.</Text>
                  </BlockStack>
                  
                  <Box paddingBlockStart="200" paddingBlockEnd="200">
                    <FormLayout>
                      <FormLayout.Group>
                        <TextField
                          label="If parcel weight exceeds (kg)"
                          type="number"
                          value={weightValue}
                          onChange={(val: string) => setWeightValue(val)}
                          autoComplete="off"
                        />
                        <Select
                          label="Assign to Courier"
                          options={courierOptions}
                          value={selectedCourier}
                          onChange={(val: string) => setSelectedCourier(val)}
                        />
                      </FormLayout.Group>
                    </FormLayout>
                  </Box>

                  <InlineStack align="start">
                    <Button variant="primary" onClick={handleAddRule} loading={isSubmitting}>
                      Add Routing Rule
                    </Button>
                  </InlineStack>
                </BlockStack>
              </Card>

              <div style={{ marginTop: "1rem" }}>
                <Card padding="400">
                  <BlockStack gap="400">
                    <Text as="h2" variant="headingLg">Active Routing Rules</Text>
                    {rules.length === 0 ? (
                      <Box padding="400">
                        <Text as="p" tone="subdued" alignment="center">
                          No routing rules configured yet. Add your first rule above.
                        </Text>
                      </Box>
                    ) : (
                      <DataTable
                        columnContentTypes={["text", "text", "numeric"]}
                        headings={["Condition", "Courier Target", "Priority"]}
                        rows={ruleRows}
                      />
                    )}
                  </BlockStack>
                </Card>
              </div>
            </Layout.Section>

            <Layout.Section variant="oneThird">
              <BlockStack gap="400">
                <Card padding="400">
                  <BlockStack gap="400">
                    <BlockStack gap="200">
                      <Text as="h2" variant="headingLg">WhatsApp API</Text>
                      <Text as="p" tone="subdued">Connect your Meta App to automate Non-Delivery Reports.</Text>
                    </BlockStack>
                    
                    <FormLayout>
                      <TextField
                        label="Meta WhatsApp API Key"
                        type="password"
                        value={apiKey}
                        onChange={(val: string) => setApiKey(val)}
                        autoComplete="off"
                      />
                      <TextField
                        label="Phone Number ID"
                        value={phoneId}
                        onChange={(val: string) => setPhoneId(val)}
                        autoComplete="off"
                      />
                      <Button variant="primary" onClick={handleSaveSettings} loading={isSubmitting}>
  Save WhatsApp Keys
</Button>
                    </FormLayout>
                  </BlockStack>
                </Card>

                <Card padding="400">
                  <BlockStack gap="400">
                    <BlockStack gap="200">
                      <Text as="h2" variant="headingLg">Leopards API</Text>
                      <Text as="p" tone="subdued">Live tracking generation for Leopards Courier.</Text>
                    </BlockStack>
                    
                    <FormLayout>
                      <TextField
                        label="API Key"
                        type="password"
                        value={leopardsKey}
                        onChange={(val: string) => setLeopardsKey(val)}
                        autoComplete="off"
                      />
                      <TextField
                        label="API Password"
                        type="password"
                        value={leopardsPassword}
                        onChange={(val: string) => setLeopardsPassword(val)}
                        autoComplete="off"
                      />
                      <Button variant="primary" onClick={handleSaveSettings} loading={isSubmitting}>
                        Save All Credentials
                      </Button>
                    </FormLayout>
                  </BlockStack>
                </Card>
              </BlockStack>
            </Layout.Section>
          </Layout>

          <Card padding="400">
            <BlockStack gap="400">
              <Text as="h2" variant="headingLg">Live Shipments Dispatcher</Text>
              {shipments.length === 0 ? (
                <Box padding="400">
                  <Text as="p" tone="subdued" alignment="center">
                    Waiting for incoming Shopify orders...
                  </Text>
                </Box>
              ) : (
                <DataTable
                  columnContentTypes={["text", "text", "text", "text", "text", "text"]}
                  headings={["Order", "Weight", "Courier", "Tracking", "Status", "Action"]}
                  rows={shipmentRows}
                />
              )}
            </BlockStack>
          </Card>
          
        </BlockStack>
      </Page>
    </AppProvider>
  );
}