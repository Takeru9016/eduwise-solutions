import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { redis, send } = vi.hoisted(() => ({
  redis: {
    eval: vi.fn(),
    get: vi.fn(),
    hgetall: vi.fn(),
    hset: vi.fn(),
    set: vi.fn(),
  },
  send: vi.fn(),
}));

vi.mock("@upstash/redis", () => ({
  Redis: class {
    eval = redis.eval;
    get = redis.get;
    hgetall = redis.hgetall;
    hset = redis.hset;
    set = redis.set;
  },
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const settings = {
  ADMIN_EMAIL: "team@example.com",
  LMS_ENROLLMENT_TOKEN: "test-bridge",
  LMS_ENROLLMENT_URL: "https://enrollment.example.com/",
  RAZORPAY_WEBHOOK_SECRET: "test-secret",
  RESEND_API_KEY: "test-resend",
  UPSTASH_REDIS_REST_TOKEN: "test-redis",
  UPSTASH_REDIS_REST_URL: "https://redis.example.com",
  WHATSAPP_ACCESS_TOKEN: "test-whatsapp",
  WHATSAPP_GRAPH_VERSION: "v25.0",
  WHATSAPP_PAYMENT_TEMPLATE: "receipt",
  WHATSAPP_PAYMENT_TEMPLATE_LANGUAGE: "en",
  WHATSAPP_PHONE_NUMBER_ID: "123",
};

const checkout = {
  amount: 123_450,
  courseSlug: "devops",
  courseTitle: "DevOps",
  email: "learner@example.com",
  fullName: "Test Learner",
  mobile: "9000000000",
  receipt: "edu_123",
  whatsappOptIn: true,
};

const fetchProvider = vi.fn();

function capturedRequest({
  amount = checkout.amount,
  secret = settings.RAZORPAY_WEBHOOK_SECRET,
  event = "payment.captured",
} = {}) {
  const body = JSON.stringify({
    event,
    payload: {
      payment: {
        entity: {
          amount,
          currency: "INR",
          id: "pay_123",
          order_id: "order_123",
          status: "captured",
        },
      },
    },
  });
  return new Request("http://localhost/api/razorpay/webhook", {
    body,
    headers: {
      "X-Razorpay-Signature": createHmac("sha256", secret)
        .update(body)
        .digest("hex"),
    },
    method: "POST",
  });
}

describe("Razorpay post-payment fulfillment", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    for (const [key, value] of Object.entries(settings)) {
      vi.stubEnv(key, value);
    }
    vi.stubGlobal("fetch", fetchProvider);
    const completed: Record<string, string> = {};
    redis.get.mockResolvedValue(checkout);
    redis.set.mockResolvedValue("OK");
    redis.hgetall.mockImplementation(async () => ({ ...completed }));
    redis.hset.mockImplementation((_key, steps) => {
      Object.assign(completed, steps);
      return Promise.resolve(1);
    });
    send.mockResolvedValue({ error: null });
    fetchProvider.mockImplementation(
      async () => new Response(null, { status: 204 })
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("requires a signed capture for the recorded amount before any side effect", async () => {
    expect((await POST(capturedRequest({ secret: "invalid" }))).status).toBe(
      400
    );
    expect(
      await (
        await POST(capturedRequest({ event: "payment.authorized" }))
      ).json()
    ).toEqual({ status: "ignored" });
    expect(await (await POST(capturedRequest({ amount: 1 }))).json()).toEqual({
      status: "amount_mismatch",
    });
    expect(fetchProvider).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("grants access and sends both emails plus an opted-in WhatsApp confirmation once", async () => {
    expect((await POST(capturedRequest())).status).toBe(200);
    expect((await POST(capturedRequest())).status).toBe(200);
    expect(fetchProvider).toHaveBeenCalledTimes(2);
    expect(fetchProvider).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": "eduwise-enrollment-pay_123",
        }),
      })
    );
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("https://learner.eduwise.solutions/"),
        to: checkout.email,
      }),
      { idempotencyKey: "edu-learner-pay_123" }
    );
  });

  it("retries failed enrollment, waits to send the learner email, and honors WhatsApp opt-out", async () => {
    redis.get.mockResolvedValue({ ...checkout, whatsappOptIn: false });
    fetchProvider.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect((await POST(capturedRequest())).status).toBe(503);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: settings.ADMIN_EMAIL }),
      { idempotencyKey: "edu-team-pay_123" }
    );

    expect((await POST(capturedRequest())).status).toBe(200);
    expect(fetchProvider).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("asks Razorpay to retry if a concurrent delivery holds the lease", async () => {
    redis.set.mockResolvedValue(null);
    expect((await POST(capturedRequest())).status).toBe(503);
    expect(fetchProvider).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
