import { Redis } from "@upstash/redis";
import { z } from "zod";

export const checkoutSchema = z.object({
  courseSlug: z.string().trim().min(1).max(160),
  email: z.email().max(254),
  fullName: z.string().trim().min(1).max(150),
  mobile: z.string().regex(/^\d{10}$/),
  whatsappOptIn: z.boolean(),
});

export type Checkout = z.infer<typeof checkoutSchema> & {
  amount: number;
  courseTitle: string;
  receipt: string;
};

export function paymentRedis() {
  const { UPSTASH_REDIS_REST_TOKEN: token, UPSTASH_REDIS_REST_URL: url } =
    process.env;
  if (!(token && url)) {
    throw new Error("Payment storage is unavailable");
  }
  return new Redis({ token, url });
}

export function checkoutKey(orderId: string) {
  return `checkout:${orderId}`;
}
