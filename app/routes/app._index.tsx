import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useSubmit, useNavigation } from "react-router";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  InlineGrid,
  Select,
  TextField,
  Button,
  Banner,
  DataTable,
  Badge,
  Divider,
  InlineStack,
  Box,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const rules = await prisma.courierRule.findMany({
    orderBy: { createdAt: "desc" },
  });

  return { rules };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "create_rule") {
    const conditionType = String(formData.get("conditionType") || "weight");
    const operator = String(formData.get("operator") || "greater_than");
    const conditionValue = String(formData.get("conditionValue") || "");
    const courier = String(formData.get("courier") || "LEOPARDS");

    let ruleCondition = `${conditionType}_${operator}:${conditionValue}`;

    await prisma.courierRule.create({
      data: {
        condition: ruleCondition,
        courier: courier,
      },
    });

    return { success: true };
  }

  if (intent === "delete_rule") {
    const ruleId = String(formData.get("ruleId"));
    await prisma.courierRule.delete({
      where: { id: ruleId },
    });
    return { success: true };
  }

  return null;
};

export default function Dashboard() {
  const { rules } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  // Dynamic Rule Builder State
  const [conditionType, setConditionType] = useState("weight");
  const [operator, setOperator] = useState("greater_than");
  const [conditionValue, setConditionValue] = useState("1");
  const [selectedCourier, setSelectedCourier] = useState("LEOPARDS");

  const conditionTypeOptions = [
    { label: "Parcel Weight (kg)", value: "weight" },
    { label: "Destination City", value: "city" },
    { label: "Payment Gateway", value: "payment_method" },
    { label: "Order Total (PKR)", value: "order_total" },
  ];

  const getOperatorOptions = () => {
    switch (conditionType) {
      case "weight":
      case "order_total":
        return [
          { label: "Greater than (>)", value: "greater_than" },
          { label: "Less than (<)", value: "less_than" },
          { label: "Equals (=)", value: "equals" },
        ];
      case "city":
        return [
          { label: "Equals (Exact Match)", value: "equals" },
          { label: "Contains", value: "contains" },
          { label: "Does not equal", value: "not_equals" },
        ];
      case "payment_method":
        return [{ label: "Is", value: "is" }];
      default:
        return [{ label: "Equals", value: "equals" }];
    }
  };

  const handleConditionTypeChange = (value: string) => {
    setConditionType(value);
    if (value === "weight") {
      setOperator("greater_than");
      setConditionValue("1");
    } else if (value === "city") {
      setOperator("equals");
      setConditionValue("Karachi");
    } else if (value === "payment_method") {
      setOperator("is");
      setConditionValue("COD");
    } else if (value === "order_total") {
      setOperator("greater_than");
      setConditionValue("5000");
    }
  };

  const handleSaveRule = () => {
    const formData = new FormData();
    formData.append("intent", "create_rule");
    formData.append("conditionType", conditionType);
    formData.append("operator", operator);
    formData.append("conditionValue", conditionValue);
    formData.append("courier", selectedCourier);
    submit(formData, { method: "post" });
  };

  const handleDeleteRule = (id: string) => {
    const formData = new FormData();
    formData.append("intent", "delete_rule");
    formData.append("ruleId", id);
    submit(formData, { method: "post" });
  };

  const courierOptions = [
    { label: "Leopards Courier", value: "LEOPARDS" },
    { label: "Trax Logistics", value: "TRAX" },
    { label: "PostEx", value: "POSTEX" },
    { label: "Call Courier", value: "CALL_COURIER" },
    { label: "TCS Express", value: "TCS" },
  ];

  const ruleRows = rules.map((r: any) => [
    r.condition.replace(/_/g, " ").replace(":", " ➔ "),
    <Badge tone="info" key={r.id}>
      {r.courier}
    </Badge>,
    <Button
      variant="plain"
      tone="critical"
      onClick={() => handleDeleteRule(r.id)}
      key={`btn-${r.id}`}
    >
      Delete
    </Button>,
  ]);

  return (
    <Page title="Multi-Courier Dispatch & Automation Engine">
      <BlockStack gap="500">
        <Banner title="Multi-Courier Routing Active" tone="success">
          <p>
            Orders are automatically evaluated against active rules below. If an order matches a condition, it routes to the assigned courier API.
          </p>
        </Banner>

        <Layout>
          {/* Left Column: Rule Builder */}
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Create Dynamic Routing Rule
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  Define automated routing triggers based on parcel weight, destination city, or payment method.
                </Text>
                <Divider />

                <InlineGrid columns={{ xs: 1, md: 3 }} gap="300">
                  <Select
                    label="If (Condition Trigger)"
                    options={conditionTypeOptions}
                    value={conditionType}
                    onChange={handleConditionTypeChange}
                  />

                  <Select
                    label="Operator"
                    options={getOperatorOptions()}
                    value={operator}
                    onChange={setOperator}
                  />

                  {conditionType === "payment_method" ? (
                    <Select
                      label="Value"
                      options={[
                        { label: "Cash on Delivery (COD)", value: "COD" },
                        { label: "Prepaid / Bank Transfer", value: "PREPAID" },
                      ]}
                      value={conditionValue}
                      onChange={setConditionValue}
                    />
                  ) : (
                    <TextField
                      label="Value"
                      type={conditionType === "weight" || conditionType === "order_total" ? "number" : "text"}
                      value={conditionValue}
                      onChange={setConditionValue}
                      autoComplete="off"
                      placeholder={conditionType === "city" ? "e.g. Lahore, Karachi" : "Value"}
                    />
                  )}
                </InlineGrid>

                <InlineGrid columns={{ xs: 1, md: 2 }} gap="300">
                  <Select
                    label="Then Route To Courier"
                    options={courierOptions}
                    value={selectedCourier}
                    onChange={setSelectedCourier}
                  />
                  <Box paddingBlockStart="400">
                    <Button
                      variant="primary"
                      onClick={handleSaveRule}
                      loading={isSubmitting}
                      fullWidth
                    >
                      Add Routing Rule
                    </Button>
                  </Box>
                </InlineGrid>
              </BlockStack>
            </Card>

            <Box paddingBlockStart="400">
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">
                    Active Routing Rules Matrix
                  </Text>
                  {rules.length === 0 ? (
                    <Text as="p" tone="subdued">
                      No routing rules configured yet. Default fallback courier will be used.
                    </Text>
                  ) : (
                    <DataTable
                      columnContentTypes={["text", "text", "numeric"]}
                      headings={["Trigger Condition", "Assigned Courier", "Action"]}
                      rows={ruleRows}
                    />
                  )}
                </BlockStack>
              </Card>
            </Box>
          </Layout.Section>

          {/* Right Column: Quick Status & Engine Info */}
          <Layout.Section variant="oneThird">
            <BlockStack gap="400">
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingSm">
                    Integrated Couriers
                  </Text>
                  <InlineStack gap="200" wrap>
                    <Badge tone="success">Leopards</Badge>
                    <Badge tone="info">Trax</Badge>
                    <Badge tone="info">PostEx</Badge>
                    <Badge tone="info">Call Courier</Badge>
                    <Badge tone="warning">TCS</Badge>
                  </InlineStack>
                  <Divider />
                  <Text as="p" variant="bodySm" tone="subdued">
                    Configure your merchant API keys and pickup addresses in the Courier Settings tab to enable live booking.
                  </Text>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <Text as="h2" variant="headingSm">
                    NDR & WhatsApp Status
                  </Text>
                  <Text as="p" variant="bodySm">
                    • City Name Matcher: <strong>Active</strong>
                  </Text>
                  <Text as="p" variant="bodySm">
                    • Phone Normalization (923xx): <strong>Enabled</strong>
                  </Text>
                  <Text as="p" variant="bodySm">
                    • WhatsApp Utility Rate Check: <strong>Active</strong>
                  </Text>
                </BlockStack>
              </Card>
            </BlockStack>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}