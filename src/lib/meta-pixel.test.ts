import { afterEach, describe, expect, it, vi } from "vitest";
import { trackMetaLead } from "./meta-pixel";

afterEach(() => {
  window.fbq = undefined;
});

describe("trackMetaLead", () => {
  it("sends one Lead with the form name and given event id", () => {
    const fbq = vi.fn();
    window.fbq = fbq;
    trackMetaLead("Course Form", "event-1");
    expect(fbq).toHaveBeenCalledExactlyOnceWith(
      "track",
      "Lead",
      { content_name: "Course Form" },
      { eventID: "event-1" }
    );
  });

  it("creates a different event id for each lead", () => {
    const fbq = vi.fn();
    window.fbq = fbq;
    trackMetaLead("Popup Form");
    trackMetaLead("Popup Form");
    const [first, second] = fbq.mock.calls.map((call) => call[3].eventID);
    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
  });

  it("does not throw when the pixel is missing or fails", () => {
    expect(() => trackMetaLead("Popup Form")).not.toThrow();
    window.fbq = () => {
      throw new Error("blocked");
    };
    expect(() => trackMetaLead("Popup Form")).not.toThrow();
  });
});
