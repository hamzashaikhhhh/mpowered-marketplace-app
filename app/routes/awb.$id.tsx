import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData, useNavigate } from "react-router";
import {
  AppProvider,
  Page,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Button,
} from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";
import { authenticate } from "../shopify.server";

const SHIPPER_ACC_NO = "568850";
const SHIPPER_ACC_NAME = "HYDPETS.PK";
const SHIPPER_CONTACT = "923002754207";
const BUSINESS_ADDRESS =
  "SM Residency Shop #4, Near Memon Nimco, Main Naseem Nagar Road, Qasimabad, Hyderabad";

function normalizePkPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("923") && digits.length === 12) return digits;
  if (digits.startsWith("03") && digits.length === 11) return "92" + digits.slice(1);
  if (digits.startsWith("3") && digits.length === 10) return "92" + digits;
  return raw || "N/A";
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-PK")}`;
}

function formatDateYmd(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return parsed.toISOString().slice(0, 10);
}

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const rawId = decodeURIComponent(params.id || "");
  const gid = rawId.startsWith("gid://")
    ? rawId
    : `gid://shopify/Order/${rawId}`;

  const response = await admin.graphql(
    `#graphql
      query GetOrderLabel($id: ID!) {
        order(id: $id) {
          id
          name
          createdAt
          tags
          note
          displayFinancialStatus
          totalWeight
          totalPriceSet {
            shopMoney {
              amount
            }
          }
          shippingAddress {
            name
            address1
            city
            phone
          }
          lineItems(first: 10) {
            edges {
              node {
                title
                quantity
              }
            }
          }
        }
      }
    `,
    { variables: { id: gid } }
  );

  const json = (await response.json()) as {
    data?: {
      order?: {
        id: string;
        name: string;
        createdAt: string;
        tags: string[];
        note?: string | null;
        displayFinancialStatus: string;
        totalWeight: number | null;
        totalPriceSet: { shopMoney: { amount: string } };
        shippingAddress: {
          name?: string | null;
          address1?: string | null;
          city?: string | null;
          phone?: string | null;
        } | null;
        lineItems?: {
          edges: Array<{
            node: {
              title: string;
              quantity: number;
            };
          }>;
        } | null;
      } | null;
    };
  };

  const order = json.data?.order;
  if (!order) {
    return { notFound: true as const };
  }

  const bookedTag = (order.tags || []).find((t) => t.startsWith("Booked:")) || "";
  const [, courier = "Leopards Courier", awb = "UNBOOKED"] = bookedTag.split(":");
  const amountNum = parseFloat(order.totalPriceSet?.shopMoney?.amount || "0");
  const isCod = order.displayFinancialStatus !== "PAID";

  const lineItems = order.lineItems?.edges || [];
  const totalPieces = lineItems.reduce(
    (sum, edge) => sum + Number(edge.node.quantity || 1),
    0
  );
  const piecesCount = totalPieces > 0 ? totalPieces : 1;

  const itemsSummary =
    lineItems.map((e) => `${e.node.title} ×${e.node.quantity}`).join(", ") ||
    "Standard Parcel";

  const specialInstructions = order.note?.trim()
    ? `${order.note.trim()} — ${itemsSummary}`
    : itemsSummary;

  const bookDate = formatDateYmd(order.createdAt);
  const printDate = new Date().toISOString().slice(0, 10);

  return {
    notFound: false as const,
    label: {
      orderName: order.name,
      awb,
      courier,
      bookDate,
      printDate,
      piecesDisplay: `${piecesCount} PCS (1/1)`,
      customerName: order.shippingAddress?.name || "Customer",
      address: order.shippingAddress?.address1 || "Address on file",
      city: order.shippingAddress?.city || "Hyderabad",
      phone: normalizePkPhone(order.shippingAddress?.phone || ""),
      amountPkr: formatPkr(amountNum),
      paymentType: isCod ? "COD AMOUNT" : "PREPAID",
      weightKg: ((Number(order.totalWeight || 500)) / 1000).toFixed(2),
      shipperAccDisplay: `${SHIPPER_ACC_NO} / ${SHIPPER_ACC_NAME}`,
      shipperContact: SHIPPER_CONTACT,
      businessAddress: BUSINESS_ADDRESS,
      specialInstructions,
    },
  };
};

export default function HorizontalLabelPage() {
  const data = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  if (data.notFound) {
    return (
      <AppProvider i18n={enTranslations}>
        <Page title="Shipping AWB Label">
          <Card>
            <Text as="p">Order not found for label printing.</Text>
          </Card>
        </Page>
      </AppProvider>
    );
  }

  const { label } = data;

  return (
    <AppProvider i18n={enTranslations}>
      <Page
        title={`AWB Label — ${label.orderName}`}
        backAction={{ content: "Bookings", onAction: () => navigate("/app/bookings") }}
        primaryAction={{
          content: "Print AWB",
          onAction: () => window.print(),
        }}
      >
        <style>{`
          @page {
            size: 6in 4in;
            margin: 0.15in;
          }
          @media print {
            body * {
              visibility: hidden;
            }
            #awb-horizontal-label, #awb-horizontal-label * {
              visibility: visible;
            }
            #awb-horizontal-label {
              position: fixed;
              left: 0;
              top: 0;
              width: 5.7in;
              height: 3.7in;
              margin: 0;
              box-shadow: none;
            }
          }
        `}</style>

        <BlockStack gap="400">
          <div
            id="awb-horizontal-label"
            style={{
              width: "100%",
              maxWidth: "780px",
              border: "2px solid #1a1a1a",
              borderRadius: "8px",
              backgroundColor: "#ffffff",
              overflow: "hidden",
            }}
          >
            {/* Top Horizontal Section: Left AWB & Dates + Right Consignee & PKR */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1.1fr 1.3fr",
                borderBottom: "1.5px solid #1a1a1a",
              }}
            >
              {/* Left Side: Courier, Order ID, AWB, Dates, Pieces, Weight & Destination City */}
              <div
                style={{
                  padding: "12px 16px",
                  borderRight: "2px dashed #444",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
              >
                <InlineStack align="space-between" blockAlign="center">
                  <Text as="span" variant="headingMd" fontWeight="bold">
                    {label.courier}
                  </Text>
                  <span
                    style={{
                      padding: "2px 8px",
                      border: "1.5px solid #1a1a1a",
                      borderRadius: "4px",
                      fontWeight: 700,
                      fontSize: "13px",
                    }}
                  >
                    Order ID: {label.orderName}
                  </span>
                </InlineStack>

                <div>
                  <Text as="p" variant="bodySm" tone="subdued">
                    TRACKING AWB
                  </Text>
                  <Text as="p" variant="headingLg" fontWeight="bold">
                    {label.awb}
                  </Text>
                  <div
                    aria-hidden="true"
                    style={{
                      marginTop: "6px",
                      height: "28px",
                      backgroundImage:
                        "repeating-linear-gradient(90deg, #111 0px, #111 2px, transparent 2px, transparent 5px, #111 5px, #111 6px, transparent 6px, transparent 9px)",
                      borderRadius: "2px",
                    }}
                  />
                </div>

                <InlineStack gap="300" wrap>
                  <Text as="span" variant="bodySm">
                    <strong>Book Date:</strong> {label.bookDate}
                  </Text>
                  <Text as="span" variant="bodySm">
                    <strong>Print Date:</strong> {label.printDate}
                  </Text>
                </InlineStack>

                <InlineStack align="space-between" wrap>
                  <Text as="span" variant="bodySm" fontWeight="bold">
                    DESTINATION: {label.city.toUpperCase()}
                  </Text>
                  <Text as="span" variant="bodySm" fontWeight="semibold">
                    {label.piecesDisplay} • {label.weightKg} kg
                  </Text>
                </InlineStack>
              </div>

              {/* Right Side: Consignee Details & PKR Amount */}
              <div
                style={{
                  padding: "12px 16px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">
                    CONSIGNEE
                  </Text>
                  <Text as="p" variant="headingMd" fontWeight="bold">
                    {label.customerName}
                  </Text>
                  <Text as="p" variant="bodySm">
                    {label.address}
                  </Text>
                  <InlineStack gap="300" wrap>
                    <Text as="span" variant="bodyMd" fontWeight="bold">
                      {label.city}
                    </Text>
                    <Text as="span" variant="bodyMd" fontWeight="semibold">
                      • {label.phone}
                    </Text>
                  </InlineStack>
                </BlockStack>

                <div
                  style={{
                    borderTop: "1.5px solid #1a1a1a",
                    paddingTop: "8px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                  }}
                >
                  <Text as="span" variant="bodySm" fontWeight="bold">
                    {label.paymentType}
                  </Text>
                  <Text as="span" variant="headingLg" fontWeight="bold">
                    {label.amountPkr}
                  </Text>
                </div>
              </div>
            </div>

            {/* Bottom Strip: Left (Shipper AC / Name + Special Instructions) + Right (Shipper Contact + Business Address) */}
            <div
              style={{
                padding: "10px 16px",
                backgroundColor: "#fafafa",
                display: "grid",
                gridTemplateColumns: "1fr 1.35fr",
                gap: "14px",
                alignItems: "start",
              }}
            >
              <BlockStack gap="050">
                <Text as="p" variant="bodySm">
                  <strong>Shipper AC / Name:</strong> {label.shipperAccDisplay}
                </Text>
                <Text as="p" variant="bodySm">
                  <strong>Special Instructions:</strong> {label.specialInstructions}
                </Text>
              </BlockStack>

              <BlockStack gap="050">
                <Text as="p" variant="bodySm">
                  <strong>Shipper Contact:</strong> {label.shipperContact}
                </Text>
                <Text as="p" variant="bodySm">
                  <strong>Business Address:</strong> {label.businessAddress}
                </Text>
              </BlockStack>
            </div>
          </div>

          <InlineStack gap="200">
            <Button variant="primary" onClick={() => window.print()}>
              Print AWB
            </Button>
            <Button onClick={() => navigate("/app/bookings")}>
              Back to Bookings
            </Button>
          </InlineStack>
        </BlockStack>
      </Page>
    </AppProvider>
  );
}