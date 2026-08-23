import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useSubmit, useNavigation, useActionData } from "react-router";
import {
  Page,
  Card,
  Text,
  BlockStack,
  TextField,
  Button,
  Banner,
  Divider,
  Tabs,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  
  // Load existing settings from the database
  const settings = await prisma.courierSettings.findUnique({
    where: { shop: session.shop },
  });

  return { settings };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  
  const data = {
    leopardsApiKey: String(formData.get("leopardsApiKey") || ""),
    leopardsApiPassword: String(formData.get("leopardsApiPassword") || ""),
    traxApiKey: String(formData.get("traxApiKey") || ""),
    postexToken: String(formData.get("postexToken") || ""),
    callCourierCode: String(formData.get("callCourierCode") || ""),
  };

  // Create or update the settings for this specific Shopify store
  await prisma.courierSettings.upsert({
    where: { shop: session.shop },
    update: data,
    create: {
      shop: session.shop,
      ...data,
    },
  });

  return { success: true };
};

export default function CourierSettings() {
  const { settings } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [selectedTab, setSelectedTab] = useState(0);

  // Initialize form with data from the database
  const [leopardsApiKey, setLeopardsApiKey] = useState(settings?.leopardsApiKey || "");
  const [leopardsApiPassword, setLeopardsApiPassword] = useState(settings?.leopardsApiPassword || "");
  const [traxApiKey, setTraxApiKey] = useState(settings?.traxApiKey || "");
  const [postexToken, setPostexToken] = useState(settings?.postexToken || "");
  const [callCourierCode, setCallCourierCode] = useState(settings?.callCourierCode || "");

  const tabs = [
    { id: "leopards", content: "Leopards" },
    { id: "trax", content: "Trax" },
    { id: "postex", content: "PostEx" },
    { id: "callcourier", content: "Call Courier" },
  ];

  const handleSave = () => {
    const formData = new FormData();
    formData.append("leopardsApiKey", leopardsApiKey);
    formData.append("leopardsApiPassword", leopardsApiPassword);
    formData.append("traxApiKey", traxApiKey);
    formData.append("postexToken", postexToken);
    formData.append("callCourierCode", callCourierCode);
    
    submit(formData, { method: "post" });
  };

  return (
    <Page title="Courier API Integrations">
      <BlockStack gap="500">
        
        {actionData?.success && (
          <Banner title="Settings saved successfully!" tone="success">
            Your courier API credentials have been securely updated.
          </Banner>
        )}

        <Banner tone="info">
          Enter your official merchant API keys provided by your courier account managers to enable automated dispatch booking.
        </Banner>

        <Card>
          <Tabs tabs={tabs} selected={selectedTab} onSelect={setSelectedTab}>
            <BlockStack gap="400">
              {selectedTab === 0 && (
                <BlockStack gap="300">
                  <Text as="h3" variant="headingSm">
                    Leopards Courier Credentials
                  </Text>
                  <TextField
                    label="API Key"
                    value={leopardsApiKey}
                    onChange={setLeopardsApiKey}
                    autoComplete="off"
                  />
                  <TextField
                    label="API Password"
                    type="password"
                    value={leopardsApiPassword}
                    onChange={setLeopardsApiPassword}
                    autoComplete="off"
                  />
                </BlockStack>
              )}

              {selectedTab === 1 && (
                <BlockStack gap="300">
                  <Text as="h3" variant="headingSm">
                    Trax Logistics Credentials
                  </Text>
                  <TextField
                    label="Trax Authorization Token"
                    value={traxApiKey}
                    onChange={setTraxApiKey}
                    autoComplete="off"
                  />
                </BlockStack>
              )}

              {selectedTab === 2 && (
                <BlockStack gap="300">
                  <Text as="h3" variant="headingSm">
                    PostEx Credentials
                  </Text>
                  <TextField
                    label="PostEx Merchant Token"
                    value={postexToken}
                    onChange={setPostexToken}
                    autoComplete="off"
                  />
                </BlockStack>
              )}

              {selectedTab === 3 && (
                <BlockStack gap="300">
                  <Text as="h3" variant="headingSm">
                    Call Courier Credentials
                  </Text>
                  <TextField
                    label="Account / Login Code"
                    value={callCourierCode}
                    onChange={setCallCourierCode}
                    autoComplete="off"
                  />
                </BlockStack>
              )}

              <Divider />
              <Button variant="primary" loading={isSubmitting} onClick={handleSave}>
                Save Courier Settings
              </Button>
            </BlockStack>
          </Tabs>
        </Card>
      </BlockStack>
    </Page>
  );
}