import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { SITE_FROM_EMAIL } from "@/lib/email-sender";
import { type Checkout, paymentRedis } from "@/lib/payment-checkout";

const SUPPORT_WHATSAPP = "https://wa.me/919241532204";
const SALES_WHATSAPP_RECIPIENT = "918134047017";
const REQUEST_TIMEOUT_MS = 8000;
const LEASE_SECONDS = 90;
const INR = new Intl.NumberFormat("en-IN", {
  currency: "INR",
  style: "currency",
});

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing ${name}`);
  }
  return value;
}

async function sendWhatsApp(
  to: string,
  template: "PAYMENT" | "SALES",
  params: string[]
) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const version = process.env.WHATSAPP_GRAPH_VERSION?.trim();
  const sender = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const name = process.env[`WHATSAPP_${template}_TEMPLATE`]?.trim();
  const language =
    process.env[`WHATSAPP_${template}_TEMPLATE_LANGUAGE`]?.trim();
  if (!(token && version && sender && name && language)) {
    return;
  }

  const response = await fetch(
    `https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(sender)}/messages`,
    {
      body: JSON.stringify({
        messaging_product: "whatsapp",
        template: {
          components: [
            {
              parameters: params.map((value) => ({
                text: value,
                type: "text",
              })),
              type: "body",
            },
          ],
          language: { code: language },
          name,
        },
        to,
        type: "template",
      }),
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }
  );
  if (!response.ok) {
    throw new Error(
      `WhatsApp ${template.toLowerCase()} template returned HTTP ${response.status}`
    );
  }
}

async function sendEmail(
  to: string,
  subject: string,
  body: string,
  key: string
) {
  const resend = new Resend(required("RESEND_API_KEY"));
  const { error } = await resend.emails.send(
    { from: SITE_FROM_EMAIL, subject, text: body, to },
    { idempotencyKey: key }
  );
  if (error) {
    throw new Error(`Resend returned ${error.name}`);
  }
}

function receiptDetails(checkout: Checkout, paymentId: string) {
  const amount = INR.format(checkout.amount / 100);
  return `Course: ${checkout.courseTitle}\nPaid: ${amount}\nReceipt reference: ${checkout.receipt}\nRazorpay payment ID: ${paymentId}`;
}

const RELEASE_LEASE = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  end
  return 0
`;

export async function fulfillPayment(checkout: Checkout, paymentId: string) {
  const redis = paymentRedis();
  const stateKey = `payment-fulfillment:${paymentId}`;
  const leaseKey = `${stateKey}:lease`;
  const owner = randomUUID();

  if (!(await redis.set(leaseKey, owner, { ex: LEASE_SECONDS, nx: true }))) {
    throw new Error("Payment fulfillment is already in progress");
  }

  try {
    const completed = await redis.hgetall<Record<string, string>>(stateKey);
    async function runStep(step: string, action: () => Promise<void>) {
      if (completed?.[step]) {
        return;
      }
      await action();
      await redis.hset(stateKey, { [step]: new Date().toISOString() });
    }

    const details = receiptDetails(checkout, paymentId);
    const nextSteps = checkout.whatsappOptIn
      ? "We’ll send your course access details by email and WhatsApp once enrolment is complete."
      : "We’ll send your course access details by email once enrolment is complete.";
    const learnerWhatsApp = checkout.whatsappOptIn
      ? `WhatsApp available for this enrolment: https://wa.me/91${checkout.mobile}`
      : "Send access by email. The learner did not opt in to WhatsApp.";

    const whatsAppDetails = [
      checkout.courseTitle,
      INR.format(checkout.amount / 100),
      checkout.receipt,
    ];
    const results = await Promise.allSettled([
      runStep("whatsapp", async () => {
        if (checkout.whatsappOptIn) {
          await sendWhatsApp(
            `91${checkout.mobile}`,
            "PAYMENT",
            whatsAppDetails
          );
        }
      }),
      runStep("salesWhatsApp", () =>
        sendWhatsApp(SALES_WHATSAPP_RECIPIENT, "SALES", whatsAppDetails)
      ),
      runStep("teamEmail", () =>
        sendEmail(
          required("ADMIN_EMAIL"),
          `Enrolment required: ${checkout.courseTitle}`,
          `${details}\nLearner: ${checkout.fullName} <${checkout.email}>\nCourse slug: ${checkout.courseSlug}\n\nGrant course access in Nrich Learning and send the learner their sign-in details.\n${learnerWhatsApp}`,
          `edu-team-${paymentId}`
        )
      ),
      runStep("learnerEmail", () =>
        sendEmail(
          checkout.email,
          "Your Eduwise payment receipt",
          `Hi ${checkout.fullName},\n\nWe’ve received your payment.\n\n${details}\n\nThe Eduwise team will set up your course access. ${nextSteps}\n\nFor help, email contact@eduwise.solutions or message Ajay on WhatsApp at ${SUPPORT_WHATSAPP}.`,
          `edu-learner-${paymentId}`
        )
      ),
    ]);

    const pending = results.some((result) => result.status === "rejected");
    if (pending) {
      for (const result of results) {
        if (result.status === "rejected") {
          console.error(
            "Post-payment step failed",
            paymentId,
            result.reason instanceof Error
              ? result.reason.message
              : "Unknown error"
          );
        }
      }
      throw new Error("Payment fulfillment is incomplete");
    }
  } finally {
    await redis.eval(RELEASE_LEASE, [leaseKey], [owner]);
  }
}
