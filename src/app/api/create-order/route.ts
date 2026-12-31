import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { z } from "zod";
import {
  checkoutKey,
  checkoutSchema,
  paymentRedis,
} from "@/lib/payment-checkout";
import {
  isPaymentFulfillmentEnabled,
  missingPaymentFulfillmentSettings,
} from "@/lib/payment-fulfillment-config";
import { uncachedClient } from "@/sanity/lib/client";

const CHECKOUT_TTL_SECONDS = 90 * 24 * 60 * 60;
const CHECKOUT_COURSE_QUERY = `*[_type == "course" &&
  slug.current == $slug && enrolmentMode != "counselling"][0]{
  "courseTitle": title, price
}`;

const existingCheckoutSchema = z.object({
  amount: z.number().positive(),
});

function createOrder(amount: number, receipt: string) {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret } =
    process.env;
  if (!(keyId && keySecret)) {
    throw new Error("Razorpay unavailable");
  }
  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  return razorpay.orders.create({ amount, currency: "INR", receipt });
}

async function createExistingCheckout(body: unknown) {
  const existing = existingCheckoutSchema.safeParse(body);
  const amount = Math.round((existing.data?.amount ?? 0) * 100);
  if (!(Number.isSafeInteger(amount) && amount > 0)) {
    return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
  }
  const order = await createOrder(amount, `receipt_${Date.now()}`);
  return NextResponse.json({ order });
}

async function createTrackedCheckout(body: unknown) {
  const checkout = checkoutSchema.safeParse(body);
  if (!checkout.success) {
    return NextResponse.json(
      { error: "Invalid checkout details" },
      { status: 400 }
    );
  }

  const missing = missingPaymentFulfillmentSettings();
  if (missing.length > 0) {
    console.error("Payment fulfillment settings are missing", missing);
    return NextResponse.json(
      { error: "Online enrolment is temporarily unavailable" },
      { status: 503 }
    );
  }

  const course = await uncachedClient.fetch<{
    courseTitle: string;
    price: number;
  } | null>(
    CHECKOUT_COURSE_QUERY,
    { slug: checkout.data.courseSlug },
    { cache: "no-store" }
  );
  const amount = Math.round((course?.price ?? 0) * 100);
  if (!(course?.courseTitle && Number.isSafeInteger(amount) && amount > 0)) {
    return NextResponse.json({ error: "Course unavailable" }, { status: 404 });
  }

  const redis = paymentRedis();
  const receipt = `edu_${randomUUID()}`;
  const order = await createOrder(amount, receipt);
  await redis.set(
    checkoutKey(order.id),
    { ...checkout.data, amount, courseTitle: course.courseTitle, receipt },
    { ex: CHECKOUT_TTL_SECONDS }
  );

  return NextResponse.json({ fulfillmentEnabled: true, order });
}

export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  try {
    if (!isPaymentFulfillmentEnabled()) {
      return await createExistingCheckout(body);
    }
    return await createTrackedCheckout(body);
  } catch {
    console.error("Could not create course checkout");
    return NextResponse.json(
      { error: "Error creating order" },
      { status: 500 }
    );
  }
}
