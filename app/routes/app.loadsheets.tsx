import type { LoaderFunctionArgs } from "react-router";
import { Page, Card, Text, BlockStack, Button, EmptyState } from "@shopify/polaris";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return null;
};

export default function LoadsheetPage() {
  return (
    <Page
      title="Rider Loadsheets & Barcode Scanner"
      primaryAction={{ content: "Generate New Loadsheet", disabled: true }}
    >
      <Card>
        <EmptyState
          heading="No loadsheets generated today"
          action={{ content: "Scan AWBs & Create Loadsheet" }}
          image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
        >
          <p>Scan booked order barcodes to bundle them into a signed courier handover loadsheet.</p>
        </EmptyState>
      </Card>
    </Page>
  );
}