import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

const ADD_ORDER_TAGS_MUTATION = `#graphql
  mutation AddNdrOrderTags($id: ID!, $tags: [String!]!) {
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

export const action = async ({ request }: ActionFunctionArgs) => {
  try {
    const { admin } = await authenticate.admin(request);
    const body = await request.json();

    const orderId = String(body.orderId || "").trim();
    const orderName = String(body.orderName || "").trim();
    const reason = String(body.reason || "Customer Unavailable").trim();
    const actionType = String(body.actionType || "ndr").trim();

    if (!orderId) {
      return Response.json(
        { ok: false, error: "Missing order ID." },
        { status: 400 }
      );
    }

    const cleanReason = reason.replace(/[:\s]+/g, "_");
    const tagsToAdd =
      actionType === "reattempt"
        ? [`NDR:${cleanReason}`, "Reattempt:Requested"]
        : [`NDR:${cleanReason}`];

    const res = await admin.graphql(ADD_ORDER_TAGS_MUTATION, {
      variables: {
        id: orderId,
        tags: tagsToAdd,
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

    return Response.json({
      ok: true,
      message:
        actionType === "reattempt"
          ? `Re-attempt scheduled for ${orderName} (${reason}) and tagged in Shopify.`
          : `NDR status (${reason}) logged for ${orderName} in Shopify.`,
    });
  } catch (err) {
    console.error("NDR action error:", err);
    return Response.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update NDR status.",
      },
      { status: 400 }
    );
  }
};