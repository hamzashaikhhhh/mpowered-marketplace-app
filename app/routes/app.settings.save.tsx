import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  try {
    const { session } = await authenticate.admin(request);
    const body = await request.json();

    const data = {
      leopardsApiKey: String(body.leopardsApiKey || "").trim(),
      leopardsApiPassword: String(body.leopardsApiPassword || "").trim(),
      traxApiKey: String(body.traxApiKey || "").trim(),
      postexToken: String(body.postexToken || "").trim(),
      callCourierCode: String(body.callCourierCode || "").trim(),
    };

    await prisma.courierSettings.upsert({
      where: { shop: session.shop },
      update: data,
      create: {
        shop: session.shop,
        ...data,
      },
    });

    return Response.json({ ok: true });
  } catch (err) {
    console.error("CourierSettings save error:", err);
    return Response.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to save courier settings.",
      },
      { status: 500 }
    );
  }
};