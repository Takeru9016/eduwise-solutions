# Razorpay post-payment workflow

Configure Razorpay Test mode to send `payment.captured` events to
`/api/razorpay/webhook` on a publicly reachable deployment. Set the matching
`RAZORPAY_WEBHOOK_SECRET`. Use separate Razorpay and Redis credentials for
test and live environments.

Checkout uses its existing flow until `PAYMENT_FULFILLMENT_ENABLED=true` is
set for a deployment. After verifying the providers in a Test mode deployment,
register the Production mode webhook and configure the production settings
before enabling the flag and redeploying. If a required setting is missing
after activation, checkout returns 503 before creating an order. Removing
the flag restores the existing checkout for new buyers. The webhook can
still process or replay previously tracked orders.

Checkout reads the course price from Sanity and stores the order, course, buyer
details and WhatsApp preference in Upstash Redis for 90 days. The webhook
verifies the raw-body signature and matches the captured INR amount to the
stored checkout. Orders created before this integration have no checkout record
and are acknowledged without automated fulfilment.

- **Nrich Learning.** Set `LMS_ENROLLMENT_URL` to an HTTPS enrolment bridge
  and `LMS_ENROLLMENT_TOKEN` to its bearer credential. The bridge receives
  `{ courseSlug, email, fullName, paymentId }` and the header
  `Idempotency-Key: eduwise-enrollment-<paymentId>`. It must map the site
  slug to an actual Nrich course ID, provision or find the learner and grant
  access. Return HTTP 200, 201 or 204 only after access is confirmed, including
  for a replay of a completed enrolment. Eduwise's Nrich API contract,
  credentials and course mappings are needed to deploy this bridge.
- **Resend.** Set `RESEND_API_KEY` and `ADMIN_EMAIL`. The team gets a new sale
  alert. The buyer gets the receipt details and learner portal link after
  the enrolment bridge confirms access.
- **WhatsApp.** Configure the Meta Cloud API credentials and an approved
  utility template. The template must accept three positional body parameters
  in this order — course title, formatted amount and receipt reference. The
  workflow sends only when the learner opts in at checkout.

Redis retains per-payment completion markers. The webhook returns 503 on
unfinished work so Razorpay can retry. After correcting a persistent provider
error, replay the original captured event from Razorpay while its checkout
record is retained. Resend and the LMS bridge use stable idempotency keys.
Meta Cloud API has no equivalent send key in this integration, so an ambiguous
timeout or interruption between sending and saving the checkpoint can duplicate
a WhatsApp confirmation.

In Test mode, complete a checkout with a test course, recipient and team inbox.
Check that the learner can open the course, the receipt gives the right amount
and reference, and each notification arrives. Replay the event and confirm
completed steps stay complete. Repeat with WhatsApp consent unchecked.

Provider references include [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/),
[Resend idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys)
and [Meta WhatsApp templates](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-message-templates/).
