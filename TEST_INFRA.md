# Aronnoo E2E Testing Infrastructure

This document describes the End-to-End (E2E) testing framework, methodology, runner architecture, and execution details for the Aronnoo eCommerce platform.

---

## 1. Architecture & Test Setup

The Aronnoo E2E testing framework is designed to perform integration and E2E verification of frontend operations, database constraints, Row-Level Security (RLS) policies, and backend transaction integrity.

### Environment & Connections

- **Database Connection**: The mutation runner connects only to an explicitly confirmed isolated audit, test, or local PostgreSQL database:
  - URL: use `DATABASE_URL` or `DB_URL` from your local/deployment environment.
- **SDK Client**: Tests use the `@insforge/sdk` client to execute operations through the InsForge API gateway:
  - Gateway URL: `https://YOUR_INSFORGE_APPKEY.us-east.insforge.app`
  - Authentication: Dynamic setup of guest clients (anonymous key) and authenticated clients (via sign-up and sign-in routes).

---

## 2. Test Specifications & Features

The E2E tests are organized by tiers. Tier 1 covers the core feature workflows. Every feature under test must contain at least **5 test cases** as defined by the quality thresholds.

### Tier 1 Features Enrolled

1. **Product Catalog & Listings**
   - _TC-CATALOG-001 (Retrieve Active Products)_: Validates retrieval of products marked `is_active = true` and asserts all required properties exist.
   - _TC-CATALOG-002 (Filter Products by Category)_: Fetches available categories and verifies that filters only return products belonging to that category.
   - _TC-CATALOG-003 (Verify Compare Price Discount Badge)_: Asserts compare-at prices are strictly greater than regular prices on promotion badges.
   - _TC-CATALOG-004 (Sort Products by Price)_: Verifies pricing sort ordering works correctly in both ascending and descending directions.
   - _TC-CATALOG-005 (Exclude Inactive Products)_: Ensures products marked `is_active = false` are omitted from public lists.

2. **Cart Operations**
   - _TC-CART-001 (Add Item and Recalculate State)_: Asserts cart state updates and recalculates subtotal on item addition.
   - _TC-CART-002 (Update Cart Item Quantity)_: Tests subtotal recalculation upon updating an item's quantity.
   - _TC-CART-003 (Remove Item from Cart)_: Confirms items can be removed, and that totals decrease accordingly.
   - _TC-CART-004 (Empty Cart Checkout Prevention)_: Asserts that empty carts are rejected during checkout validation.
   - _TC-CART-005 (Stock Availability Rejection on Cart Add)_: Ensures addition quantities are capped at the product's actual stock limit.

3. **Checkout Process**
   - _TC-CHECKOUT-001 (Logged-in Customer Checkout)_: Runs checkout for a signed-in user and verifies order linkage.
   - _TC-CHECKOUT-002 (Guest Customer Checkout)_: Tests guest order placement where `user_id` is null, verifying checkout resiliency.
   - _TC-CHECKOUT-003 (Product Stock Reduction on Checkout)_: Validates that stock counts decrease correctly upon successful checkout.
   - _TC-CHECKOUT-004 (Delivery Charge Integration)_: Verifies delivery charge zone lookup and addition to order subtotal.
   - _TC-CHECKOUT-005 (Checkout Validation and Rollback on Stock Out)_: Executes parallel-like stock locks using transaction blocks (`BEGIN`/`COMMIT`/`ROLLBACK`) to confirm transaction isolation.

4. **Coupon Enforcement**
   - _TC-COUPON-001 (Percentage Coupon Discount Application)_: Checks percentage-based discounts and subtotal reductions.
   - _TC-COUPON-002 (Fixed Value Coupon Discount Application)_: Asserts absolute amount discount reductions.
   - _TC-COUPON-003 (Minimum Spend Restriction)_: Ensures coupons are rejected if order subtotal is below the minimum spend threshold.
   - _TC-COUPON-004 (Expired or Inactive Coupon Rejection)_: Verifies validity timeframes and status flags are respected.
   - _TC-COUPON-005 (Coupon Usage Limit Enforcement)_: Blocks application when a coupon has reached its maximum usage limit.

5. **Reviews & Ratings**
   - _TC-REVIEW-001 (Authenticated User Product Review)_: Verifies signed-in users can write and retrieve product reviews.
   - _TC-REVIEW-002 (Review Rating Boundary Constraint)_: Verifies database check constraints reject ratings `< 1` or `> 5`.
   - _TC-REVIEW-003 (Anonymous Review Blockage)_: Tests Row-Level Security (RLS) to ensure unauthenticated users cannot insert reviews.
   - _TC-REVIEW-004 (Retrieve Reviews for a Product)_: Asserts that public review lookups return all reviews associated with a product.
   - _TC-REVIEW-005 (Review Deletion and Cleanup)_: Verifies reviews can be deleted by their owners.

6. **Wishlist Sync**
   - _TC-WISHLIST-001 (Add Product to Wishlist)_: Confirms products can be added to a customer's wishlist.
   - _TC-WISHLIST-002 (Remove Product from Wishlist)_: Tests removal of items from the wishlist.
   - _TC-WISHLIST-003 (Wishlist RLS Read Enforcement)_: Ensures users cannot view or read another user's wishlist records.
   - _TC-WISHLIST-004 (Wishlist RLS Write Enforcement)_: Prevents users from writing wishlist records on behalf of other user IDs.
   - _TC-WISHLIST-005 (Wishlist Duplicate Prevention)_: Asserts unique constraints prevent duplicate product entries.

7. **Order Tracking & CRM**
   - _TC-TRACK-001 (Public Order Status Tracking)_: Verifies order lookup by guest order ID.
   - _TC-TRACK-002 (Admin Order Status Transition)_: Confirms authorized admin accounts can transition order status states.
   - _TC-TRACK-003 (Tracking ID Assignment on Shipped Status)_: Validates tracking number assignment when changing order status to `shipped`.
   - _TC-TRACK-004 (Admin Dashboard Metrics Validation)_: Validates aggregated revenue calculations and order count increments on order completion.
   - _TC-TRACK-005 (Incomplete Order Logging / Abandoned Cart)_: Verifies incomplete orders are logged and can transition to `recovered` status.

---

## 3. Testing Methodology

- **State Isolation**: Every test is responsible for its own setup and teardown. Tests that insert rows into database tables (e.g., `products`, `orders`, `coupons`, `reviews`, `wishlists`, `incomplete_orders`) wrap their code block in `try/finally` constructs to clean up rows after completion, preventing test pollution.
- **Integrity Validation**: The database constraints are verified using direct transactions (`BEGIN`, `COMMIT`, `ROLLBACK`) and raw SQL queries (`dbClient.query`), asserting that operations succeed or fail exactly according to the schema rules.
- **Security & RLS Policies**: Explicit tests ensure Row-Level Security policies are correctly enforced by attempting forbidden operations using anonymous/differently authenticated clients and asserting failures.

---

## 4. Test Runner Architecture

The custom runner is implemented in `scripts/run-e2e-tests.js` and works as follows:

1. **Parameters & Filtering**: Parses CLI arguments. The `--tier=<N>` flag limits execution to specifications belonging to that specific tier.
2. **Database & API Connection**: Establishes a database connection pool and instantiates the `@insforge/sdk` client.
3. **Dynamic Spec Loading**: Scans `tests/specs/*.spec.js`, dynamically importing test specs using native ESM imports.
4. **Execution & Log Output**: Executes tests sequentially, tracking pass/fail status and execution durations.
5. **Report Generation**: Writes final execution statistics and failure details to `e2e-test-report.json`.

### Run Command

The runner refuses to start unless the caller provides the exact approved API origin, database
host/name, a non-production backend kind, and the literal isolated-backend confirmation documented
in `.env.example`. Remote database URLs must enforce TLS. A network guard prevents courier, Meta, or
any other non-InsForge request during the run.

To run Tier 1 E2E tests:

```bash
npm run test:e2e -- --tier=1
```

---

## 5. Coverage and Quality Thresholds

| Metric                   | Target / Threshold | Description                                                                                |
| ------------------------ | ------------------ | ------------------------------------------------------------------------------------------ |
| **Coverage per Feature** | $\ge$ 5 test cases | Each product feature must have at least 5 distinct test scenarios.                         |
| **Pass Rate**            | 100%               | All selected tests in the runner must pass. Any failure exits the script with status `1`.  |
| **Clean Database State** | 0 leaked rows      | All inserted test data must be cleaned up in the `finally` blocks.                         |
| **Security Boundaries**  | Verified           | Every resource featuring RLS policies must have tests validating illegal reads and writes. |
