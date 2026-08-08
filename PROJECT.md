# Project: InsForge Security & Admin Portal Resiliency

## Architecture

- **Database RLS & Security**: All tables (`public.admins`, `public.orders`, `public.api_rate_limits`, etc.) enforce Row Level Security (`ENABLE` & `FORCE ROW LEVEL SECURITY`). RLS policies wrap `auth.uid()` in subqueries `((SELECT auth.uid()) = user_id)` to eliminate per-row re-evaluation slowdowns.
- **SECURITY DEFINER Access Layer**: Admin status checks (`check_is_admin_by_id`) and rate limiting (`consume_api_rate_limit`, `authorize_admin_request`, `check_admin_and_rate_limit`) run as `SECURITY DEFINER` functions with restricted execution permissions, bypassing `FORCE ROW LEVEL SECURITY` on `public.admins` for server database pool operations without exposing tables to anonymous roles.
- **Admin Session & Auth Resiliency**:
  - `signInAdmin`: Authenticates with InsForge Auth, verifies admin status via `check_is_admin_by_id`, extracts token from response session object (`signedIn.accessToken || signedIn.session?.access_token || getCookie(...)`), signs admin session cookie, and establishes session.
  - `verifyAdminSession` / `assertAdmin`: Validates signed admin session cookie and re-verifies admin status against database.
  - `authorizeAdminRequest`: Checks admin authorization and enforces sliding window API rate limiting (`check_admin_and_rate_limit`).

## Feature Inventory

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | ApiRateLimits RLS | Enable and Force RLS on `public.api_rate_limits`, revoke direct table access | M1 | Backend Advisor Issue 1 |
| 2 | Admins RLS Subquery | Wrap `auth.uid()` in subquery `((SELECT auth.uid()) = user_id)` for `admins_self_read` | M1 | Backend Advisor Issue 2 |
| 3 | Orders RLS Subquery | Wrap `auth.uid()` in subquery `((SELECT auth.uid()) = user_id)` for `orders_owner_read` | M1 | Backend Advisor Issue 3 |
| 4 | DB Admin Functions | Create `check_is_admin_by_id` & `check_admin_and_rate_limit` SECURITY DEFINER functions | M1 | Backend Advisor Issue 4 |
| 5 | Admin SignIn Resiliency | Fix token extraction in `signInAdmin` to handle response session object | M2 | Admin Auth Audit |
| 6 | Admin Session Validation | Verify signed cookie & admin status in `verifyAdminSession` and `assertAdmin` | M2 | Admin Auth Audit |
| 7 | Admin Request Authorization| `authorizeAdminRequest` rate limiting & admin verification on server functions | M2 | Admin Auth Audit |
| 8 | E2E & InsForge Site Verification | Verification of builds, TypeScript, advisor scans, and live site deployment | M3 | System Acceptance |

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | Database Security & RLS Optimization | Create & apply migration `20260807220000_insforge_advisor_rls_fix.sql` | None | IN_PROGRESS |
| 2 | Admin Auth & Session Resiliency | Fix `signInAdmin` cookie handling, session signing & authorization handlers | M1 | PLANNED |
| 3 | E2E Verification & InsForge Deploy | Run tsc, lint, build, advisor scan, and test live site deployment | M1, M2 | PLANNED |
| 4 | Adversarial Hardening (Tier 5) | White-box stress testing and adversarial security verification | M3 | PLANNED |

## Interface Contracts

### Admin Auth ↔ Database Pool
- `check_is_admin_by_id(p_user_id uuid)` -> `RETURNS boolean`
- `check_admin_and_rate_limit(p_user_id, p_key_hash, p_limit, p_window_seconds)` -> `RETURNS TABLE (is_admin boolean, allowed boolean)`
- `authorize_admin_request(p_user_id, p_key_hash, p_limit, p_window_seconds)` -> `RETURNS TABLE (is_admin boolean, allowed boolean)`

### Server ↔ Client Cookie Contract
- Cookie `aronnoo_admin_session`: Signed HttpOnly cookie containing encrypted admin session payload.
- Header `Authorization`: `Bearer <insforge_access_token>`.

## Code Layout

- `migrations/20260807220000_insforge_advisor_rls_fix.sql`: Database security, RLS policies & SECURITY DEFINER functions.
- `src/lib/admin-auth.server.ts`: `signInAdmin`, `signOutAdmin`, admin credential verification.
- `src/lib/admin-session.server.ts`: Session signing, encryption, cookie serialization.
- `src/lib/security.server.ts`: `authorizeAdminRequest`, `assertAdmin`, rate limiting.
- `scripts/apply-migration-unrestricted.mjs`: Database migration runner script.
