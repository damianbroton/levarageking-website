# LevarageKing security hardening — staged review

Date: 2026-12-23

## Scope and deployment state

All changes in this branch are staged for review. They are not merged into `main`, and the GitHub Pages website has not been redeployed from this branch.

Development branch: `security-hardening-stage-2026-12-23`

Backup branch: `security-audit-backup-2026-12-23`

## Changes staged

- Pin the browser Supabase JS SDK to `2.120.1` across the website pages.
- Pin the deployed email function's Supabase JS dependency to `2.120.1`.
- Pin Nodemailer to `10.6.10` rather than resolving an unbounded latest version.
- Stage an allowlist for the deployed email function's browser CORS origin (`https://damianbroton.github.io`), while preserving its deployed version 13 workflows, including customer new-order notifications.
- Limit customer dashboard account queries to the fields the dashboard renders.
- Normalize and validate account basket values loaded from localStorage before rendering them.
- Add a `.gitignore` for local environment files, private keys, credentials files, dependencies and logs.
- Update SQL setup scripts so they do not regrant broad SELECT access to trading-account credential columns.
- Stage a database migration to remove client SELECT access to `trading_login`, `trading_password`, and `trading_server`, while preserving the non-secret columns used by the current UI.
- Stage a fixed empty `search_path` for `lk_create_order` and `lk_is_admin`.

## Verified observations

- The current deployed email Edge Function is version 13 and includes a `new_order_admin` workflow. The staged source was based on that deployed version rather than the older GitHub copy.
- The deployed Edge Function has JWT verification enabled and checks order ownership for the customer notification path and administrator membership for administrator notification paths.
- The nine remaining authenticated SECURITY DEFINER functions have application-level owner/admin checks, except `lk_create_order`, which is intentionally callable by signed-in customers and validates the caller's email and order contents.
- The two notification deduplication tables have RLS enabled, no client policies, and client privileges revoked. Keep them service-role-only; do not add permissive policies just to silence an informational linter notice.
- A transaction-only test of the staged database grants showed the current UI's safe account fields remain selectable while the three trading credential columns are not selectable. The transaction was rolled back; the migration has not been applied to production.
- A scan of the current website source files found no `debugger` statements or literal service-role/private-key values. This was not a full Git history secret scan.

## Required before production deployment

1. Apply the staged SQL migration to a Supabase development branch or other isolated test database first. Confirm customer dashboard and admin account queries work, and that client roles cannot select trading credentials.
2. Enable Supabase leaked-password protection in the Auth dashboard if supported by the project's plan.
3. Review and configure Supabase Auth rate limits and add a deliberate server-side order-creation rate limit. Do not rely on client-side throttling as a security control.
4. Configure HTTP security response headers at the hosting/CDN layer. GitHub Pages does not provide a per-site response-header configuration file; do not add a restrictive meta CSP without testing all inline scripts, styles, CDN resources and Supabase connections.
5. Run a full Git history secret scan and enable repository secret scanning/push protection where available. `.gitignore` only prevents accidental future additions; it does not remove prior commits.
6. Run browser regression tests for registration, email verification, login, password reset, storefront, basket, checkout, receipt submission, admin login, order status changes, account assignment, customer dashboard and all notification emails.
7. Deploy the staged Edge Function only after the CORS allowlist is confirmed against the production origin and the new-order, approval, rejection, breach and Instant Funding email flows pass tests.
8. Merge to `main` only after review and regression tests pass.

## Important

Do not revoke authenticated EXECUTE on the administrator RPCs without replacing their calls in the admin panel. They are intentionally callable by signed-in users but must retain their internal owner/admin checks. Do not remove the customer order RPC; it is required by checkout.
