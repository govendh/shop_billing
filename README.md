# Hardware Shop — Counter Billing & Inventory App

Full-stack billing, inventory, offer-management, and counter-accountability app built for a busy hardware shop counter (Node.js + Express + Mongoose + React + Vite).

## Features

- **Counter User Identification & Audit Trail**: Staff select who is at the counter on entry (`X-User-Id` header verified on all write operations), with full `auditlogs` tracking for bills, returns, restocks, product edits, offers, and users. *(Note: Counter selection is identification for accountability, not password security; a per-user PIN can be added later without schema breaking changes.)*
- **Bill Review & Approval**: Every bill requires an explicit review confirmation (`approval.confirmed: true`) before saving, storing `createdBy`, `approvedBy`, and `approvedAt`.
- **Counter-safe Stock & Billing**: Multi-document MongoDB transactions (`session.withTransaction`) with atomic conditional updates (`stock >= qty`) prevent two counters from overselling the same item, while recording audit logs inside the same transaction.
- **Sequential Gapless Bill Numbers**: Bill numbers (`1, 2, 3...`) are computed inside the same transaction with a unique index and duplicate-key retry, so failed or aborted bills never burn a number.
- **Profit-Protected Offers & Discounts**: Supports item-level and bill-level offers plus manual line discounts, enforcing `MAX_DISCOUNT_PERCENT`, `MIN_MARGIN_PERCENT`, and `NO_COST_MAX_DISCOUNT_PERCENT` authoritatively on the server (`POST /api/bills/preview` and `POST /api/bills`).
- **Immutable Price & Cost Snapshots**: Each bill embeds `soldPrice`, `costPrice`, `discount`, and `appliedOffers[]` at sale time so later product or offer edits never alter historical invoices.
- **Returns**: Return an active bill in a single transaction—restoring stock for all line items, recording `returnedBy` + `BILL_RETURNED` audit log, and excluding returned bills from sales reports.
- **IST (`Asia/Kolkata`) Reports**: Today's sales, bills count, discount given, estimated profit, monthly best sellers, and low-stock alerts.
- **Print-ready Invoices**: Clean `@media print` bill layout without navigation or action buttons.

## Folder Structure

```text
├── server/   # Node.js + Express + Mongoose API
└── client/   # React (Vite) + React Router UI
```

## Collections (5)

1. `products` — Hardware inventory items (with optional `costPrice` and `createdBy`)
2. `bills` — Counter invoices with line/offer/cost snapshots, approval, and return metadata
3. `users` — Active/inactive counter staff (`userId` e.g. `U001`, `name`, 10-digit `phone`)
4. `offers` — Item-level and bill-level discount offers
5. `auditlogs` — Immutable activity log (`BILL_CREATED`, `BILL_RETURNED`, `STOCK_ADDED`, `PRODUCT_ADDED`, `PRODUCT_UPDATED`, `USER_ADDED`, `USER_UPDATED`, `OFFER_CREATED`, `OFFER_UPDATED`)

## Prerequisites

- **Node.js** 18+ (tested on Node 26)
- **MongoDB Replica Set**:
  - **MongoDB Atlas** works out of the box (transactions are supported by default on Atlas clusters).
  - **Local MongoDB** must run as a **single-node replica set** because MongoDB multi-document transactions (`session.withTransaction`) are only supported on replica sets or `mongos`.

### Running a Local Single-Node Replica Set

1. Start `mongod` with `--replSet rs0` (e.g. on port `27018` if port `27017` is running standalone):
   ```powershell
   mkdir D:\mongo-rs-data -Force
   mongod --replSet rs0 --port 27018 --dbpath D:\mongo-rs-data --bind_ip 127.0.0.1
   ```
2. Initialize the replica set once (via `mongosh` or Node):
   ```bash
   mongosh --port 27018 --eval "rs.initiate()"
   ```
3. Point `MONGODB_URI` in `server/.env` to `mongodb://127.0.0.1:27018/hardware_billing?replicaSet=rs0`.

## Setup & Installation

1. **Install dependencies**
   ```bash
   cd server && npm install
   cd ../client && npm install
   ```

2. **Configure environment variables**
   - `server/.env` (see `server/.env.example`):
     ```env
     MONGODB_URI=mongodb://127.0.0.1:27017/hardware_billing?replicaSet=rs0
     PORT=5000
     GST_RATE=18
     LOW_STOCK_THRESHOLD=10
     CLIENT_ORIGIN=http://localhost:5173
     MAX_DISCOUNT_PERCENT=10
     MIN_MARGIN_PERCENT=8
     NO_COST_MAX_DISCOUNT_PERCENT=3
     ```
   - `client/.env` (see `client/.env.example`):
     ```env
     VITE_API_URL=http://localhost:5000/api
     ```

3. **Run migration / seed**
   - Add initial counter users (`user1`, `user2`), sample offers, and sample `costPrice` values on seeded products (safe & idempotent to run multiple times without overwriting existing bills):
     ```bash
     cd server
     npm run migrate
     ```
   - Optional fresh sample reset (clears `products` and `bills` and inserts 15 sample hardware products):
     ```bash
     cd server
     npm run seed
     npm run migrate
     ```

4. **Run the app**
   - Terminal 1 (Backend):
     ```bash
     cd server
     npm run dev
     ```
   - Terminal 2 (Frontend):
     ```bash
     cd client
     npm run dev
     ```
   - Open `http://localhost:5173` in your browser.

## API Endpoints

All write endpoints (`POST`, `PATCH`) require a valid active `X-User-Id` header (except self-adding a user at the counter gate when `X-User-Id` is omitted on `POST /api/users`). Invalid or missing `X-User-Id` returns HTTP `401` `{ "error": "Select a valid user" }`. All error responses return JSON `{ "error": "message" }`.

### Users
- `GET /api/users` — List active users (`?includeInactive=true` for all users).
- `POST /api/users` — Create a counter user (`name`, 10-digit unique `phone`); auto-generates `userId` (`U001`, ...).
- `PATCH /api/users/:id` — Edit `name`/`phone` or deactivate (`active: false`); users are never hard-deleted.

### Products
- `GET /api/products?search=` — List products sorted by name (case-insensitive `search` filter).
- `POST /api/products` — Add product (`name`, `unit`, `price >= 0`, optional `costPrice >= 0`, `stock >= 0`).
- `PATCH /api/products/:id` — Update `name`, `unit`, `price`, or `costPrice` (logged to `auditlogs`).
- `POST /api/products/:id/restock` — Add `{ quantity }` (`> 0`) to stock and record `STOCK_ADDED` in one transaction.

### Offers
- `GET /api/offers` — List offers (`?active=true` for active only).
- `POST /api/offers` — Create an item or bill offer (rejects percent offers above `MAX_DISCOUNT_PERCENT`).
- `PATCH /api/offers/:id` — Update or activate/deactivate an offer.

### Bills
- `POST /api/bills/preview` — Compute live totals, applied/rejected offers, margin warnings, and stock checks without writing.
- `POST /api/bills` — Create bill (`items`, optional `billOfferId`, required `approval: { confirmed: true }`) inside a MongoDB transaction with profit protection and `BILL_CREATED` audit log.
- `GET /api/bills` — List bills newest first (supports `?limit=100&page=1`).
- `GET /api/bills/:id` — Get single bill with line items and user attribution.
- `POST /api/bills/:id/return` — Mark bill `"returned"`, restore stock for every line item, record `returnedBy`, and log `BILL_RETURNED` in one transaction.

### Reports & Audit
- `GET /api/reports/low-stock` — Products with `stock < LOW_STOCK_THRESHOLD`.
- `GET /api/reports/today` — Today's active sales (`totalSales`, `billCount`, `revenue`, `discountGiven`, `estimatedProfit`, `profitStatus`) for `Asia/Kolkata`.
- `GET /api/reports/best-sellers` — Top products by quantity sold this month (`Asia/Kolkata`, active bills only).
- `GET /api/audit?limit=100&userId=` — Audit trail newest first, filterable by `userId`.
- `GET /api/health` — Returns server status, `gstRate`, `lowStockThreshold`, and discount/margin policy caps.
