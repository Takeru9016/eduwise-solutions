import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { SITE_FROM_EMAIL } from "@/lib/email-sender";
import { type Checkout, paymentRedis } from "@/lib/payment-checkout";

const LEARNER_PORTAL = "https://learner.eduwise.solutions/";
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

async function enroll(checkout: Checkout, paymentId: string) {
  const url = new URL(required("LMS_ENROLLMENT_URL"));
  if (url.protocol !== "https:") {
    throw new Error("LMS enrollment endpoint must use HTTPS");
  }
  const response = await fetch(url, {
    body: JSON.stringify({
      courseSlug: checkout.courseSlug,
      email: checkout.email,
      fullName: checkout.fullName,
      paymentId,
    }),
    headers: {
      Authorization: `Bearer ${required("LMS_ENROLLMENT_TOKEN")}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `eduwise-enrollment-${paymentId}`,
    },
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (
    response.status !== 200 &&
    response.status !== 201 &&
    response.status !== 204
  ) {
    throw new Error(`LMS enrollment returned HTTP ${response.status}`);
  }
}

async function sendWhatsApp(checkout: Checkout) {
  if (!checkout.whatsappOptIn) {
    return;
  }
  const params = [
    checkout.courseTitle,
    INR.format(checkout.amount / 100),
    checkout.receipt,
  ];
  const version = encodeURIComponent(required("WHATSAPP_GRAPH_VERSION"));
  const sender = encodeURIComponent(required("WHATSAPP_PHONE_NUMBER_ID"));
  const response = await fetch(
    `https://graph.facebook.com/${version}/${sender}/messages`,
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
          language: { code: required("WHATSAPP_PAYMENT_TEMPLATE_LANGUAGE") },
          name: required("WHATSAPP_PAYMENT_TEMPLATE"),
        },
        to: `91${checkout.mobile}`,
        type: "template",
      }),
      headers: {
        Authorization: `Bearer ${required("WHATSAPP_ACCESS_TOKEN")}`,
        "Content-Type": "application/json",
      },
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }
  );
  if (!response.ok) {
    throw new Error(`WhatsApp returned HTTP ${response.status}`);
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
    const results = await Promise.allSettled([
      runStep("whatsapp", () => sendWhatsApp(checkout)),
      runStep("teamEmail", () =>
        sendEmail(
          required("ADMIN_EMAIL"),
          `New course sale: ${checkout.courseTitle}`,
          `${details}\nLearner: ${checkout.fullName} <${checkout.email}>`,
          `edu-team-${paymentId}`
        )
      ),
      (async () => {
        await runStep("lms", () => enroll(checkout, paymentId));
        await runStep("learnerEmail", () =>
          sendEmail(
            checkout.email,
            "Your Eduwise receipt and course access",
            `Hi ${checkout.fullName},\n\n${details}\n\nYou're enrolled. Sign in to the learner portal using your checkout email:\n${LEARNER_PORTAL}\n\nFor help, email contact@eduwise.solutions.`,
            `edu-learner-${paymentId}`
          )
        );
      })(),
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
