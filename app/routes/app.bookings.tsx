import type { LoaderFunctionArgs } from "react-router";
import { Page, Card, Text, BlockStack, Banner, DataTable, Badge, Button, InlineStack } from "@shopify/polaris";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return null;
};

export default function BookingsPage() {
  const sampleRows = [
    ["#1001", "Ahmed Khan (Karachi)", "Rs. 2,400", <Badge tone="info">Leopards</Badge>, <Badge tone="attention">Unbooked</Badge>, <Button size="micro" variant="primary">Book AWB</Button>],
    ["#1002", "Usman Ali (Lahore)", "Rs. 4,100", <Badge tone="info">Trax</Badge>, <Badge tone="attention">Unbooked</Badge>, <Button size="micro" variant="primary">Book AWB</Button>],
  ];

  return (
    <Page
      title="Shipment Bookings & Dispatches"
      primaryAction={{ content: "Bulk Book Selected", disabled: true }}
      secondaryActions={[{ content: "Print Thermal Labels", disabled: true }]}
    >
      <BlockStack gap="400">
        <Banner tone="info">
          Orders fetched live from Shopify. Selected routing rules will automatically assign couriers.
        </Banner>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Unfulfilled Orders Ready for Dispatch
            </Text>
            <DataTable
              columnContentTypes={["text", "text", "text", "text", "text", "numeric"]}
              headings={["Order #", "Customer & City", "Amount", "Assigned Courier", "Status", "Action"]}
              rows={sampleRows}
            />
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
