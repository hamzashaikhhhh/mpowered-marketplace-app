import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  try {
    await authenticate.admin(request);
    const body = await request.json();
    const intent = String(body.intent || "create").trim();

    if (intent === "delete") {
      const id = String(body.id || "").trim();
      if (!id) {
        return Response.json(
          { ok: false, error: "Missing rule ID." },
          { status: 400 }
        );
      }

      await prisma.courierRule.delete({ where: { id } });
      return Response.json({ ok: true });
    }

    const trigger = String(body.trigger || "Parcel Weight (kg)").trim();
    const operator = String(body.operator || "Greater than (>)").trim();
    const value = String(body.value || "").trim();
    const courier = String(body.courier || "Leopards Courier").trim();

    if (!value) {
      return Response.json(
        { ok: false, error: "Enter a rule condition value first." },
        { status: 400 }
      );
    }

    const condition = `${trigger} ${operator} ${value}`.trim();

    const created = await prisma.courierRule.create({
      data: {
        condition,
        courier,
      },
    });

    return Response.json({ ok: true, rule: created });
  } catch (err) {
    console.error("Rule save error:", err);
    return Response.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to save rule.",
      },
      { status: 500 }
    );
  }
};