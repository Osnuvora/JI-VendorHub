# JI VendorHub | District Central

Procurement and vendor management for **Jamaat-e-Islami District Central Karachi**.

- **Phase 1:** authentication, vendor registration and approval, service categories, the tender
  foundation (draft → publish → cancel), secure tender documents and an audit log.
- **Phase 2:** online **sealed bidding**. Admins invite approved vendors, invited vendors submit and
  revise confidential bids until the deadline, bidding closes automatically, and admins compare,
  evaluate and award.
- **Phase 3:** **work orders**. Admins issue a work order for an award; the vendor accepts or declines,
  reports progress with photos/documents and submits completion; admins verify (or return) the
  completion and rate the vendor.

> This is a sealed-bid system, not a live reverse auction: vendors never see competing bids.
> Accounting, payments, invoices and external integrations are intentionally out of scope.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions, `proxy.ts`) |
| Language | TypeScript (strict) |
| UI | Tailwind CSS v4, shadcn/ui (Radix), Lucide icons, Sonner toasts |
| Forms / validation | React Hook Form + Zod 4 (same schemas on client and server) |
| Database | PostgreSQL on **Neon**, Prisma ORM 7 (`@prisma/adapter-pg`) |
| Auth | Custom, database-backed sessions (httpOnly cookie, SHA-256 token hash in DB), scrypt password hashing |

---

## Quick start (local)

Requires **Node.js 20.9+**.

```bash
npm install                       # also runs `prisma generate`
cp .env.example .env              # then fill in DATABASE_URL / DIRECT_URL (see Neon below)
npm run db:deploy                 # apply migrations
npm run db:seed                   # default service categories (no user accounts)
npm run admin:create              # create the first Admin (interactive prompt)
npm run dev                       # http://localhost:3000
```

### Without Neon yet: local Postgres via Prisma

You can develop against a throwaway local PostgreSQL server provided by Prisma:

```bash
npx prisma dev --name ji-vendorhub --detach   # prints a postgres:// TCP URL
```

Put the printed `postgres://…` URL in `.env` as both `DATABASE_URL` and `DIRECT_URL`, and the
shadow database URL (same host, next port) as `SHADOW_DATABASE_URL`. This is for development only.

---

## Neon PostgreSQL setup

1. Sign in at <https://console.neon.tech> and **create a project** (region: closest to your
   server, e.g. *AWS Asia Pacific (Singapore)*). Postgres 16+.
2. On the project dashboard click **Connect**.
3. Copy the **pooled** connection string (toggle *Connection pooling* **on**; the host contains
   `-pooler`) → `DATABASE_URL`.
4. Copy the **direct** connection string (pooling **off**; no `-pooler`) → `DIRECT_URL`.
5. Keep `?sslmode=require` on both URLs.
6. Run `npm run db:deploy`, `npm run db:seed`, then `npm run admin:create`.

Why two URLs? The running app uses the pooled URL (many short connections). Prisma Migrate needs a
direct connection, configured in `prisma.config.ts`.

> Never commit `.env`. It is git-ignored; only `.env.example` (placeholders) is tracked.

---

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon **pooled** URL used by the app at runtime (server-only) |
| `DIRECT_URL` | yes (CLI) | Neon **direct** URL used by Prisma migrations |
| `SHADOW_DATABASE_URL` | no | Only if the DB user cannot create the temporary shadow DB for `migrate dev` |
| `BASE_PATH` | no | Sub-path deployment, e.g. `/BidSystemJI`. Must be set for **both** `build` and `start` |
| `UPLOAD_DIR` | no | Local document storage directory (default `./storage/uploads`, outside `public/`) |
| `MAX_UPLOAD_MB` | no | Per-file upload limit in MB (default `10`) |
| `VENDOR_RATINGS_VISIBLE` | no | `true` lets vendors see their own rating scores (never the admin comment) and notifies them. Default: hidden |
| `CRON_SECRET` | no | Enables `POST /api/cron/close-tenders` (Bearer token, ≥ 32 chars). Unset = endpoint returns 404 |

No variable is prefixed `NEXT_PUBLIC_` except the derived base path, so no secret can reach the browser.

---

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Create & apply a new migration after editing `schema.prisma` (development) |
| `npm run db:deploy` | Apply committed migrations (production / Neon) |
| `npm run db:seed` | Seed default service categories (idempotent) |
| `npm run db:studio` | Prisma Studio |
| `npm run admin:create` | Create an Admin account (interactive) |
| `npm run admin:create -- --reset` | Reset an Admin's password (signs out all their sessions) |
| `npm run tenders:close` | Close every tender whose bid deadline has passed (idempotent) |
| `npm test` | Service-level tests (creates test data — refuses to run against Neon) |

Non-interactive admin creation (e.g. on a server):
`ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… npm run admin:create`.
Admins can never be created through the web interface, and no credentials exist in the source.

---

## Project structure

```
prisma/
  schema.prisma            data model (enums, relations, indexes)
  migrations/              versioned SQL migrations
  seed.ts                  default service categories
prisma.config.ts           Prisma CLI config (direct URL, seed command)
scripts/create-admin.ts    secure initial-admin CLI
scripts/close-tenders.ts   deadline closure CLI (same logic as the cron endpoint)
tests/                     node:test service tests (bids, deadlines, anonymity)
src/
  proxy.ts                 optimistic redirect for signed-out users (no auth decisions)
  app/
    (auth)/                login, vendor registration, registration success
    admin/                 dashboard, vendors, tenders, categories (ADMIN only)
      tenders/[id]/invitations   invite / remove vendors
      tenders/[id]/bids          participation (sealed) → comparison, award
      tenders/[id]/bids/[bidId]  bid versions + evaluation
      tenders/[id]/work-order    issue a work order for the award
      work-orders/               list (search, status) and detail: verify, reject, cancel, rate
    vendor/                dashboard, business profile, invited tenders (VENDOR only)
      tenders/[id]/bid           submit / revise own sealed bid
      work-orders/               own work orders: accept/decline, progress, completion
    account/               change password (both roles)
    notifications/         in-app notifications (both roles)
    api/admin/tenders/[id]/documents   authorised upload Route Handler
    api/documents/[id]                 authorised download Route Handler
    api/cron/close-tenders             scheduled closure (Bearer CRON_SECRET)
    api/vendor/work-orders/[id]/updates  vendor progress / completion upload (multipart)
    api/work-order-files/[id]          authorised work order file download
  components/
    ui/                    shadcn/ui primitives (customised to the design system)
    layout/                app shell, sidebar, mobile nav, user menu
    shared/                page header, stat card, badges, empty state, dialogs, toolbar…
    forms/ tenders/ vendors/  feature components
  lib/
    auth/                  sessions, password hashing, data-access-layer guards
    db/                    Prisma client (pg driver adapter)
    validations/           Zod schemas shared by client and server
    datetime.ts            PKT (UTC+05:00) parsing/formatting
  server/
    */actions.ts           Server Actions (each re-authorises on the server)
    */queries.ts           read queries (server-only)
    bids/submission.ts     bid submission (DB clock, row locks, immutable versions)
    bids/vendor-queries.ts vendor-facing DTOs (own data only)
    bids/admin-queries.ts  comparison / bid detail (sealed until closure)
    tenders/closure-core.ts idempotent deadline closure
    notifications/         notification writer, queries, actions
    work-orders/           work order service (workflow), queries (admin + vendor DTOs), actions
    documents/             upload validation (magic bytes) and access rules
    storage/               storage abstraction + local disk driver
    audit.ts               audit log writer
```

---

## Data model (overview)

| Model | Notes |
| --- | --- |
| `User` | email (unique, lower-case), `passwordHash` (scrypt), `role` (`ADMIN`/`VENDOR`), lockout counters |
| `Session` | SHA-256 hash of the cookie token, expiry (7 days), user agent; cascade-deleted with the user |
| `VendorProfile` | 1:1 with `User`; business details, `status` (`PENDING`/`APPROVED`/`REJECTED`/`SUSPENDED`), status reason, reviewer |
| `ServiceCategory` | unique name & slug, active flag, sort order |
| `VendorServiceCategory` | vendor ↔ category join (composite PK) |
| `Tender` | unique reference number, category, specs, `Decimal` quantity, dates, `status` (`DRAFT`/`PUBLISHED`/`CLOSED`/`AWARDED`/`CANCELLED`), `closedAt`, creator/updater |
| `TenderDocument` | file metadata; opaque `storageKey` never exposed to clients |
| `TenderInvitation` | tender ↔ vendor (unique pair), `INVITED`/`VIEWED`/`BID_SUBMITTED`/`WITHDRAWN`, who/when |
| `Bid` | one per vendor per tender; `versionCount`, `currentVersionId` → latest version |
| `BidVersion` | **immutable** snapshot: `Decimal(14,2)` PKR price, material, brand, delivery days, validity days, notes, submitter, DB-clock timestamp |
| `BidEvaluation` | admin-only scores 1–5 (price, quality, delivery, optional past performance) + notes |
| `TenderAward` | one per tender (unique): selected bid + exact version, vendor, note, admin, date |
| `Notification` | per-user in-app message, optional link, `readAt`, optional unique `dedupeKey` |
| `AuditLog` | actor, `AuditAction` enum, entity type/id, summary, non-sensitive JSON metadata |

Database-level rules added by the Phase 2 migration (hand-written SQL):
`BidVersion` UPDATE/DELETE are rejected by a trigger; INSERT is rejected once the tender is not
`PUBLISHED` or the database clock has reached the deadline; CHECK constraints on prices (> 0),
days (1–365) and scores (1–5).

| `WorkOrder` | one per `TenderAward` (unique); number `WO-YYYY-NNN`; **snapshot** of the agreed terms (price `Decimal(14,2)`, material, brand, tender specs, quantity, location, delivery days) plus completion date, instructions, private admin notes, progress and lifecycle timestamps |
| `WorkProgressUpdate` | append-only progress report or completion submission (percent, description, dates) |
| `WorkOrderDocument` | photo/document attached to an update; same validation and storage as tender documents |
| `VendorRating` | one per completed work order (unique): quality, timeliness, communication 1–5, private comment |

Database-level rules added by the Phase 3 migration: the snapshot columns of `WorkOrder` cannot be
updated and work orders cannot be deleted (trigger); `WorkProgressUpdate` and `VendorRating` are
append-only (trigger); CHECK constraints on price, progress (0–100) and scores (1–5).

### Work order workflow

```
ISSUED ──accept──▶ ACCEPTED ──progress──▶ IN_PROGRESS ──complete──▶ COMPLETION_SUBMITTED ──verify──▶ COMPLETED ──▶ rating
   └──decline──▶ DECLINED                      ▲                              │
                                               └──────── reject (reason) ─────┘
Admin can cancel ISSUED / ACCEPTED / IN_PROGRESS / COMPLETION_SUBMITTED (with reason).
```

The vendor's average rating (shown to admins on the vendor and work order pages) is the mean of
ratings on **completed** work orders.

---

## Security summary

- **Authorisation on the server for everything.** Every page calls `requireAdmin` / `requireVendor`;
  every Server Action calls `assertAdmin` / `assertVendor`; Route Handlers check the session and role.
  `proxy.ts` only redirects signed-out visitors and is never trusted.
- **No cross-vendor access.** Vendor queries take the profile id from the verified session, never from
  the URL or input. Vendors only see published tenders, and only while their status is `APPROVED`
  (checked on every request, so suspension takes effect immediately).
- **Passwords:** scrypt (N=2¹⁵, r=8, p=1, per-user salt); constant-time comparison; equal timing for
  unknown emails; account lock for 15 min after 5 failed attempts; password change signs out other devices.
- **Sessions:** 256-bit random token in an `httpOnly`, `SameSite=Lax`, `Secure` (production) cookie scoped to
  the base path; only its hash is stored.
- **Uploads:** extension allow-list, server-side size limit, **magic-byte verification**, MIME type derived
  from the verified extension, random storage keys, files stored outside `public/`, write-once.
  Downloads go through an authorised handler with `Content-Disposition`, `nosniff` and a sandbox CSP.
  SVG/HTML are not accepted.
- **CSRF:** Server Actions use Next.js origin checks; the upload Route Handler requires a same-origin `Origin` header.
- **Input validation:** Zod on the server for every action; open-redirect-safe `next` parameter.
- **Headers:** `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; `X-Powered-By` removed.
- **Audit log** records approvals/rejections, suspensions/reactivations, vendor edits, tender
  create/update/publish/cancel, document uploads/removals, category changes and password changes —
  never passwords or tokens. Phase 2 adds invitations and their removal, bid submissions and
  revisions (without prices while sealed), automatic closure, evaluations and awards.

### Sealed bidding (Phase 2)

- **Vendor anonymity is enforced in data access.** Vendor pages and actions use
  `src/server/bids/vendor-queries.ts`, which reads only the caller's own invitation and bid
  (vendor id from the session) and maps results to explicit DTOs. Competitor names, prices, bid
  ids, vendor ids, timestamps, versions, evaluations and the winner's identity never leave the
  server. The award is reduced to "awarded / not selected" for the caller.
- **Only invited vendors** (approved, active, invitation not withdrawn) can see a tender, download
  its documents or bid. Suspension takes effect immediately.
- **Sealed until the deadline, even for admins:** before closure the admin UI shows participation
  only (invited / viewed / submitted), and evaluation and award are refused.
- **Deadline enforcement** uses the database clock inside the submission transaction; client
  clocks and client-sent values are ignored. `now() AT TIME ZONE 'UTC'` is used deliberately: the
  pg driver adapter drops the offset of `timestamptz` values, so this keeps comparisons correct
  whatever the database session time zone is. A trigger repeats the check on every version insert.
- **Concurrency:** the tender row is locked `FOR SHARE` (cancellation/closure wait) and the
  invitation row `FOR UPDATE` (a vendor's simultaneous submissions queue). Unique
  `(bidId, versionNumber)`, an optimistic `versionCount` check and unique `TenderAward.tenderId`
  are final safety nets.
- **Money** is validated as a string (positive, ≤ 10 integer digits, ≤ 2 decimals), stored as
  `Decimal(14,2)`, compared/divided with `Prisma.Decimal` and formatted without floating point.

### Work orders (Phase 3)

- Only the awarded vendor can see or act on a work order: vendor queries and the update endpoint
  filter by the vendor profile from the session (another vendor gets "not found"). Vendor-facing data
  is mapped to DTOs without admin notes, creator ids or the rating comment.
- Agreed terms are copied from the award at creation and protected by a database trigger, so later
  tender edits cannot change what was agreed.
- Progress/completion uploads go through `POST /api/vendor/work-orders/:id/updates` (same-origin
  check, ≤ 5 files, same type/size/magic-byte validation as tender documents); files are downloaded
  only through `/api/work-order-files/:id` (admins, or the owning vendor).
- Status changes are conditional updates under a row lock; one work order per award and one
  rating per work order are enforced by unique constraints.
- Audited: creation, acceptance/decline, progress, completion submission, verification/rejection,
  rating and cancellation.

### Automatic closure

Tenders are closed (`PUBLISHED → CLOSED`, audit entry, notifications) by `closeDueTenders()`:

1. **Lazily** — on every admin/vendor tender page, dashboard and bid attempt.
2. **On a schedule** — `POST /api/cron/close-tenders` with `Authorization: Bearer $CRON_SECRET`,
   or `npm run tenders:close`. Both are idempotent (conditional update + notification dedupe keys).

The production schedule is **not configured yet**: it depends on the OSnuvora hosting, which has
not been inspected. Typical options are a system cron entry calling the endpoint every minute, or
the host's scheduled-task feature. Correctness does not depend on it (every bid re-checks the
deadline); it only makes "deadline passed" notifications timely.

**Testing closure locally:** publish a tender with a deadline a few minutes ahead and wait, or
move the deadline of a *test* tender into the past and run `npm run tenders:close`:

```sql
UPDATE "Tender" SET "bidDeadline" = (now() AT TIME ZONE 'UTC') - interval '1 minute'
WHERE "referenceNumber" = 'JI-DC-2026-001';   -- test database only
```

---

## Testing

`npm test` runs service-level tests. `tests/work-orders.test.ts` covers the work order lifecycle,
ownership, snapshot immutability, attachments, completion rejection/verification and ratings.
`tests/bidding.test.ts` covers price validation, submission and
revision, immutability (trigger), concurrent submissions, non-invited/suspended vendors, vendor DTO
anonymity, deadline rejection (app + trigger), idempotent closure, sealed/unsealed comparison and
cancelled tenders. It **creates test data** and refuses to run when `DATABASE_URL` points at Neon.
Use a throwaway PostgreSQL, for example a temporary local server:

```bash
DATABASE_URL="postgres://postgres@localhost:54329/jivh_test" DIRECT_URL="$DATABASE_URL" npm run db:deploy
DATABASE_URL="postgres://postgres@localhost:54329/jivh_test" npm test
```

`npx prisma dev` also works for manual testing, but its embedded database can drop connections
under parallel load, so prefer a real PostgreSQL server for the test suite.

---

## Deploying under `/BidSystemJI`

`basePath` is driven by `BASE_PATH`. With `BASE_PATH=/BidSystemJI`:

- **Static assets** are served from `/BidSystemJI/_next/…` automatically.
- **Navigation** (`next/link`, `redirect()`, `router.push`) applies the prefix automatically.
- **Raw URLs** (upload `fetch`, document links) use `withBasePath()` from `src/lib/paths.ts`.
- **API routes** live at `/BidSystemJI/api/…`.
- **Auth redirects** (`/login?next=…`) and the **session cookie path** (`/BidSystemJI`) follow the prefix.
- **Uploaded files** are never served statically; they stream from `/BidSystemJI/api/documents/:id`.
- **Cron endpoint** is `/BidSystemJI/api/cron/close-tenders`.

Set `BASE_PATH` for **both** `npm run build` and `npm start` (keeping it in `.env` on the server does this).
On Windows Git Bash, prefix commands with `MSYS_NO_PATHCONV=1`, otherwise the shell rewrites `/BidSystemJI`
into a filesystem path (the config rejects such values with a clear error).

The reverse proxy in front of the app must forward `/BidSystemJI/*` **without stripping the prefix**
and pass `Host` / `X-Forwarded-Host` and `X-Forwarded-Proto`. The existing OSnuvora hosting has
not been inspected or changed; that is a separate step before going live.

For multi-server or serverless hosting, replace `LocalDiskStorage` with a cloud driver
(S3/R2/Azure Blob) implementing `StorageDriver` in `src/server/storage/`.

---

## Launch checklist

1. **Database:** `DATABASE_URL` (pooled) and `DIRECT_URL` (direct) point at Neon; run
   `npm run db:deploy` after every update. Never run `prisma migrate reset` on Neon. Enable Neon
   backups / point-in-time restore on the project.
2. **Admin account:** `npm run admin:create` on the server (no default credentials exist).
3. **Sub-path:** `BASE_PATH=/BidSystemJI` set for both `npm run build` and `npm start`; the reverse
   proxy forwards `/BidSystemJI/*` without stripping the prefix and sets `X-Forwarded-Host/Proto`.
4. **HTTPS:** required in production (the session cookie is `Secure` when `NODE_ENV=production`).
5. **Uploads:** `UPLOAD_DIR` on persistent storage that is backed up (tender documents and work
   order photos). For multi-server/serverless hosting, switch to a cloud `StorageDriver`.
6. **Closure schedule (optional but recommended):** set `CRON_SECRET` and call
   `POST /BidSystemJI/api/cron/close-tenders` every minute, or run `npm run tenders:close` from cron.
7. **Ratings visibility:** decide whether vendors see their own scores (`VENDOR_RATINGS_VISIBLE`).
8. **Smoke test** after deployment: sign in as admin, open Dashboard, Tenders, Work orders and
   Notifications; download a document.
