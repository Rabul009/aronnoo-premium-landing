# Project: Aronnoo Meta Pixel Integration & Resiliency

## Architecture
- **Settings Store / Client State**: Reads `store_settings` from the database. The `meta_pixel_id` field may contain multiple comma-separated IDs.
- **Client-Side Script Loader**: Parses Meta Pixel IDs and initializes each via `fbq('init')`.
- **Product Routing / Page Hydration**: Product pages fetch detailed metadata; invalid/fallback IDs resolve to a placeholder fallback product structure instead of failing.
- **Verification Loop**: A Puppeteer test script intercepts network traffic to ensure requests are routed to Facebook tracking endpoints.

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | Exploration & Audit | Audit the codebase to locate existing Pixel setup, product route handlers, database fetching mechanisms, and configurations. | None | DONE |
| 2 | Client-Side Multi-Pixel Init | Implement dynamic parsing of comma-separated Pixel IDs, looping and calling `fbq('init', id)`, and appending the tracking script to `document.head`. | M1 | IN_PROGRESS |
| 3 | Fallback Product Page Resilience | Add error resilience for invalid/non-existent product IDs (like `fb-2`) by returning a valid fallback product instead of throwing 400 or crashing React. | M1 | IN_PROGRESS |
| 4 | Puppeteer Verification Script | Build `scratch/test_live_pixel.cjs` to automate verification of tracking events, mock requests, and log events. | M2, M3 | IN_PROGRESS |
| 5 | E2E Testing & Review | Run the E2E verification suite, review linting, and verify types compilation with no errors. | M2, M3, M4 | PLANNED |

## Interface Contracts
### Client Configuration ↔ Settings
- Settings schema: `meta_pixel_id` is a string (e.g. `123456,789012`).
- Parser splits by `,` and trims whitespace.

### Product Resolver ↔ Fallback Manager
- `getProduct(id)`: if not found, returns fallback object:
  ```json
  {
    "id": "fb-2",
    "name": "Fallback Product",
    "price": 0,
    "description": "Fallback Product description",
    "image": ""
  }
  ```
