# Zenmart commerce platform

## Progress by phase

| Phase | Status | Remaining work |
| --- | --- | --- |
| 1. [Storefront](./STOREFRONT.md) | Working | Resolve shops from custom domains or public shop links. Add independent collections, currency management and custom page templates. |
| 2. [Backend and accounts](./BACKEND.md) | Working locally | Hosted PostgreSQL rollout, dedicated migrations, MFA, self-service recovery and customer accounts. |
| 3. [Merchant dashboard](./BACKEND.md#merchant-dashboard) | Working | Self-service shop creation, email delivery for invitations, fulfillment and support permissions. |
| 4. [Catalog and inventory](./CATALOG.md) | Working | Guest carts persist locally. Cross-device sync, checkout-time inventory reservations and production media storage remain. |
| 5. Checkout and payments | Next | Collect addresses, delivery or pickup, calculate totals on the server, reserve inventory, create pending orders and integrate a sandbox payment provider. Handle failures and duplicate callbacks. |
| 6. Orders and billing | Planned | Merchant processing queue, customer order history, receipts, tax invoices, cancellation, refunds, credit notes and reconciliation. |
| 7. Delivery and tracking | Planned | Packing, dispatch, carrier connections, tracking, notifications, failed deliveries, returns and exchanges. |
| 8. Reporting | Planned | Sales, revenue, stock trends, customer insights and report exports. Current dashboard figures cover inventory only. |
| 9. Release readiness | Ongoing | Validate on physical devices and assistive technology, measure real-user web performance, test load and concurrent checkout, monitor failures, rehearse backup restoration and deployment rollback. |

**Next acceptance test** — A shopper can complete one sandbox payment and receive one confirmation. A retry must never double-charge or deduct inventory twice. Two shoppers competing for the final unit must not both buy it.

The four workflows below span multiple implementation phases.

Proposed scope for the first release is independent shops sharing one platform. Each checkout belongs to one shop. A marketplace with multiple sellers in one order would also need seller onboarding, split payments, settlements and seller-specific returns. Decide that scope before finalizing payment contracts.

## Architecture

Keep the Expo storefront. Add a separate responsive web dashboard so shoppers never download the editor. Start with one modular API backed by PostgreSQL, object storage for media and a worker for retries and notifications. Share versioned contracts across clients. Keep provider credentials and business rules on the server.

## Delivery sequence and acceptance tests

### 1. Publish a storefront

- Move the current home page into a default store template. Replace hardcoded branding, rupee formatting and grid settings with validated store settings. Keep the current mock catalog as a development fixture behind productService.
- Resolve the shop from a registered domain or store link. Scope catalog queries, carts, assets, cache keys and database relationships by shop. Authenticate owners and check membership and action permissions on every protected request.
- Let owners edit name, logo, palette, currency and ordered sections such as banners, collections and product grids. Use an approved component library with accessible defaults. Reject unsafe markup and inaccessible color combinations. Keep drafts private, preview at multiple widths, publish atomically and retain previous versions for rollback. Older clients should skip unknown optional sections and retain a usable catalog.
- Verify with two shops using overlapping product IDs. Editing one must never change the other. Test direct API access across shops, switching shops with a full cart, unpublished drafts, failed publishes and rollback.

### 2. Run the shop

- Provide owner, catalog, fulfillment and support roles with explicit permissions for staff invitations, export, refunds, publishing and payment setup. Audit sensitive changes. Require stronger authentication for privileged users.
- Manage product variants, SKUs, images with text alternatives, inventory adjustments and categories. Add validated CSV import with a preview and row errors, scoped export, search and pagination.
- Persist carts per shop and shopper. Recheck availability and prices on resume. Let owners enable guest checkout, pickup, shipping zones, delivery fees and supported payment methods. Prevent publishing a configuration with no valid checkout path.
- Verify that a catalog editor cannot issue refunds and that two shoppers cannot buy the last unit simultaneously.

### 3. Complete a purchase

- Implement the missing /checkout route with contact details, address or pickup, delivery options, an itemized quote and payment. Recalculate all amounts server-side in integer minor units with explicit currency. Require confirmation of price changes.
- Create one pending order per checkout attempt using an idempotency key and transactional stock reservation. Snapshot line items, discounts, tax, shipping and billing information. Release expired reservations and reconcile payments arriving after expiry.
- Integrate one provider in sandbox through a server adapter. Use provider-hosted payment collection. Verify signed events, deduplicate deliveries and reconcile uncertain results with the provider. Never mark an order paid from a browser redirect alone.
- Test double submission, declined payments, delayed and reordered events, interrupted connections, reservation expiry and partial refunds. Confirm one stock deduction and one receipt per successful purchase.

### 4. Fulfill and support orders

- Track order, payment and shipment states separately. For example, a confirmed order can be paid and partially shipped. Keep a timestamped event history and enforce allowed transitions.
- Give staff a queue for confirmation, picking, packing, dispatch, pickup, failed delivery and returns. Support manual tracking first, then carrier events. Show customers an authenticated tracking timeline and send deduplicated notifications.
- Generate receipts, invoices and credit notes from immutable records. Confirm seller jurisdiction, tax rules and numbering before live billing. Reconcile refunds and restock only eligible returned goods.
- Test split shipments, failed delivery, cancellation during packing, a partial return and unauthorized tracking access.

## Release checks for every phase

- Target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) on web. Test keyboard navigation, visible focus, zoom, contrast, descriptive controls, errors and live cart updates. Walk the purchase flow with VoiceOver and TalkBack, large text and reduced motion. Include the editor and published themes in tests.
- Measure [Core Web Vitals](https://web.dev/articles/vitals) at the 75th percentile separately for mobile and desktop web. Target LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Track actual users by route when traffic permits. Use repeatable lab checks before launch.
- Benchmark release builds on representative lower-end Android and iOS devices. Record cold start, time to usable catalog, dropped frames while scrolling, cart response, memory and download size. Establish numeric budgets from baseline measurements before expanding features. Compare release artifacts in CI. Resize images, reserve display space, virtualize lists and defer optional screens.
- Follow [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html). Deny access by default. Test store isolation, validate inputs, limit abusive requests, redact logs and keep secrets out of client bundles. Monitor checkout failures and stuck orders. Exercise backup restoration and deployment rollback before launch.
- Gate releases on type checks, lint, unit tests for totals and state transitions, database integration tests, end-to-end shopping flows and accessibility and performance regression checks.
