declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * Reports a Meta "Lead" for an enquiry the backend has accepted. Call it only
 * after a successful response, never on click, so failed attempts are not
 * counted. Conversions API with Meta relays pixel events from Meta's side, so
 * no separate server call is needed. Never pass personal details here.
 */
export function trackMetaLead(
  formName: string,
  eventId: string = crypto.randomUUID()
): void {
  try {
    window.fbq?.(
      "track",
      "Lead",
      { content_name: formName },
      { eventID: eventId }
    );
  } catch {
    // Tracking must never affect a lead that is already saved.
  }
}
