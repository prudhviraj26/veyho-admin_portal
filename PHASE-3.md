# School subscriptions

## Rollout

Use the admin server directory. Supply PLATFORM_MIGRATION_URL through the deployment environment for the schema owner of the admin database. Keep PLATFORM_DATABASE_URL on the restricted application role. Do not run the one-time provisioning script on an existing installation.

```powershell
Set-Location C:\veyho\veyho-admin_portal\server
npx prisma migrate deploy
npx prisma generate
```

Migration 20261226000000_subscriptions adds subscription_plans and license_revisions. It grants the existing veyho_platform_app role access to create plans, retire them and append license history. It also permits updating platform_owners.updated_at for global session revocation. No Campus schema changes are required.

Restart the admin API and frontend after rollout. Use Operations to sync the school registry if necessary. Existing schools start unassigned. No prices, subscriptions or charges are created automatically.

## Business rules

- Prices are INR per term. Plan terms and pricing are fixed after creation. Retiring a plan prevents new assignments and preserves existing renewals.
- Scheduled and current licenses reserve one plan per school. Cancel with a reason to end one immediately. Assign a new term after expiry or cancellation.
- Dates are inclusive, based on India time. The renewal window includes today through the next 30 days. Renewing early preserves remaining days. A term starting 31 January ends 28 February in a non-leap year for a one-month plan. The next renewal ends 30 March.
- History retains the original term dates even when cancelled. The cancellation timestamp records when it ended.
- Commercial seats are compared with the synced Campus cap. Subscription changes never alter the operational cap, module access or login status. Payment collection and invoicing are outside these workflows.

## Deferred verification

Use an isolated admin database. Include migration permissions, sign-out everywhere, plan creation and retirement, duplicate assignments from two sessions, renewals near midnight IST and leap years, cancellation history, archived schools, and missing registry entries. Confirm the Campus cap and login status remain unchanged.
