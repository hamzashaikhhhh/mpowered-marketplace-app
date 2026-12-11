import { useState } from "react";
import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData, useRevalidator } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import {
  AppProvider,
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Select,
  TextField,
  Button,
  Banner,
  Badge,
  Divider,
} from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  const [rules, settings] = await Promise.all([
    prisma.courierRule.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.courierSettings.findUnique({ where: { shop: session.shop } }),
  ]);

  const configuredCouriers = [
    settings?.leopardsApiKey ? "Leopards" : null,
    settings?.traxApiKey ? "Trax" : null,
    settings?.postexToken ? "PostEx" : null,
    settings?.callCourierCode ? "Call Courier" : null,
  ].filter(Boolean) as string[];

  return { rules, configuredCouriers };
};

export default function RuleEngineIndex() {
  const { rules, configuredCouriers } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const shopify = useAppBridge();

  const [trigger, setTrigger] = useState("Parcel Weight (kg)");
  const [operator, setOperator] = useState("Greater than (>)");
  const [value, setValue] = useState("1");
  const [courier, setCourier] = useState("Leopards Courier");
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    tone: "success" | "critical";
    message: string;
  } | null>(null);

  const handleAddRule = async () => {
    setIsSaving(true);
    setBanner(null);

    try {
      const token = await shopify.idToken();
      const response = await fetch("/app/rules/save", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          intent: "create",
          trigger,
          operator,
          value,
          courier,
        }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        throw new Error(
          result?.error || `Failed to save rule (${response.status})`
        );
      }

      setBanner({
        tone: "success",
        message: `Added routing rule: ${result.rule.condition} → ${result.rule.courier}`,
      });
      revalidator.revalidate();
    } catch (err) {
      setBanner({
        tone: "critical",
        message: err instanceof Error ? err.message : "Could not add rule.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    setDeletingId(id);
    setBanner(null);

    try {
      const token = await shopify.idToken();
      const response = await fetch("/app/rules/save", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          intent: "delete",
          id,
        }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        throw new Error(
          result?.error || `Failed to delete rule (${response.status})`
        );
      }

      setBanner({
        tone: "success",
        message: "Routing rule removed.",
      });
      revalidator.revalidate();
    } catch (err) {
      setBanner({
        tone: "critical",
        message: err instanceof Error ? err.message : "Could not delete rule.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AppProvider i18n={enTranslations}>
      <Page title="Multi-Courier Dispatch & Automation Engine">
        <BlockStack gap="400">
          {banner && <Banner tone={banner.tone}>{banner.message}</Banner>}

          <Banner title="Multi-Courier Routing Active (PKR)" tone="success">
            Orders are evaluated top-to-bottom against saved rules. If no rule
            matches, Leopards Courier is used as fallback.
          </Banner>

          <Layout>
            <Layout.Section>
              <BlockStack gap="400">
                <Card>
                  <BlockStack gap="400">
                    <Text as="h2" variant="headingMd">
                      Create Dynamic Routing Rule
                    </Text>

                    <InlineStack gap="300" wrap>
                      <Select
                        label="If (Condition Trigger)"
                        options={[
                          { label: "Parcel Weight (kg)", value: "Parcel Weight (kg)" },
                          { label: "Destination City", value: "Destination City" },
                          { label: "Order Amount (PKR)", value: "Order Amount (PKR)" },
                          { label: "Payment Method (COD)", value: "Payment Method (COD)" },
                        ]}
                        value={trigger}
                        onChange={setTrigger}
                      />

                      <Select
                        label="Operator"
                        options={[
                          { label: "Greater than (>)", value: "Greater than (>)" },
                          { label: "Less than (<)", value: "Less than (<)" },
                          { label: "Equals (=)", value: "Equals (=)" },
                        ]}
                        value={operator}
                        onChange={setOperator}
                      />

                      <TextField
                        label="Value"
                        value={value}
                        onChange={setValue}
                        placeholder="e.g. 1, Karachi, 2500, COD"
                        autoComplete="off"
                      />
                    </InlineStack>

                    <Select
                      label="Then Route To Courier"
                      options={[
                        { label: "Leopards Courier", value: "Leopards Courier" },
                        { label: "Trax Logistics", value: "Trax Logistics" },
                        { label: "PostEx", value: "PostEx" },
                        { label: "Call Courier", value: "Call Courier" },
                      ]}
                      value={courier}
                      onChange={setCourier}
                    />

                    <Button
                      variant="primary"
                      loading={isSaving}
                      onClick={handleAddRule}
                    >
                      Add Routing Rule
                    </Button>
                  </BlockStack>
                </Card>

                <Card>
                  <BlockStack gap="300">
                    <Text as="h2" variant="headingMd">
                      Active Routing Rules Matrix ({rules.length})
                    </Text>
                    <Divider />
                    {rules.length === 0 ? (
                      <Text as="p" tone="subdued">
                        No routing rules configured yet. Default fallback courier
                        (Leopards Courier) will be used.
                      </Text>
                    ) : (
                      <BlockStack gap="300">
                        {rules.map((rule) => (
                          <InlineStack
                            key={rule.id}
                            align="space-between"
                            blockAlign="center"
                            wrap
                          >
                            <InlineStack gap="200" blockAlign="center" wrap>
                              <Text as="span" fontWeight="medium">
                                {rule.condition}
                              </Text>
                              <Text as="span" tone="subdued">
                                →
                              </Text>
                              <Badge tone="info">{rule.courier}</Badge>
                            </InlineStack>
                            <Button
                              size="micro"
                              tone="critical"
                              loading={deletingId === rule.id}
                              onClick={() => handleDeleteRule(rule.id)}
                            >
                              Delete
                            </Button>
                          </InlineStack>
                        ))}
                      </BlockStack>
                    )}
                  </BlockStack>
                </Card>
              </BlockStack>
            </Layout.Section>

            <Layout.Section variant="oneThird">
              <BlockStack gap="400">
                <Card>
                  <BlockStack gap="300">
                    <Text as="h2" variant="headingMd">
                      Integrated Couriers
                    </Text>
                    <InlineStack gap="200" wrap>
                      <Badge tone={configuredCouriers.includes("Leopards") ? "success" : "info"}>
                        Leopards
                      </Badge>
                      <Badge tone={configuredCouriers.includes("Trax") ? "success" : "info"}>
                        Trax
                      </Badge>
                      <Badge tone={configuredCouriers.includes("PostEx") ? "success" : "info"}>
                        PostEx
                      </Badge>
                      <Badge tone={configuredCouriers.includes("Call Courier") ? "success" : "info"}>
                        Call Courier
                      </Badge>
                    </InlineStack>
                    <Text as="p" tone="subdued">
                      Configure merchant credentials in Courier Settings to
                      enable dispatch booking.
                    </Text>
                  </BlockStack>
                </Card>

                <Card>
                  <BlockStack gap="200">
                    <Text as="h2" variant="headingMd">
                      Pakistan Dispatch Specs
                    </Text>
                    <Text as="p" variant="bodySm">• Currency: PKR (Pakistani Rupee)</Text>
                    <Text as="p" variant="bodySm">• Phone Format: 923xx Normalized</Text>
                    <Text as="p" variant="bodySm">• City & COD Rule Matching: Active</Text>
                  </BlockStack>
                </Card>
              </BlockStack>
            </Layout.Section>
          </Layout>
        </BlockStack>
      </Page>
    </AppProvider>
  );
}