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
  RAZORPAY_WEBHOOK_SECRET: "test-secret",
  RESEND_API_KEY: "test-resend",
  UPSTASH_REDIS_REST_TOKEN: "test-redis",
  UPSTASH_REDIS_REST_URL: "https://redis.example.com",
};

const whatsappSettings = {
  WHATSAPP_ACCESS_TOKEN: "test-whatsapp",
  WHATSAPP_GRAPH_VERSION: "v25.0",
  WHATSAPP_PAYMENT_TEMPLATE: "receipt",
  WHATSAPP_PAYMENT_TEMPLATE_LANGUAGE: "en",
  WHATSAPP_PHONE_NUMBER_ID: "123",
  WHATSAPP_SALES_TEMPLATE: "new_sale",
  WHATSAPP_SALES_TEMPLATE_LANGUAGE: "en",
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
    for (const key of Object.keys(whatsappSettings)) {
      vi.stubEnv(key, "");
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

  it("sends a receipt and manual enrolment alert once without LMS or WhatsApp API credentials", async () => {
    expect((await POST(capturedRequest())).status).toBe(200);
    expect((await POST(capturedRequest())).status).toBe(200);
    expect(fetchProvider).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Your Eduwise payment receipt",
        text: expect.stringContaining("https://wa.me/919241532204"),
        to: checkout.email,
      }),
      { idempotencyKey: "edu-learner-pay_123" }
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Enrolment required: DevOps",
        text: expect.stringContaining("https://wa.me/919000000000"),
        to: settings.ADMIN_EMAIL,
      }),
      { idempotencyKey: "edu-team-pay_123" }
    );
  });

  it("retries a failed receipt without repeating the team alert or including a WhatsApp link for an opted-out learner", async () => {
    redis.get.mockResolvedValue({ ...checkout, whatsappOptIn: false });
    send.mockImplementation(async ({ to }) => {
      if (to === checkout.email) {
        return { error: { name: "temporary_error" } };
      }
      return { error: null };
    });
    expect((await POST(capturedRequest())).status).toBe(503);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("did not opt in to WhatsApp"),
        to: settings.ADMIN_EMAIL,
      }),
      { idempotencyKey: "edu-team-pay_123" }
    );

    send.mockResolvedValue({ error: null });
    expect((await POST(capturedRequest())).status).toBe(200);
    expect(fetchProvider).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ to: checkout.email }),
      { idempotencyKey: "edu-learner-pay_123" }
    );
  });

  it("sends each WhatsApp template to its intended recipient once", async () => {
    for (const [key, value] of Object.entries(whatsappSettings)) {
      vi.stubEnv(key, value);
    }
    expect((await POST(capturedRequest())).status).toBe(200);
    expect((await POST(capturedRequest())).status).toBe(200);
    expect(fetchProvider).toHaveBeenCalledTimes(2);
    const messages = fetchProvider.mock.calls.map(([url, request]) => {
      expect(url).toBe("https://graph.facebook.com/v25.0/123/messages");
      return JSON.parse(request.body);
    });
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          template: expect.objectContaining({ name: "receipt" }),
          to: "919000000000",
        }),
        expect.objectContaining({
          template: expect.objectContaining({ name: "new_sale" }),
          to: "918134047017",
        }),
      ])
    );
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("still alerts sales when the learner opts out of WhatsApp", async () => {
    for (const [key, value] of Object.entries(whatsappSettings)) {
      vi.stubEnv(key, value);
    }
    redis.get.mockResolvedValue({ ...checkout, whatsappOptIn: false });
    expect((await POST(capturedRequest())).status).toBe(200);
    expect(fetchProvider).toHaveBeenCalledExactlyOnceWith(
      "https://graph.facebook.com/v25.0/123/messages",
      expect.objectContaining({
        body: expect.stringContaining('"to":"918134047017"'),
      })
    );
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("asks Razorpay to retry if a concurrent delivery holds the lease", async () => {
    redis.set.mockResolvedValue(null);
    expect((await POST(capturedRequest())).status).toBe(503);
    expect(fetchProvider).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
