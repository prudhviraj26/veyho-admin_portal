# Veyho platform database cutover

The initial Azure admin bootstrap completed on 2026-12-25. Do not repeat it.
The local backend configuration files are ignored by Git. Deploy both repositories together.
The portal backend requires Node 20+ with built-in fetch and the school backend's internal API.

## Ownership

* The admin database owns platform authentication and the platform action journal. Its registry, module settings and status history are projections. School operations remain authoritative in campus. The runtime role has read access to owners, insert and update access to registry and modules, append access to history and insert plus status updates on the action journal. It cannot delete application rows.
* The School API owns lifecycle operations, staff, school settings, support grants, ticket threads and notification delivery. Existing campus owner IDs still anchor foreign keys and support handoff. While both stores are in use, provision the same UUID in both and disable an owner in both. Campus owner password sign-in is disabled when the bridge secret is configured. Legacy hashes were preserved for rollback.
* Successful school mutations and school list reads trigger a background registry refresh. Updates merge by timestamp. History is append-only. Refresh retries on the next list read. No hard deletes propagate. A refresh failure does not roll back a campus change. The live directory requires the School API. Do not use the projection to authorise school access.
* Actions with null status have an unknown outcome. Verify the campus state before retrying. The journal stores operator ID, method, path, time and HTTP status, never request bodies, credentials or query strings.

## Deployment order

1. Keep the existing school DATABASE_URL in the school service only. Place a dedicated high-entropy PLATFORM_BRIDGE_SECRET of at least 48 characters in both backend secret stores. The local files already have a matching value. Restrict /v1/internal/platform to the Admin backend at the network boundary. Use HTTPS between hosts. Retain compatible RS256 keys for existing support handoff.
2. Build and deploy the School API including src/platform-bridge. The bridge is disabled when its secret is absent. Restart local processes after changing environment variables.
3. For future schema changes supply PLATFORM_MIGRATION_URL from a privileged deployment secret pointing to admin and run prisma migrate deploy from server/. Never supply migration credentials to runtime. Run prisma generate before npm run build. Deploy clean build output.
4. Configure the Admin backend with PLATFORM_DATABASE_URL using the restricted admin login and CAMPUS_API_ORIGIN set to the school API HTTPS origin without /v1. Local development uses http://127.0.0.1:3000. Remove the old DATABASE_URL from this service. Keep all credentials out of VITE variables. The Admin frontend VITE_API_URL should target the Admin backend ending in /v1, locally port 3001.
5. Restart the Admin service and sign in again. Prior tokens lack the new issuer and audience. Before rollout verify the directory, status history, module controls, support handoff, tickets, and notifications with a designated test school. Do not use purge for a smoke check.

## Rollback

Pause administrative writes. Reconcile any changed owner statuses and credentials before switching authentication back. Restore the previous Admin backend release with its previous approved campus connection and roll back the School API release or remove the bridge secret. Keep admin intact for audit and reconciliation. No school operational tables were moved or dropped.

## Bootstrap on a different fresh environment

scripts/provision-platform.cjs expects the two sibling repositories and their original ignored .env files. It targets admin on the school server, requires role creation and migration privileges, and refuses an existing runtime role. Stop both services and secure a recovery point first. The database migration commits separately from the data copy. If interrupted after the copy, check for .env.cutover and reconcile both secret stores before restarting. Never commit staged settings.
