import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  type Checkout,
  checkoutKey,
  paymentRedis,
} from "@/lib/payment-checkout";
import { fulfillPayment } from "@/lib/payment-fulfillment";

export const maxDuration = 60;

const SIGNATURE_PATTERN = /^[a-f0-9]{64}$/i;
const envelope = z.object({ event: z.string(), payload: z.unknown() });
const capturedPayment = z.object({
  payment: z.object({
    entity: z.object({
      amount: z.number().int().positive(),
      currency: z.literal("INR"),
      id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
      order_id: z.string().regex(/^order_[a-zA-Z0-9]+$/),
      status: z.literal("captured"),
    }),
  }),
});

function verified(raw: Buffer, signature: string | null, secret: string) {
  if (!(signature && SIGNATURE_PATTERN.test(signature))) {
    return false;
  }
  const expected = createHmac("sha256", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    return Response.json({ error: "Webhook unavailable" }, { status: 503 });
  }

  const raw = Buffer.from(await req.arrayBuffer());
  if (!verified(raw, req.headers.get("x-razorpay-signature"), secret)) {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  const body = await new Response(raw.toString("utf8"))
    .json()
    .catch(() => null);
  const event = envelope.safeParse(body);
  if (!event.success) {
    return Response.json({ error: "Invalid event" }, { status: 400 });
  }
  if (event.data.event !== "payment.captured") {
    return Response.json({ status: "ignored" });
  }

  const capture = capturedPayment.safeParse(event.data.payload);
  if (!capture.success) {
    return Response.json(
      { error: "Invalid captured payment" },
      { status: 400 }
    );
  }

  const payment = capture.data.payment.entity;
  try {
    const checkout = await paymentRedis().get<Checkout>(
      checkoutKey(payment.order_id)
    );
    if (!checkout) {
      return Response.json({ status: "untracked_order" });
    }
    if (checkout.amount !== payment.amount) {
      console.error("Captured payment amount mismatch", payment.id);
      return Response.json({ status: "amount_mismatch" });
    }
    await fulfillPayment(checkout, payment.id);
    return Response.json({ status: "fulfilled" });
  } catch {
    return Response.json({ error: "Fulfillment incomplete" }, { status: 503 });
  }
}
