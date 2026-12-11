# Razorpay post-payment workflow

Configure Razorpay to send `payment.captured` events to
`/api/razorpay/webhook` on a publicly reachable deployment. Set the matching
`RAZORPAY_WEBHOOK_SECRET`. Use separate Razorpay and Redis credentials for
test and live environments.

Checkout uses its existing flow until `PAYMENT_FULFILLMENT_ENABLED=true` is
set for a deployment. Configure the webhook, Upstash Redis, `RESEND_API_KEY`
and `ADMIN_EMAIL` before enabling the flag and redeploying. If a required
setting is missing after activation, checkout returns 503 before creating
an order. Removing the flag restores the existing checkout for new buyers.
The webhook can still process or replay previously tracked orders.

Checkout reads the course price from Sanity and stores the order, course,
learner details and WhatsApp preference in Upstash Redis for 90 days. The
webhook verifies the raw-body signature and matches the captured INR amount
to the stored checkout. Orders created before activation have no checkout
record and are acknowledged without automated fulfilment.

- **Learner receipt.** Resend sends the amount, course and payment reference
  after capture. The receipt explains that the Eduwise team will set up
  access and lists Ajay at +91 92415 32204 for WhatsApp learner support.
- **Team alert and enrolment.** The team inbox receives the course, receipt
  and learner contact details. The team grants access in Nrich Learning,
  emails the sign-in details, and follows up by WhatsApp when the learner
  opted in at checkout. The alert includes a click-to-chat link for those
  learners.
- **WhatsApp payment confirmation.** Use the Meta Phone Number ID for
  +91 91487 74540. Set the token, Graph API version, approved payment
  template name and language using the keys in `.env.example`.
  Learners receive this confirmation when they opted in.
- **WhatsApp sales alert.** The same Cloud API sender can use a separate
  approved sales template to alert +91 81340 47017. Configure
  `WHATSAPP_SALES_TEMPLATE` and `WHATSAPP_SALES_TEMPLATE_LANGUAGE` and
  ensure the sales number has opted in. The sales alert is independent
  of the learner’s preference. It includes the course, amount and receipt
  reference. The team email carries the learner’s contact information.

Both approved templates use three positional body parameters in order
— course title, formatted amount, and receipt reference. Configure the
shared sender settings and the template settings for each channel to
enable that channel. Email delivery works without Meta configuration.

Redis retains per-payment completion markers. The webhook returns 503 when
a delivery needs retrying. After correcting a persistent provider error,
replay the original captured event from Razorpay while its checkout record
is retained. Resend uses stable idempotency keys. An interruption between
Meta accepting a request and the app saving its checkpoint can duplicate an
automated WhatsApp confirmation.

In Razorpay Test mode, complete a checkout with a test course and recipient.
Check that the correct receipt and enrolment alert arrive, replay the event,
and confirm completed steps stay complete. Repeat with WhatsApp consent
unchecked. Verify the team can grant access and share the sign-in details.

See the [Razorpay webhook setup guide](https://razorpay.com/docs/webhooks/setup-edit-payments/),
[Resend idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys)
and [Meta WhatsApp templates](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-message-templates/).
