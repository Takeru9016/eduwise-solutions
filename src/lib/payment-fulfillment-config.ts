const REQUIRED_SETTINGS = [
  "ADMIN_EMAIL",
  "RAZORPAY_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "UPSTASH_REDIS_REST_TOKEN",
  "UPSTASH_REDIS_REST_URL",
];

const WHATSAPP_SETTINGS = [
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_GRAPH_VERSION",
  "WHATSAPP_PAYMENT_TEMPLATE",
  "WHATSAPP_PAYMENT_TEMPLATE_LANGUAGE",
  "WHATSAPP_PHONE_NUMBER_ID",
];

export function isPaymentFulfillmentEnabled() {
  return process.env.PAYMENT_FULFILLMENT_ENABLED === "true";
}

export function missingPaymentFulfillmentSettings() {
  return REQUIRED_SETTINGS.filter((name) => !process.env[name]?.trim());
}

export function isAutomaticWhatsAppConfigured() {
  return WHATSAPP_SETTINGS.every((name) => Boolean(process.env[name]?.trim()));
}
