import { useState, useRef } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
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
  TextField,
  DataTable,
  Divider,
  EmptyState,
} from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";
import { authenticate } from "../shopify.server";
import { runLoadsheetAction } from "./app.loadsheets.action";

const SHIPPER_ACC_DISPLAY = "568850 / HYDPETS.PK";
const SHIPPER_CONTACT = "923002754207";
const BUSINESS_ADDRESS =
  "SM Residency Shop #4, Near Memon Nimco, Main Naseem Nagar Road, Qasimabad, Hyderabad";

interface ManifestOrder {
  id: string;
  name: string;
  customerName: string;
  city: string;
  phone: string;
  amountNum: number;
  amountPkr: string;
  isCod: boolean;
  weightKg: number;
  courier: string;
  awb: string;
  loadsheetTag: string | null;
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

export const action = async ({ request }: ActionFunctionArgs) => {
  return runLoadsheetAction(request);
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  const response = await admin.graphql(`#graphql
    query GetBookedOrdersForLoadsheet {
      orders(first: 40, query: "fulfillment_status:unfulfilled", sortKey: CREATED_AT, reverse: true) {
        edges {
          node {
            id
            name
            tags
            displayFinancialStatus
            totalWeight
            totalPriceSet {
              shopMoney {
                amount
              }
            }
            shippingAddress {
              name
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
            totalWeight: number | null;
            totalPriceSet: { shopMoney: { amount: string } };
            shippingAddress?: {
              name?: string | null;
              city?: string | null;
              phone?: string | null;
            } | null;
          };
        }>;
      };
    };
  };

  const edges = json.data?.orders?.edges || [];

  const orders: ManifestOrder[] = edges
    .map(({ node }) => {
      const tags = node.tags || [];
      const bookedTag = tags.find((t) => t.startsWith("Booked:")) || null;
      if (!bookedTag) return null;

      const [, courier = "Leopards Courier", awb = "N/A"] = bookedTag.split(":");
      const loadsheetTag = tags.find((t) => t.startsWith("Loadsheet:")) || null;
      const amountNum = parseFloat(node.totalPriceSet?.shopMoney?.amount || "0");

      return {
        id: node.id,
        name: node.name,
        customerName: node.shippingAddress?.name || "Customer",
        city: node.shippingAddress?.city || "Hyderabad",
        phone: normalizePkPhone(node.shippingAddress?.phone || ""),
        amountNum,
        amountPkr: formatPkr(amountNum),
        isCod: node.displayFinancialStatus !== "PAID",
        weightKg: Number(((Number(node.totalWeight || 500)) / 1000).toFixed(2)),
        courier,
        awb,
        loadsheetTag,
      };
    })
    .filter(Boolean) as ManifestOrder[];

  return { orders };
};

export default function LoadsheetsAndScannerPage() {
  const { orders } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const shopify = useAppBridge();

  const [courierFilter, setCourierFilter] = useState("ALL");
  const [scanInput, setScanInput] = useState("");
  const [scannedAwbs, setScannedAwbs] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [banner, setBanner] = useState<{
    tone: "success" | "critical" | "warning";
    message: string;
  } | null>(null);

  const scanContainerRef = useRef<HTMLDivElement>(null);

  const filteredOrders = orders.filter((o) =>
    courierFilter === "ALL"
      ? true
      : o.courier.toLowerCase().includes(courierFilter.toLowerCase())
  );

  const handleScanSubmit = () => {
    const query = scanInput.trim().toUpperCase();
    if (!query) return;

    const matched = orders.find(
      (o) =>
        o.awb.toUpperCase() === query ||
        o.name.toUpperCase() === query ||
        o.name.replace("#", "").toUpperCase() === query
    );

    if (!matched) {
      setBanner({
        tone: "critical",
        message: `No booked parcel found matching "${scanInput.trim()}". Check the AWB or book the order first.`,
      });
      setScanInput("");
      return;
    }

    if (scannedAwbs.includes(matched.awb)) {
      setBanner({
        tone: "warning",
        message: `Already scanned: ${matched.name} (${matched.awb} • ${matched.courier}).`,
      });
      setScanInput("");
      return;
    }

    setScannedAwbs((prev) => [matched.awb, ...prev]);
    setBanner({
      tone: "success",
      message: `Verified & Scanned: ${matched.name} • ${matched.awb} (${matched.courier} → ${matched.city}, ${matched.amountPkr}).`,
    });
    setScanInput("");
  };

  const handleGenerateLoadsheet = async () => {
    const targets =
      scannedAwbs.length > 0
        ? filteredOrders.filter((o) => scannedAwbs.includes(o.awb))
        : filteredOrders;

    if (targets.length === 0) {
      setBanner({
        tone: "critical",
        message:
          "No booked parcels available in this courier filter to close a loadsheet.",
      });
      return;
    }

    setIsGenerating(true);
    setBanner(null);

    try {
      const token = await shopify.idToken();
      const today = new Date().toISOString().slice(0, 10);
      const courierLabel =
        courierFilter === "ALL" ? targets[0].courier : courierFilter;
      const loadsheetId = `LS-${today}-${Math.floor(100 + Math.random() * 899)}`;

      const res = await fetch("/app/loadsheets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderIds: targets.map((o) => o.id),
          courier: courierLabel,
          loadsheetId,
        }),
      });

      const rawText = await res.text();
      let result: { ok?: boolean; error?: string; message?: string } | null = null;
      try {
        result = JSON.parse(rawText);
      } catch {
        result = null;
      }

      if (!res.ok || !result?.ok) {
        throw new Error(
          result?.error ||
            `Request failed (${res.status}): ${rawText.slice(0, 140) || "Unknown error"}`
        );
      }

      setBanner({
        tone: "success",
        message: result.message || `Loadsheet ${loadsheetId} generated.`,
      });
      revalidator.revalidate();
    } catch (err) {
      setBanner({
        tone: "critical",
        message:
          err instanceof Error ? err.message : "Could not close loadsheet.",
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const totalCodPkr = filteredOrders
    .filter((o) => o.isCod)
    .reduce((sum, o) => sum + o.amountNum, 0);
  const totalWeightKg = filteredOrders.reduce((sum, o) => sum + o.weightKg, 0);
  const scannedCount = filteredOrders.filter((o) =>
    scannedAwbs.includes(o.awb)
  ).length;

  const rows = filteredOrders.map((order, idx) => {
    const isScanned = scannedAwbs.includes(order.awb);
    const loadsheetCode = order.loadsheetTag
      ? order.loadsheetTag.split(":")[2]
      : null;

    return [
      String(idx + 1),
      <Text as="span" fontWeight="bold" key={`${order.id}-name`}>
        {order.name}
      </Text>,
      order.awb,
      order.courier,
      `${order.customerName} (${order.city})`,
      order.phone,
      `${order.weightKg.toFixed(2)} kg`,
      `${order.amountPkr} (${order.isCod ? "COD" : "PREPAID"})`,
      loadsheetCode ? (
        <Badge tone="info" key={`${order.id}-scan`}>
          {`Manifested (${loadsheetCode})`}
        </Badge>
      ) : isScanned ? (
        <Badge tone="success" key={`${order.id}-scan`}>
          Scanned
        </Badge>
      ) : (
        <Badge tone="attention" key={`${order.id}-scan`}>
          Pending Scan
        </Badge>
      ),
    ];
  });

  return (
    <AppProvider i18n={enTranslations}>
      <Page
        title="Courier Loadsheets & Barcode Scanner"
        subtitle="Standard A4 portrait rider manifest with barcode/AWB verification and PKR COD totals"
        primaryAction={{
          content: "Generate & Close Loadsheet",
          disabled: filteredOrders.length === 0,
          loading: isGenerating,
          onAction: handleGenerateLoadsheet,
        }}
        secondaryActions={[
          {
            content: "Print Loadsheet (A4)",
            disabled: filteredOrders.length === 0,
            onAction: () => window.print(),
          },
        ]}
      >
        <style>{`
          .a4-portrait-table {
            display: none;
          }
          @media print {
            @page {
              size: A4 portrait;
              margin: 12mm;
            }
            body, html {
              overflow: visible !important;
              width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
            }
            body * {
              visibility: hidden;
            }
            #rider-loadsheet-print,
            #rider-loadsheet-print * {
              visibility: visible;
              overflow: visible !important;
              max-width: 100% !important;
              box-shadow: none !important;
            }
            #rider-loadsheet-print {
              position: fixed;
              left: 0;
              top: 0;
              width: 100% !important;
              background: #fff !important;
              padding: 0 !important;
            }
            .screen-polaris-table {
              display: none !important;
            }
            .a4-portrait-table {
              display: table !important;
              width: 100% !important;
              table-layout: fixed !important;
              border-collapse: collapse !important;
              margin-top: 8px;
              font-size: 10px;
            }
            .a4-portrait-table th,
            .a4-portrait-table td {
              border: 1px solid #333;
              padding: 5px 6px;
              text-align: left;
              vertical-align: top;
              word-wrap: break-word;
              overflow-wrap: anywhere;
            }
            .a4-portrait-table th {
              background: #f3f4f6;
              font-weight: 700;
            }
          }
        `}</style>

        <BlockStack gap="400">
          {banner && <Banner tone={banner.tone}>{banner.message}</Banner>}

          {/* Barcode / AWB Scanner Box */}
          <Card>
            <BlockStack gap="300">
              <InlineStack align="space-between" blockAlign="center" wrap>
                <Text as="h2" variant="headingMd">
                  Dispatch Barcode / AWB Scanner
                </Text>
                <Badge tone="info">
                  {`Scanned: ${scannedCount} / ${filteredOrders.length} Parcels`}
                </Badge>
              </InlineStack>

              <div
                ref={scanContainerRef}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleScanSubmit();
                  }
                }}
              >
                <InlineStack gap="300" blockAlign="end" wrap>
                  <div style={{ flex: 1, minWidth: "260px" }}>
                    <TextField
                      label="Scan AWB Barcode or Enter Order #"
                      placeholder="e.g. LEP-5296045 or #1004"
                      value={scanInput}
                      onChange={setScanInput}
                      autoComplete="off"
                      autoFocus
                    />
                  </div>
                  <Button variant="primary" onClick={handleScanSubmit}>
                    Verify & Scan
                  </Button>
                  {scannedAwbs.length > 0 && (
                    <Button onClick={() => setScannedAwbs([])}>
                      Clear Scans
                    </Button>
                  )}
                </InlineStack>
              </div>
            </BlockStack>
          </Card>

          {/* Filter & Manifest Summary */}
          <Card>
            <BlockStack gap="300">
              <InlineStack align="space-between" blockAlign="end" wrap>
                <div style={{ minWidth: "240px" }}>
                  <Select
                    label="Filter Manifest by Courier"
                    options={[
                      { label: "All Couriers", value: "ALL" },
                      { label: "Leopards Courier", value: "Leopards" },
                      { label: "Trax Logistics", value: "Trax" },
                      { label: "PostEx", value: "PostEx" },
                      { label: "Call Courier", value: "Call" },
                    ]}
                    value={courierFilter}
                    onChange={setCourierFilter}
                  />
                </div>

                <InlineStack gap="400" wrap>
                  <Text as="span" variant="bodyMd">
                    <strong>Total Parcels:</strong> {filteredOrders.length}
                  </Text>
                  <Text as="span" variant="bodyMd">
                    <strong>Total Weight:</strong> {totalWeightKg.toFixed(2)} kg
                  </Text>
                  <Text as="span" variant="bodyMd">
                    <strong>Total COD:</strong> {formatPkr(totalCodPkr)}
                  </Text>
                </InlineStack>
              </InlineStack>
            </BlockStack>
          </Card>

          {/* Printable Rider Handover Loadsheet (A4 Portrait) */}
          <div id="rider-loadsheet-print">
            <Card>
              {filteredOrders.length === 0 ? (
                <EmptyState
                  heading="No booked parcels ready for loadsheet"
                  image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                >
                  <p>
                    Book orders in Shipment Bookings & Dispatches first so they
                    appear here for barcode scanning and rider handover.
                  </p>
                </EmptyState>
              ) : (
                <BlockStack gap="300">
                  <InlineStack align="space-between" blockAlign="start" wrap>
                    <BlockStack gap="050">
                      <Text as="h2" variant="headingMd">
                        Daily Rider Dispatch Loadsheet (PKR)
                      </Text>
                      <Text as="p" variant="bodySm" tone="subdued">
                        Shipper AC / Name: {SHIPPER_ACC_DISPLAY} • Contact:{" "}
                        {SHIPPER_CONTACT}
                      </Text>
                      <Text as="p" variant="bodySm" tone="subdued">
                        Pickup Address: {BUSINESS_ADDRESS}
                      </Text>
                    </BlockStack>

                    <BlockStack gap="050">
                      <Text as="p" variant="bodySm">
                        <strong>Date:</strong>{" "}
                        {new Date().toISOString().slice(0, 10)}
                      </Text>
                      <Text as="p" variant="bodySm">
                        <strong>Parcels:</strong> {filteredOrders.length} •{" "}
                        <strong>COD Total:</strong> {formatPkr(totalCodPkr)}
                      </Text>
                    </BlockStack>
                  </InlineStack>

                  {/* Interactive Screen Table */}
                  <div className="screen-polaris-table">
                    <DataTable
                      columnContentTypes={[
                        "text",
                        "text",
                        "text",
                        "text",
                        "text",
                        "text",
                        "text",
                        "text",
                        "text",
                      ]}
                      headings={[
                        "#",
                        "Order ID",
                        "AWB Number",
                        "Courier",
                        "Consignee & City",
                        "Phone (923xx)",
                        "Weight",
                        "Amount (PKR)",
                        "Scan / Manifest Status",
                      ]}
                      rows={rows}
                    />
                  </div>

                  {/* Dedicated Full-Width A4 Portrait Table for Printing */}
                  <table className="a4-portrait-table">
                    <thead>
                      <tr>
                        <th style={{ width: "5%" }}>#</th>
                        <th style={{ width: "22%" }}>Order & AWB</th>
                        <th style={{ width: "28%" }}>Consignee, City & Phone</th>
                        <th style={{ width: "19%" }}>Courier & Weight</th>
                        <th style={{ width: "14%" }}>Amount (PKR)</th>
                        <th style={{ width: "12%" }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.map((order, idx) => {
                        const isScanned = scannedAwbs.includes(order.awb);
                        const loadsheetCode = order.loadsheetTag
                          ? order.loadsheetTag.split(":")[2]
                          : null;
                        const statusText = loadsheetCode
                          ? `Manifested (${loadsheetCode})`
                          : isScanned
                          ? "Scanned"
                          : "Pending";

                        return (
                          <tr key={order.id}>
                            <td>{idx + 1}</td>
                            <td>
                              <strong>{order.name}</strong>
                              <br />
                              {order.awb}
                            </td>
                            <td>
                              {order.customerName} ({order.city})
                              <br />
                              {order.phone}
                            </td>
                            <td>
                              {order.courier}
                              <br />
                              {order.weightKg.toFixed(2)} kg
                            </td>
                            <td>
                              <strong>{order.amountPkr}</strong>
                              <br />
                              {order.isCod ? "COD" : "PREPAID"}
                            </td>
                            <td>{statusText}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  <Divider />

                  <InlineStack align="space-between" wrap>
                    <Text as="p" variant="bodySm">
                      <strong>Shipper Signature:</strong> ______________________
                    </Text>
                    <Text as="p" variant="bodySm">
                      <strong>Rider Name & CNIC:</strong> ______________________
                    </Text>
                    <Text as="p" variant="bodySm">
                      <strong>Rider Signature:</strong> ______________________
                    </Text>
                  </InlineStack>
                </BlockStack>
              )}
            </Card>
          </div>
        </BlockStack>
      </Page>
    </AppProvider>
  );
}