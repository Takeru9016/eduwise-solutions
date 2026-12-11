const REQUIRED_SETTINGS = [
  "ADMIN_EMAIL",
  "RAZORPAY_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "UPSTASH_REDIS_REST_TOKEN",
  "UPSTASH_REDIS_REST_URL",
];

export function isPaymentFulfillmentEnabled() {
  return process.env.PAYMENT_FULFILLMENT_ENABLED === "true";
}

export function missingPaymentFulfillmentSettings() {
  return REQUIRED_SETTINGS.filter((name) => !process.env[name]?.trim());
}
