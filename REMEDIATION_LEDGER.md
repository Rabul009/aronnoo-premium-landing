# Aronnoo Remediation Ledger

This ledger is the source of truth for the zero-trust ecommerce remediation. An item is marked complete only after its code or migration change and named regression evidence pass. Production rollout and credential rotation remain explicitly gated external operations.

| ID | Severity | Area | Evidence | Remediation | Regression evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| PRES-001 | P0 | Preservation | Dirty branch contained 55 tracked/untracked entries | External Git bundle, patches, untracked archive, and backend backup preserved | Backup hash and bundle verification | Complete |
| SEC-001 | P0 | Admin authorization | Authenticated `admins` insert policy permits self-promotion | Reconciliation migration removes all membership writes; server `assertAdmin` remains authoritative | Anonymous/customer/admin RLS matrix | In progress |
| SEC-002 | P0 | Catalog privacy | Duplicate `USING (true)` policies expose inactive catalog rows and coupon metadata | Replace policies/grants with active public projections and server-only coupon validation | Public inactive/coupon negative tests | In progress |
| SEC-003 | P0 | Credentials | Secret-like files existed in the worktree and history | Quarantine scratch artifacts, validate env identity, rotate externally, purge history after merge | Worktree/history secret scans | In progress |
| SEC-004 | P0 | Session integrity | Raw access token duplicated into a custom admin cookie; browser role lookup could disagree with the protected route | Server-side admin sign-in, HttpOnly refresh cookie, verified server role, same-origin refresh endpoint, and cross-tab/focus synchronization | Type/lint/build; unauthenticated `/admin` redirect; refresh 401/403/405 checks; credentialed admin smoke still required | In progress |
| SEC-005 | P1 | Input safety | Server validators accept unknown/dangerous keys and forms do not share schemas | Strict Zod schemas, dangerous-key rejection, plain-text normalization, trusted tag allowlist | Schema fuzz and CSRF/origin tests | Open |
| DB-001 | P0 | Migration integrity | Applied/local policy history diverges and later migrations re-open access | New idempotent reconciliation migration only | Fresh and drifted migration tests | In progress |
| DB-002 | P1 | Indexes/integrity | Missing FK/search indexes and lifecycle constraints | Add FK B-tree, trigram GIN, unique/check constraints, and release markers | Catalog plan and constraint tests | Open |
| ORD-001 | P0 | Checkout | Stock release/decrement loops issue per-item updates | Batch transactional inventory functions under row locks | Concurrent last-item/cancellation tests | Open |
| ORD-002 | P0 | Checkout UX | Desktop/mobile submit guards differ; terms start accepted | One authoritative `canSubmit`; explicit confirmation; identical buttons | Mobile/desktop checkout tests | Open |
| ORD-003 | P0 | Catalog truth | Product route contains purchasable fallback products and soft 404s | Remove fallback inventory; real errors/retry and HTTP 404 | Invalid/missing product tests | Open |
| ORD-004 | P1 | Customer lifecycle | Account history, verified reviews, and return requests are missing | Add owner-scoped account and delivered-order review/return operations | Ownership/eligibility tests | Open |
| CUR-001 | P0 | Courier | Provider success followed by DB failure has no lookup reconciliation | Stable invoice claim/call/finalize/reconcile state machine | Mocked timeout/duplicate/finalize tests | Open |
| UX-001 | P1 | Responsive UI | Controls below 44 px; inconsistent card/container radii | Tokenize 44 px controls, 16 px cards, 24 px containers | Exact viewport/touch-target audit | Open |
| UX-002 | P1 | Async feedback | Mutation success is sometimes shown before completion; skeletons are inconsistent | Await mutations, pending loaders, Sonner results, shape-matched skeletons | Component and browser tests | Open |
| UX-003 | P1 | Accessibility | Hand-built drawers/modals lack consistent focus management | Radix dialogs/sheets, labels, landmarks, focus restore, reduced motion | Keyboard and axe audit | Open |
| UX-004 | P1 | Resilience | No persistent offline banner and only root-level recovery | Online manager/banner and resettable feature boundaries | Offline/error recovery tests | Open |
| DATA-001 | P1 | Query state | Module caches/polling bypass Query invalidation | Query v5 key factories, 60-second bounded freshness, request coalescing, cancellation, and mutation tags | Coalescing, in-flight invalidation, and LRU unit tests pass | Complete |
| CNT-001 | P1 | Trust/content | Fabricated claims, addresses, ratings, and policy copy remain | Remove claims unless backed by safe public settings | Content/source audit | Open |
| TRK-001 | P1 | Consent/tracking | Marketing dispatch lacks explicit signed consent; CAPI-only PageView is blocked | Consent server contract and separately gated Pixel/CAPI/tag readiness | Intercepted consent/dedup tests | Open |
| SEO-001 | P1 | SEO | Hard-coded identity, incomplete sitemap/noindex, product soft 404 | Route-native metadata, dynamic sitemap, canonical origin, real 404 | Crawler/meta assertions | Open |
| OBS-001 | P1 | Observability | Scattered console errors and global last-error state | Correlated redacting server/client logger | Redaction/concurrency tests | Open |
| PERF-001 | P2 | Images/build | Images use transforms inconsistently; build emits config warnings | Provider-aware responsive images, route-scoped CSS, lazy marketing/admin code, self-hosted fonts, and supported client code splitting | Warning-free production build; automated CSS/JS/media budgets pass | Complete |
| QA-001 | P0 | Test isolation | E2E runner accepts any configured database | Exact audit-test identity, explicit mutation confirmation, origin allowlist, and production-host refusal | Runner safely refuses execution without isolated-backend credentials; full isolated suite still requires approved test-backend values | In progress |
| QA-002 | P1 | Quality gates | Lint had 66 errors; dependency audit had two high findings | Resolve formatting and dependency findings; enforce repeatable checks | Typecheck PASS; lint PASS with zero warnings; unit 5/5 PASS; audit zero vulnerabilities; production build PASS | Complete |

## Admin authentication and panel pass — 2026-07-27

| Route | Security score | UX score | Fix status | Evidence |
| --- | --- | --- | --- | --- |
| `/admin/login` | 95/100 | 95/100 | Fixed; credentialed success smoke pending | Server-side credential exchange and membership check; strict Zod/RHF validation; pending state and safe errors; 320 px browser validation |
| `/admin/*` | 95/100 | 90/100 | Fixed for unauthenticated and code-level paths | Server `beforeLoad` authorization; direct visit redirects; no route-supplied access tokens; accessible mobile navigation and sign-out feedback |
| Products/categories/coupons/delivery | 95/100 | 90/100 | Fixed for reviewed mutations | Server-authorized operations, session-aware uploads, accessible delete dialogs, pending loaders, success/failure toasts |
| Dashboard/settings/orders/customers/recovery/newsletter | 95/100 | 88/100 | Fixed for reviewed data paths | Stale module caches and unconditional polling removed; dashboard values are database aggregates; settings switches are labelled |

The remaining five security points require a real admin credential smoke test. No credentials were printed or inferred during this pass.

## Full-project optimization pass — 2026-08-01

| Area | Before | Verified result | Status |
| --- | --- | --- | --- |
| Warm Home TTFB | 2.5–3.0 s, sometimes over 5 s | 142–340 ms across five warm local requests | PASS |
| Entry JavaScript | 112 KB gzip | 84.61 KB gzip | PASS |
| Initial storefront JavaScript | Not bounded | 140.5 KB gzip across three static chunks | PASS |
| Storefront CSS | 139 KB raw / 21.99 KB gzip | 85.11 KB raw / 14.48 KB gzip | PASS |
| Admin CSS | Included in global stylesheet | Route-scoped 55.82 KB raw / 9.45 KB gzip | PASS |
| Maximum client chunk | 354 KB root, 500 KB warning ceiling | 282.91 KB entry; no chunk above 500 KB | PASS |
| Static media | 18.55 MiB | 6.32 MiB after verified duplicate removal | PASS |
| Database connections | Multiple clients and three pools | One lazy shared pool, max four connections, bounded timeouts | PASS |
| Admin result bounds | 2,000–5,000 rows | Typed 15-row high-volume pages; lookup operations capped at 50 | PASS |
| Browser responsiveness | Not rechecked after remediation | Home, Shop, product, Cart, Checkout, and admin login pass at 320/375/768/1024/1440 px with no horizontal overflow or console errors | PASS |
| Graph integrity | Stale after structural work | 1,152 nodes, 2,255 directed edges; zero dangling endpoints, self-loops, duplicates, or collapsed edges | PASS |

The production build, TypeScript, lint, eight unit tests, dependency audit, and automated performance budgets pass. Database-mutating integration/E2E tests remain deliberately gated until explicit isolated-backend identity and mutation-confirmation values are supplied.

## Phase reporting

After each phase, record route-level results as `Route | Security score | UX score | Fix status | Evidence`. A score is evidence-based; incomplete or externally blocked items remain `FAIL` or `BLOCKED`, never inferred as passing.
