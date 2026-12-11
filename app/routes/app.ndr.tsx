import { useState } from "react";
import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData, useRevalidator } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import {
  AppProvider,
  Page,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Banner,
  Badge,
  Button,
  Select,
  DataTable,
  EmptyState,
} from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";
import { authenticate } from "../shopify.server";

interface NdrOrderRow {
  id: string;
  name: string;
  customerName: string;
  city: string;
  address: string;
  phone: string;
  amountPkr: string;
  isCod: boolean;
  courier: string;
  awb: string;
  ndrTag: string | null;
  reattemptRequested: boolean;
}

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

function buildWhatsAppMessage(order: NdrOrderRow, reason: string, template: string): string {
  const paymentLine = order.isCod
    ? `COD Collection: ${order.amountPkr}`
    : `Status: Prepaid (${order.amountPkr})`;

  if (template === "reattempt") {
    return [
      `Assalam-o-Alaikum ${order.customerName},`,
      `Your parcel for Order ${order.name} (AWB: ${order.awb}) via ${order.courier} is scheduled for a delivery re-attempt in ${order.city}.`,
      `${paymentLine}. Please keep your phone (${order.phone}) reachable so our rider can deliver smoothly.`,
    ].join("\n");
  }

  return [
    `Assalam-o-Alaikum ${order.customerName},`,
    `We noticed a delivery update (${reason}) for Order ${order.name} (AWB: ${order.awb}) with ${order.courier} in ${order.city}.`,
    `${paymentLine}. Please confirm your availability or updated address/landmark so we can arrange delivery.`,
  ].join("\n");
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  const response = await admin.graphql(`#graphql
    query GetBookedOrdersForNdr {
      orders(first: 25, query: "fulfillment_status:unfulfilled", sortKey: CREATED_AT, reverse: true) {
        edges {
          node {
            id
            name
            tags
            displayFinancialStatus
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
          }
        }
      }
    }
  `);

  const json = (await response.json()) as {
    data?: {
      orders?: {
        edges: Array<{
          node: {
            id: string;
            name: string;
            tags: string[];
            displayFinancialStatus: string;
            totalPriceSet: { shopMoney: { amount: string } };
            shippingAddress?: {
              name?: string | null;
              address1?: string | null;
              city?: string | null;
              phone?: string | null;
            } | null;
          };
        }>;
      };
    };
  };

  const edges = json.data?.orders?.edges || [];

  const orders: NdrOrderRow[] = edges
    .map(({ node }) => {
      const tags = node.tags || [];
      const bookedTag = tags.find((t) => t.startsWith("Booked:")) || null;
      if (!bookedTag) return null;

      const [, courier = "Leopards Courier", awb = "N/A"] = bookedTag.split(":");
      const ndrTag = tags.find((t) => t.startsWith("NDR:")) || null;
      const reattemptRequested = tags.includes("Reattempt:Requested");
      const amountNum = parseFloat(node.totalPriceSet?.shopMoney?.amount || "0");

      return {
        id: node.id,
        name: node.name,
        customerName: node.shippingAddress?.name || "Customer",
        city: node.shippingAddress?.city || "Pakistan",
        address: node.shippingAddress?.address1 || "Address on file",
        phone: normalizePkPhone(node.shippingAddress?.phone || ""),
        amountPkr: formatPkr(amountNum),
        isCod: node.displayFinancialStatus !== "PAID",
        courier,
        awb,
        ndrTag,
        reattemptRequested,
      };
    })
    .filter(Boolean) as NdrOrderRow[];

  return { orders };
};

export default function NdrAutomationPage() {
  const { orders } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const shopify = useAppBridge();

  const [selectedReason, setSelectedReason] = useState("Customer Unavailable");
  const [waTemplate, setWaTemplate] = useState("ndr_alert");
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [previewOrderId, setPreviewOrderId] = useState<string | null>(
    orders[0]?.id || null
  );
  const [banner, setBanner] = useState<{
    tone: "success" | "critical";
    message: string;
  } | null>(null);

  const selectedOrder =
    orders.find((o) => o.id === previewOrderId) || orders[0] || null;

  const handleNdrUpdate = async (
    order: NdrOrderRow,
    actionType: "ndr" | "reattempt"
  ) => {
    setActiveOrderId(order.id);
    setPreviewOrderId(order.id);
    setBanner(null);

    try {
      const token = await shopify.idToken();
      const res = await fetch("/app/ndr/action", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId: order.id,
          orderName: order.name,
          reason: selectedReason,
          actionType,
        }),
      });

      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.ok) {
        throw new Error(result?.error || "Failed to update NDR status.");
      }

      setBanner({ tone: "success", message: result.message });
      revalidator.revalidate();
    } catch (err) {
      setBanner({
        tone: "critical",
        message: err instanceof Error ? err.message : "Could not update NDR.",
      });
    } finally {
      setActiveOrderId(null);
    }
  };

  const handleCopyMessage = async (text: string) => {
    setBanner(null);
    let didCopy = false;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        didCopy = true;
      }
    } catch {
      didCopy = false;
    }

    if (!didCopy) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        didCopy = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        didCopy = false;
      }
    }

    if (didCopy) {
      setCopied(true);
      setBanner({
        tone: "success",
        message: "Message copied to clipboard.",
      });
      setTimeout(() => setCopied(false), 2500);
    } else {
      setBanner({
        tone: "critical",
        message:
          "Clipboard access was blocked by the browser. Select the preview text above and press Ctrl+C.",
      });
    }
  };

  const handleOpenWhatsApp = (order: NdrOrderRow, message: string) => {
    const cleanPhone = order.phone.replace(/\D/g, "");
    const targetPhone = /^923\d{9}$/.test(cleanPhone) ? cleanPhone : "923000000000";
    const url = `https://wa.me/${targetPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const rows = orders.map((order) => {
    const isBusy = activeOrderId === order.id;
    const ndrLabel = order.ndrTag
      ? order.ndrTag.replace("NDR:", "").replace(/_/g, " ")
      : null;

    return [
      <Text as="span" fontWeight="bold" key={`${order.id}-name`}>
        {order.name}
      </Text>,
      `${order.customerName} (${order.city})`,
      order.phone,
      `${order.amountPkr} (${order.isCod ? "COD" : "PREPAID"})`,
      `${order.courier} • ${order.awb}`,
      order.reattemptRequested ? (
        <Badge tone="info" key={`${order.id}-status`}>
          Re-attempt Queued
        </Badge>
      ) : ndrLabel ? (
        <Badge tone="warning" key={`${order.id}-status`}>
          {`NDR: ${ndrLabel}`}
        </Badge>
      ) : (
        <Badge tone="success" key={`${order.id}-status`}>
          In Transit
        </Badge>
      ),
      <InlineStack gap="100" key={`${order.id}-actions`}>
        <Button size="micro" onClick={() => setPreviewOrderId(order.id)}>
          WhatsApp
        </Button>
        <Button
          size="micro"
          loading={isBusy}
          onClick={() => handleNdrUpdate(order, "ndr")}
        >
          Log NDR
        </Button>
        <Button
          size="micro"
          variant="primary"
          loading={isBusy}
          onClick={() => handleNdrUpdate(order, "reattempt")}
        >
          Re-attempt
        </Button>
      </InlineStack>,
    ];
  });

  const messageText = selectedOrder
    ? buildWhatsAppMessage(selectedOrder, selectedReason, waTemplate)
    : "";

  return (
    <AppProvider i18n={enTranslations}>
      <Page title="NDR Exception & WhatsApp Automation (PKR)">
        <BlockStack gap="400">
          {banner && <Banner tone={banner.tone}>{banner.message}</Banner>}

          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                NDR Reason & WhatsApp Template Controls
              </Text>
              <InlineStack gap="300" wrap>
                <Select
                  label="Exception Reason"
                  options={[
                    { label: "Customer Unavailable", value: "Customer Unavailable" },
                    { label: "Address Incomplete", value: "Address Incomplete" },
                    { label: "Reschedule Requested", value: "Reschedule Requested" },
                    { label: "COD Cash Not Ready", value: "COD Cash Not Ready" },
                    { label: "Refused by Consignee", value: "Refused by Consignee" },
                  ]}
                  value={selectedReason}
                  onChange={setSelectedReason}
                />

                <Select
                  label="WhatsApp Message Type"
                  options={[
                    { label: "NDR Delivery Exception Alert", value: "ndr_alert" },
                    { label: "Delivery Re-attempt Confirmation", value: "reattempt" },
                  ]}
                  value={waTemplate}
                  onChange={setWaTemplate}
                />
              </InlineStack>
            </BlockStack>
          </Card>

          <Card>
            {orders.length === 0 ? (
              <EmptyState
                heading="No booked orders found for NDR tracking"
                image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
              >
                <p>
                  Book an order in Shipment Bookings & Dispatches first so its
                  AWB appears here for NDR and WhatsApp follow-up.
                </p>
              </EmptyState>
            ) : (
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Booked Shipments Queue ({orders.length})
                </Text>
                <DataTable
                  columnContentTypes={[
                    "text",
                    "text",
                    "text",
                    "text",
                    "text",
                    "text",
                    "text",
                  ]}
                  headings={[
                    "Order #",
                    "Consignee & City",
                    "Phone (923xx)",
                    "Amount (PKR)",
                    "Courier & AWB",
                    "NDR Status",
                    "Actions",
                  ]}
                  rows={rows}
                />
              </BlockStack>
            )}
          </Card>

          {selectedOrder && (
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between" blockAlign="center" wrap>
                  <Text as="h2" variant="headingMd">
                    WhatsApp Follow-Up Preview — {selectedOrder.name} ({selectedOrder.phone})
                  </Text>
                  <Badge tone="info">{selectedOrder.amountPkr}</Badge>
                </InlineStack>

                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: "8px",
                    backgroundColor: "#f6f6f7",
                    border: "1px solid #d2d5d8",
                    whiteSpace: "pre-line",
                    fontSize: "14px",
                  }}
                >
                  {messageText}
                </div>

                <InlineStack gap="200" wrap>
                  <Button
                    variant="primary"
                    onClick={() => handleOpenWhatsApp(selectedOrder, messageText)}
                  >
                    Open in WhatsApp (923xx)
                  </Button>
                  <Button onClick={() => handleCopyMessage(messageText)}>
                    {copied ? "Copied!" : "Copy Message"}
                  </Button>
                </InlineStack>
              </BlockStack>
            </Card>
          )}
        </BlockStack>
      </Page>
    </AppProvider>
  );
}