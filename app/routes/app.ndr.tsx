import { useState } from "react";
import type { LoaderFunctionArgs } from "react-router";
import { Page, Layout, Card, Text, BlockStack, TextField, Button, Banner, Checkbox } from "@shopify/polaris";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return null;
};

export default function NdrPage() {
  const [autoNdr, setAutoNdr] = useState(true);
  const [whatsappTemplate, setWhatsappTemplate] = useState(
    "Hi {{customer_name}}, the courier attempted delivery for order #{{order_number}} of Rs. {{order_total}} but could not reach you. Please reply with your updated address or confirm if we should reattempt delivery tomorrow."
  );

  return (
    <Page title="NDR Recovery & WhatsApp Automation">
      <BlockStack gap="400">
        <Banner tone="warning">
          Automated NDR messages trigger when couriers report failed delivery attempts, helping reduce RTO returns.
        </Banner>

        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Automated WhatsApp NDR Recovery
                </Text>
                <Checkbox
                  label="Enable Automatic NDR WhatsApp Trigger on Courier Failed Attempt"
                  checked={autoNdr}
                  onChange={setAutoNdr}
                />
                <TextField
                  label="WhatsApp Recovery Message Template"
                  value={whatsappTemplate}
                  onChange={setWhatsappTemplate}
                  multiline={4}
                  autoComplete="off"
                  helpText="Use {{customer_name}}, {{order_number}}, and {{order_total}} as dynamic variables."
                />
                <Button variant="primary">Save Template Settings</Button>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}