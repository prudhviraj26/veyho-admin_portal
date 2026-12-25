# Admin operations rollout

Deploy the Campus API changes for distinct staff counts and the unresolved ticket filter before the admin server and frontend. The admin database must already have the existing platform migration. No additional tables or secrets are required.

Set ADMIN_WEB_ORIGINS on the admin server to the exact portal origin or a comma-separated list. The production default is https://admin.veyho.com when NODE_ENV is production. Development defaults to localhost and 127.0.0.1 on ports 5173 and 5174. This controls browser access. It does not change CAMPUS_API_ORIGIN.

Sign in again after updating the server. Tokens now carry the admin owner's updatedAt timestamp. Changing that owner record or choosing Sign out everywhere invalidates existing tokens on the next authenticated request. Ordinary sign-out clears this browser's session. Existing signed tokens otherwise expire after 24 hours.

## Operations

The history lists Campus mutation requests by owner and HTTP result. It excludes login events and request bodies. A missing result can mean that a request is in progress or a response was lost. Confirm the state in Campus before retrying. A failed HTTP response alone cannot establish whether a transaction committed.

Sync now refreshes the admin registry from Campus. Successful school list reads trigger at most one background refresh per minute per process. School changes request an immediate refresh. An unsuccessful refresh retries after 15, 60 and 180 seconds. Restarting the admin server clears retry timers and sync timestamps. Registry rows and action history remain in PostgreSQL.

## Deferred combined checks

- Build the admin frontend, server and Campus API.
- Exercise old and new sessions, multiple tabs, login throttling, disabled owners and allowed origins.
- Simulate a bridge authentication failure, timeout and invalid response. Verify no mutation is automatically repeated and local sessions survive bridge errors.
- Verify successful and failed registry refreshes, overlap, retry schedule and manual recovery using an isolated Campus database.
- Review action history across filters and pages, including unconfirmed actions and missing owners.
- Check staff with multiple roles and more than 25 support tickets. Check urgent unresolved links and changing ticket status while filtered.
