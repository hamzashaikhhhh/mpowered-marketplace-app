import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

const TAG_LOADSHEET_MUTATION = `#graphql
  mutation TagLoadsheetOrders($id: ID!, $tags: [String!]!) {
    tagsAdd(id: $id, tags: $tags) {
      node {
        id
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export async function runLoadsheetAction(request: Request) {
  try {
    const { admin } = await authenticate.admin(request);
    const body = await request.json();

    const orderIds: string[] = Array.isArray(body.orderIds)
      ? body.orderIds.map((id: unknown) => String(id).trim()).filter(Boolean)
      : [];
    const courier = String(body.courier || "Leopards Courier").trim();
    const loadsheetId = String(
      body.loadsheetId || `LS-${new Date().toISOString().slice(0, 10)}`
    ).trim();

    if (orderIds.length === 0) {
      return Response.json(
        { ok: false, error: "No booked orders selected for loadsheet." },
        { status: 400 }
      );
    }

    const cleanCourier = courier.replace(/\s+/g, "_");
    const tagValue = `Loadsheet:${cleanCourier}:${loadsheetId}`;

    for (const orderId of orderIds) {
      const res = await admin.graphql(TAG_LOADSHEET_MUTATION, {
        variables: {
          id: orderId,
          tags: [tagValue],
        },
      });

      const json = (await res.json()) as {
        data?: {
          tagsAdd?: {
            node?: { id: string } | null;
            userErrors?: Array<{ field?: string[] | null; message: string }>;
          } | null;
        };
        errors?: Array<{ message: string }>;
      };

      if (json.errors?.length) {
        return Response.json(
          { ok: false, error: json.errors.map((e) => e.message).join(", ") },
          { status: 403 }
        );
      }

      const userErrors = json.data?.tagsAdd?.userErrors || [];
      if (userErrors.length > 0) {
        return Response.json(
          { ok: false, error: userErrors.map((e) => e.message).join(", ") },
          { status: 400 }
        );
      }
    }

    return Response.json({
      ok: true,
      loadsheetId,
      message: `Loadsheet ${loadsheetId} generated for ${courier} (${orderIds.length} parcel${orderIds.length === 1 ? "" : "s"}) and tagged in Shopify.`,
    });
  } catch (err) {
    console.error("Loadsheet error:", err);
    return Response.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Failed to generate loadsheet.",
      },
      { status: 400 }
    );
  }
}

export const action = async ({ request }: ActionFunctionArgs) => {
  return runLoadsheetAction(request);
};