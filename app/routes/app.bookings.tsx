import { useState } from "react";
import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData, useRevalidator, useNavigate } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import {
  AppProvider,
  Page,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Banner,
  DataTable,
  Badge,
  Button,
  Checkbox,
  EmptyState,
} from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

interface FormattedOrder {
  id: string;
  numericId: string;
  name: string;
  customerName: string;
  city: string;
  phone: string;
  amountNum: number;
  amountPkr: string;
  financialStatus: string;
  isCod: boolean;
  weightGrams: number;
  assignedCourier: string;
  bookedTag: string | null;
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

function matchCourierRule(
  rules: Array<{ condition: string; courier: string }>,
  order: { city: string; weightGrams: number; amount: number; isCod: boolean }
): string {
  const orderCity = order.city.trim().toLowerCase();

  for (const rule of rules) {
    const cond = rule.condition.toLowerCase().trim();
    const weightKg = order.weightGrams / 1000;

    if (cond.includes("destination city") || cond.includes("city")) {
      const parts = cond.split(/\)\s+/);
      const targetCity = (parts.length > 1 ? parts[parts.length - 1] : cond.split(/=|contains/i).pop() || "")
        .trim()
        .toLowerCase();

      if (targetCity && orderCity) {
        if (cond.includes("less than") || cond.includes("greater than")) {
          if (orderCity.includes(targetCity) || targetCity.includes(orderCity)) {
            return rule.courier;
          }
        } else if (orderCity === targetCity || orderCity.includes(targetCity)) {
          return rule.courier;
        }
      }
    }

    if (cond.includes("payment method") || cond.includes("cod")) {
      if (order.isCod && (cond.includes("cod") || cond.includes("cash"))) {
        return rule.courier;
      }
    }

    const numMatch = cond.match(/(\d+(\.\d+)?)/);
    const threshold = numMatch ? parseFloat(numMatch[1]) : 0;

    if (cond.includes("parcel weight") || cond.includes("weight")) {
      if (cond.includes("<") || cond.includes("less than")) {
        if (weightKg < threshold) return rule.courier;
      } else if (cond.includes(">") || cond.includes("greater than")) {
        if (weightKg > threshold) return rule.courier;
      } else if (cond.includes("=") || cond.includes("equals")) {
        if (weightKg === threshold) return rule.courier;
      }
    }

    if (cond.includes("order amount") || cond.includes("amount") || cond.includes("pkr")) {
      if (cond.includes(">") || cond.includes("greater than")) {
        if (order.amount > threshold) return rule.courier;
      } else if (cond.includes("<") || cond.includes("less than")) {
        if (order.amount < threshold) return rule.courier;
      } else if (cond.includes("=") || cond.includes("equals")) {
        if (order.amount === threshold) return rule.courier;
      }
    }
  }

  return "Leopards Courier";
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);

  const [rules, settings, response] = await Promise.all([
    prisma.courierRule.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.courierSettings.findUnique({ where: { shop: session.shop } }),
    admin.graphql(`
      query GetUnfulfilledOrders {
        orders(first: 25, query: "fulfillment_status:unfulfilled", sortKey: CREATED_AT, reverse: true) {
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
    `),
  ]);

  const json = await response.json();
  const edges = json?.data?.orders?.edges || [];

  const orders: FormattedOrder[] = edges.map(({ node }: any) => {
    const city = node.shippingAddress?.city || "Unknown City";
    const rawPhone = node.shippingAddress?.phone || "";
    const amountNum = parseFloat(node.totalPriceSet?.shopMoney?.amount || "0");
    const weightGrams = Number(node.totalWeight || 500);
    const isCod = node.displayFinancialStatus !== "PAID";
    const tags: string[] = node.tags || [];
    const bookedTag = tags.find((t) => t.startsWith("Booked:")) || null;
    const numericId = String(node.id).split("/").pop() || "";

    return {
      id: node.id,
      numericId,
      name: node.name,
      customerName: node.shippingAddress?.name || "Guest Customer",
      city,
      phone: normalizePkPhone(rawPhone),
      amountNum,
      amountPkr: formatPkr(amountNum),
      financialStatus: isCod ? "COD" : "PREPAID",
      isCod,
      weightGrams,
      assignedCourier: matchCourierRule(rules, {
        city,
        weightGrams,
        amount: amountNum,
        isCod,
      }),
      bookedTag,
    };
  });

  return {
    orders,
    rulesCount: rules.length,
    hasSettings: Boolean(settings),
  };
};

export default function BookingsPage() {
  const { orders, rulesCount } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const shopify = useAppBridge();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bookingOrderId, setBookingOrderId] = useState<string | null>(null);
  const [isBulkBooking, setIsBulkBooking] = useState(false);
  const [bannerState, setBannerState] = useState<{
    tone: "success" | "critical";
    message: string;
  } | null>(null);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBookOrders = async (targets: FormattedOrder[], isBulk = false) => {
    if (isBulk) {
      setIsBulkBooking(true);
    } else if (targets[0]) {
      setBookingOrderId(targets[0].id);
    }
    setBannerState(null);

    try {
      const token = await shopify.idToken();
      const response = await fetch("/app/bookings/book", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orders: targets.map((o) => ({
            orderId: o.id,
            orderName: o.name,
            courier: o.assignedCourier,
            customerName: o.customerName,
            city: o.city,
            phone: o.phone,
            amountPkr: o.amountNum,
            isCod: o.isCod,
          })),
        }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        throw new Error(
          result?.error || `Booking failed with status ${response.status}`
        );
      }

      setBannerState({
        tone: "success",
        message: result.message,
      });
      setSelectedIds([]);
      revalidator.revalidate();
    } catch (err) {
      setBannerState({
        tone: "critical",
        message: err instanceof Error ? err.message : "Failed to book AWB.",
      });
    } finally {
      setIsBulkBooking(false);
      setBookingOrderId(null);
    }
  };

  const selectedUnbookedOrders = orders.filter(
    (o) => selectedIds.includes(o.id) && !o.bookedTag
  );

  const firstBookedOrder = orders.find((o) => Boolean(o.bookedTag));

  const rows = orders.map((order) => {
    const isBooked = Boolean(order.bookedTag);
    const awbDisplay = order.bookedTag ? order.bookedTag.split(":")[2] : null;
    const isRowBooking = bookingOrderId === order.id;

    return [
      <Checkbox
        key={`${order.id}-check`}
        label={`Select ${order.name}`}
        labelHidden
        checked={selectedIds.includes(order.id)}
        onChange={() => toggleSelect(order.id)}
      />,
      <Text as="span" fontWeight="bold" key={`${order.id}-name`}>
        {order.name}
      </Text>,
      `${order.customerName} (${order.city})`,
      order.phone,
      `${order.amountPkr} (${order.financialStatus})`,
      <Badge tone="info" key={`${order.id}-courier`}>
        {order.assignedCourier}
      </Badge>,
      isBooked ? (
        <Badge tone="success" key={`${order.id}-status`}>
          {`Booked • ${awbDisplay}`}
        </Badge>
      ) : (
        <Badge tone="attention" key={`${order.id}-status`}>
          Unbooked
        </Badge>
      ),
      isBooked ? (
        <InlineStack gap="100" key={`${order.id}-actions`}>
          <Button
            size="micro"
            onClick={() => navigate(`/awb/${order.numericId}`)}
          >
            Print AWB
          </Button>
        </InlineStack>
      ) : (
        <Button
          size="micro"
          variant="primary"
          loading={isRowBooking}
          onClick={() => handleBookOrders([order], false)}
          key={`${order.id}-btn`}
        >
          Book AWB
        </Button>
      ),
    ];
  });

  return (
    <AppProvider i18n={enTranslations}>
      <Page
        title="Shipment Bookings & Dispatches"
        primaryAction={{
          content:
            selectedUnbookedOrders.length > 0
              ? `Bulk Book Selected (${selectedUnbookedOrders.length})`
              : "Bulk Book Selected",
          disabled: selectedUnbookedOrders.length === 0,
          loading: isBulkBooking,
          onAction: () => handleBookOrders(selectedUnbookedOrders, true),
        }}
        secondaryActions={[
          {
            content: "Print AWB",
            disabled: !firstBookedOrder,
            onAction: () => {
              if (firstBookedOrder) {
                navigate(`/awb/${firstBookedOrder.numericId}`);
              }
            },
          },
        ]}
      >
        <BlockStack gap="400">
          {bannerState && (
            <Banner tone={bannerState.tone}>{bannerState.message}</Banner>
          )}

          <Banner tone="info">
            Showing live unfulfilled orders from Shopify ({orders.length} found) in
            PKR. Active routing rules evaluated: {rulesCount}.
          </Banner>

          <Card>
            {orders.length === 0 ? (
              <EmptyState
                heading="No unfulfilled orders found"
                image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
              >
                <p>
                  Create a test order in your Shopify Admin to test automated
                  routing and AWB booking.
                </p>
              </EmptyState>
            ) : (
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Unfulfilled Orders Ready for Dispatch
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
                    "text",
                  ]}
                  headings={[
                    "",
                    "Order #",
                    "Customer & City",
                    "Phone (923xx)",
                    "Amount (PKR)",
                    "Assigned Courier",
                    "Status",
                    "Action",
                  ]}
                  rows={rows}
                />
              </BlockStack>
            )}
          </Card>
        </BlockStack>
      </Page>
    </AppProvider>
  );
}