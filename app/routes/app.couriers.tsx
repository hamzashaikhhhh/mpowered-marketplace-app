import { Page, Layout, Card, BlockStack, Text, Grid, Button, InlineStack, Badge } from "@shopify/polaris";
import "@shopify/polaris/build/esm/styles.css";

export default function MultiCouriers() {
  const couriers = [
    { name: "Leopards Courier", status: "Configured", tone: "success", logo: "🐆" },
    { name: "Trax Logistics", status: "Not Connected", tone: "critical", logo: "📦" },
    { name: "PostEx", status: "Not Connected", tone: "critical", logo: "⚡" },
    { name: "Call Courier", status: "Not Connected", tone: "critical", logo: "📞" },
    { name: "TCS", status: "Coming Soon", tone: "attention", logo: "🚚" },
    { name: "M&P", status: "Coming Soon", tone: "attention", logo: "🏢" }
  ];

  return (
    <Page 
      title="Multi Couriers" 
      subtitle="Connect your own courier account to add bulk shipments to any couriers in Pakistan."
      backAction={{ content: "Dashboard", url: "/app" }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            <Card roundedAbove="sm">
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Available Integrations
                </Text>
                
                <Grid>
                  {couriers.map((courier, index) => (
                    <Grid.Cell key={index} columnSpan={{xs: 6, sm: 6, md: 3, lg: 6, xl: 6}}>
                      <div style={{ 
                        border: "1px solid #e1e3e5", 
                        borderRadius: "8px", 
                        padding: "16px",
                        backgroundColor: "#fafbfb"
                      }}>
                        <InlineStack align="space-between" blockAlign="center">
                          <InlineStack gap="400" blockAlign="center">
                            <div style={{ fontSize: "24px" }}>{courier.logo}</div>
                            <BlockStack gap="100">
                              <Text as="h3" variant="headingSm" fontWeight="bold">
                                {courier.name}
                              </Text>
                              <Badge tone={courier.tone as any}>{courier.status}</Badge>
                            </BlockStack>
                          </InlineStack>
                          <Button variant={courier.status === "Configured" ? "secondary" : "primary"}>
                            {courier.status === "Configured" ? "Edit Settings" : "Configure"}
                          </Button>
                        </InlineStack>
                      </div>
                    </Grid.Cell>
                  ))}
                </Grid>

              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}