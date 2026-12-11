import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ordersCreateMock = vi.fn();
const setMock = vi.fn();

vi.mock("@/sanity/lib/client", () => ({
  client: {
    fetch: vi.fn(async () => ({ courseTitle: "DevOps", price: 1500 })),
  },
}));

vi.mock("@upstash/redis", () => ({
  Redis: class {
    set = setMock;
  },
}));

const checkout = {
  courseSlug: "devops",
  email: "learner@example.com",
  fullName: "Test Learner",
  mobile: "9000000000",
  whatsappOptIn: true,
};

vi.mock("razorpay", () => ({
  default: class MockRazorpay {
    orders = { create: ordersCreateMock };
  },
}));

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/create-order", {
    body: JSON.stringify(body),
    method: "POST",
  });
}

describe("POST /api/create-order", () => {
  beforeEach(() => {
    ordersCreateMock.mockReset();
    setMock.mockClear();
    vi.stubEnv("PAYMENT_FULFILLMENT_ENABLED", "true");
    vi.stubEnv("LMS_ENROLLMENT_URL", "https://enroll.example.com");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.com");
    for (const key of [
      "ADMIN_EMAIL",
      "LMS_ENROLLMENT_TOKEN",
      "RAZORPAY_KEY_ID",
      "RAZORPAY_KEY_SECRET",
      "RAZORPAY_WEBHOOK_SECRET",
      "RESEND_API_KEY",
      "UPSTASH_REDIS_REST_TOKEN",
      "WHATSAPP_ACCESS_TOKEN",
      "WHATSAPP_GRAPH_VERSION",
      "WHATSAPP_PAYMENT_TEMPLATE",
      "WHATSAPP_PAYMENT_TEMPLATE_LANGUAGE",
      "WHATSAPP_PHONE_NUMBER_ID",
    ]) {
      vi.stubEnv(key, "test");
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps the existing checkout available before activation", async () => {
    vi.stubEnv("PAYMENT_FULFILLMENT_ENABLED", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    ordersCreateMock.mockResolvedValue({ amount: 150_000, id: "order_abc" });

    const { POST } = await import("./route");
    const response = await POST(makeRequest({ amount: 1500 }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      order: { amount: 150_000, id: "order_abc" },
    });
    expect(setMock).not.toHaveBeenCalled();
  });

  it("does not create a payable order after activation if a provider is unconfigured", async () => {
    vi.stubEnv("LMS_ENROLLMENT_TOKEN", "");

    const { POST } = await import("./route");
    const response = await POST(makeRequest(checkout));

    expect(response.status).toBe(503);
    expect(ordersCreateMock).not.toHaveBeenCalled();
  });

  it("rejects amount-only requests after activation", async () => {
    const { POST } = await import("./route");
    const response = await POST(makeRequest({ amount: 1500 }));

    expect(response.status).toBe(400);
    expect(ordersCreateMock).not.toHaveBeenCalled();
  });

  it("converts the rupee amount to paise before calling Razorpay", async () => {
    ordersCreateMock.mockResolvedValue({ amount: 150_000, id: "order_abc" });

    const { POST } = await import("./route");
    const response = await POST(makeRequest({ ...checkout, amount: 1 }));
    const json = await response.json();

    expect(ordersCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 150_000, currency: "INR" })
    );
    expect(setMock).toHaveBeenCalledWith(
      "checkout:order_abc",
      expect.objectContaining({ amount: 150_000, courseSlug: "devops" }),
      expect.objectContaining({ ex: expect.any(Number) })
    );
    expect(response.status).toBe(200);
    expect(json.order).toEqual({ amount: 150_000, id: "order_abc" });
  });

  it("returns a 500 when Razorpay order creation fails", async () => {
    ordersCreateMock.mockRejectedValue(new Error("razorpay down"));

    const { POST } = await import("./route");
    const response = await POST(makeRequest({ ...checkout, amount: 1 }));

    expect(response.status).toBe(500);
  });
});
