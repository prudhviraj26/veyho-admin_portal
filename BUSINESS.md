# Veyho Admin business tools

## Local preview

From veyho-admin_portal/server run `npm run preview:business`. Visit http://127.0.0.1:5185 and use the temporary sign-in credentials printed in that terminal. The preview uses the existing sibling Campus checkout for PGlite dependencies. It starts a separate in-memory database, simulated Campus endpoints and a local admin API with fresh signing keys. Closing the process discards all changes. Campus writes are disabled.

## Access and workflow

- Owners manage accounts and settings. Give each person a separate account. Share the initial password privately and have them change it on Security. Role and status updates invalidate existing sessions.
- Sales manages license terms and renewal dates. The in-app reminder refreshes when a page opens and every five minutes. There are no outbound email, SMS or WhatsApp reminders.
- Finance issues one INR invoice per eligible license assignment or renewal and records cleared payments. A cancelled license excludes its unbilled terms. Issued invoices stay on record. Renewal service starts the day after the previous term. Printing supports browser Save as PDF.
- Support can list and update tickets. The Campus connection uses the inviting owner's identity. The portal activity record stores the individual member ID. School access grants remain owner-only.
- Insights reports invoice totals and recorded collections. Staff activity is based on each staff account's latest login regardless of which school was used. One staff member can appear in more than one school.

## Billing controls

Set the tax percentage under Settings. The default is zero. The invoice adds this percentage to the plan price, rounds once to paise and retains the original amount, tax and rate. The generic invoice has no jurisdiction-specific tax breakdown.

Credit notes reduce the outstanding amount and include tax. Voiding requires a fully unpaid invoice without credits. A void keeps the license term linked to the original invoice. Payment reversals apply to manual records only. These actions require a reason and preserve the original entries. They do not move funds. Monthly reports restate the original invoice or payment month after a correction.

## Optional online collection

The Razorpay adapter is disabled by default. For a future isolated provider trial set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server using test credentials. Set ENABLE_PAYMENT_LINKS=true only when that trial is authorized. No provider secrets belong in Vite variables.

Open an outstanding invoice to create a payment link for its full remaining INR balance. Share the link separately. No automatic debits, customer messages or provider refunds are initiated by the portal. An open link blocks conflicting manual payments and corrections. The server polls open links each minute in batches of 20. Collections use the reconciliation date and provider link ID. A full payment must match the local reference, currency and amount. Cancel an unpaid link at the provider and refresh its status before editing the balance. For an unconfirmed creation look up the displayed reference in the provider dashboard and enter the matching link ID. Do not create a replacement while the first attempt is unresolved.

## Optional school reminders

The existing in-portal reminders work independently. To opt in to school administrator notices later, set RENEWAL_NOTICE_OWNER_ID to an active owner present in both systems and ENABLE_CAMPUS_RENEWAL_NOTICES=true. The server scans on startup and hourly for active schools in the configured renewal window. It reserves each revision before delivery. Check Operations for pending or uncertain attempts. A failed attempt is not replayed automatically. No external email, SMS or WhatsApp channel is enabled.

## Before production

Keep both optional integrations off during deployment and testing. The pending admin migrations are 20261227000000_business and 20261228000000_billing_controls. Use the admin schema owner for migrations. Deploy the updated Campus API for the adoption endpoint. Generate a persistent random 32-byte PORTAL_MFA_KEY encoded in base64 and store it securely, independently of JWT keys. All instances must use the same key. Save the single-use recovery code away from the authenticator during enrollment. Using that code with the account password disables the old factor and invalidates existing sessions. Enroll again after recovery. Accounts enrolled before this update must disable and re-enable the authenticator to receive a recovery code.

Review support attribution, invoice terms, tax treatment, provider reconciliation and account recovery with the business owner before allowing customer operations.

## Deferred verification

Build the Campus API, admin frontend and server. Run npm run test:portal from the admin server and node scripts/preview.cjs --smoke for the disposable browser workflow. Browser checks use the workspace Playwright dependency and Microsoft Edge. Exercise the recovery code once and confirm replay fails after re-enrollment. Check notices with a simulated Campus service, including overlapping scans and failed requests. In an isolated provider environment cover declined creation, lost responses, duplicate reconciliation, cancellation, expiry and payment races. Check all printed invoice totals and role permissions.
