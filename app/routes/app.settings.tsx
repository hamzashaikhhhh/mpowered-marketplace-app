import { useState, useEffect } from "react";
import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData, useRevalidator } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import {
  AppProvider,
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
import enTranslations from "@shopify/polaris/locales/en.json";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  const settings = await prisma.courierSettings.findUnique({
    where: { shop: session.shop },
  });

  return { settings };
};

export default function CourierSettings() {
  const { settings } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const shopify = useAppBridge();

  const [selectedTab, setSelectedTab] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    tone: "success" | "critical";
    message: string;
  } | null>(null);

  const [leopardsApiKey, setLeopardsApiKey] = useState(
    settings?.leopardsApiKey || ""
  );
  const [leopardsApiPassword, setLeopardsApiPassword] = useState(
    settings?.leopardsApiPassword || ""
  );
  const [traxApiKey, setTraxApiKey] = useState(settings?.traxApiKey || "");
  const [postexToken, setPostexToken] = useState(settings?.postexToken || "");
  const [callCourierCode, setCallCourierCode] = useState(
    settings?.callCourierCode || ""
  );

  useEffect(() => {
    if (settings) {
      setLeopardsApiKey(settings.leopardsApiKey || "");
      setLeopardsApiPassword(settings.leopardsApiPassword || "");
      setTraxApiKey(settings.traxApiKey || "");
      setPostexToken(settings.postexToken || "");
      setCallCourierCode(settings.callCourierCode || "");
    }
  }, [settings]);

  const tabs = [
    { id: "leopards", content: "Leopards" },
    { id: "trax", content: "Trax" },
    { id: "postex", content: "PostEx" },
    { id: "callcourier", content: "Call Courier" },
  ];

  const handleSave = async () => {
    setIsSaving(true);
    setStatusBanner(null);

    try {
      const token = await shopify.idToken();
      const response = await fetch("/app/settings/save", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          leopardsApiKey,
          leopardsApiPassword,
          traxApiKey,
          postexToken,
          callCourierCode,
        }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        throw new Error(
          result?.error || `Save failed with status ${response.status}`
        );
      }

      setStatusBanner({
        tone: "success",
        message: "Your courier API credentials have been securely updated.",
      });
      revalidator.revalidate();
    } catch (err) {
      setStatusBanner({
        tone: "critical",
        message:
          err instanceof Error
            ? err.message
            : "Failed to save courier settings.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AppProvider i18n={enTranslations}>
      <Page title="Courier API Integrations">
        <BlockStack gap="500">
          {statusBanner && (
            <Banner
              title={
                statusBanner.tone === "success"
                  ? "Settings saved successfully!"
                  : "Could not save settings"
              }
              tone={statusBanner.tone}
            >
              {statusBanner.message}
            </Banner>
          )}

          <Banner tone="info">
            Enter your official merchant API keys provided by your courier
            account managers to enable automated dispatch booking.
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
                <Button
                  variant="primary"
                  loading={isSaving}
                  onClick={handleSave}
                >
                  Save Courier Settings
                </Button>
              </BlockStack>
            </Tabs>
          </Card>
        </BlockStack>
      </Page>
    </AppProvider>
  );
}