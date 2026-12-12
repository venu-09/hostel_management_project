# HostelHub — Delivery plan

This plan turns the product requirements in [`CLAUDE.md`](../CLAUDE.md) (the PRD) into a
buildable, testable MVP. The PRD's Phase 1 (FR-01 – FR-17) is the target; items that need
third-party contracts (payment gateway, WhatsApp, KYC) are replaced by honest offline
equivalents and listed under *Deferred*.

## 1. Scope

| PRD ref | Capability | MVP implementation |
|---|---|---|
| FR-01 | Organization & multi-property setup | Sign-up creates an organization + owner. Properties (PG / hostel / co-living) with notice period, billing due day, late fee. Archive instead of delete. |
| FR-02 | Room & bed inventory | Rooms with floor/type, beds with rent. Bed state derived from stays: vacant / reserved / occupied / maintenance. Physical vs sellable capacity. |
| FR-03 | Allocation & transfer | Reserve or check in a resident to a bed; transfer with effective date. **Database-level partial unique indexes** guarantee one live stay per bed and per resident, so concurrent requests produce exactly one winner. |
| FR-04 | Resident onboarding | Profile, contacts, emergency contact, ID type + last 4 digits only (data minimisation), duplicate-phone detection, portal invitation link. |
| FR-05 | Bulk migration | CSV import with dry-run preview, row-level validation, duplicate detection and optional opening balance. Re-importing the same file creates no duplicates. |
| FR-06 | Check-in & history | Check-in converts a reservation into an active stay; full stay timeline per resident. |
| FR-07 | Recurring billing | Monthly cycle per property, prorated for partial months, extra charges & discounts. **Unique (stay, period)** makes re-running a cycle a no-op. Mid-month transfers bill only the rent difference. |
| FR-08 | Payments & receipts | Cash / UPI / bank / card records, partial and advance payments, numbered receipts, idempotency key per submission so double-clicks create one payment. |
| FR-09 | Ledger & reconciliation | Payments allocate FIFO to the oldest open invoice; unallocated money is advance credit. Corrections are appended as adjustment credits — never edits. Resident-visible ledger with running balance. |
| FR-10 | Notice, checkout & deposit settlement | Notice with policy-based exit date, itemised deductions, optional deposit-to-dues application, approval (maker-checker), physical exit, single refund. Refund can never exceed the refundable balance. |
| FR-11 | Expenses & finance reports | Expenses by category/property; collections, dues ageing, income vs expense; deposits reported as a liability, never revenue. CSV export. |
| FR-12 | Maintenance & complaints | Tickets with priority, assignee, status timeline, reopen; urgent tickets surfaced on the dashboard. |
| FR-13 | Announcements | Org-wide or per-property notices for residents and/or staff. |
| FR-14 | Staff & access | Individual staff invites per role and property scope; deactivation immediately invalidates sessions. |
| FR-15 | Resident portal | Own room, dues, invoices, receipts, ledger, complaints, notices, give notice. |
| FR-16 | Dashboard | Occupancy, sellable vacancy, collections, overdue dues, upcoming departures, open tickets. |
| — | Audit | Every state-changing action writes an audit entry (actor, action, entity, summary). |

### Deferred (documented, not faked)

* Online payment gateway (UPI collect, card) — payment provider contract required. Payments are
  recorded offline; the data model already separates `method` and `reference`.
* WhatsApp / SMS / email delivery — invitation and reminder links are shown to the admin to share.
* Document uploads (ID scans, agreements) — needs object storage; only metadata is stored.
* FR-17 platform subscriptions, P2/P3 modules (attendance, gate passes, mess, guardians…).

## 2. Architecture

```
Next.js 16 (App Router, React 19, Server Components + Server Actions)
├─ src/app            routes: (auth) login/register/invite, (app) staff console, portal
├─ src/app/actions    thin server actions: authenticate → validate (zod) → service → revalidate
├─ src/server
│  ├─ auth            session (signed JWT cookie, DB-checked each request), RBAC, guards
│  ├─ domain          pure business rules: money, proration, allocation, settlement
│  └─ services        transactional use-cases, always scoped by organization (+ property)
├─ src/lib            db client, validation schemas, formatting
└─ prisma             schema, migrations (incl. hand-written partial unique indexes), seed
```

Key decisions

* **One deployable** — Next.js serves UI and backend (server actions + route handlers for CSV
  export), as required by the brief.
* **Postgres + Prisma 7** (driver adapter `pg`). Money is stored as integer **paise**; no floats.
* **Correctness in the database, not only in code**: partial unique indexes for live stays,
  unique `(stay, period)` invoices, unique payment idempotency keys, unique settlement per stay.
* **Multi-tenancy**: every row carries `organizationId`; every service call receives a context
  built from the verified session — IDs from the client are never trusted on their own.
* **Session revocation**: the cookie is a signed JWT carrying a `sessionVersion`; each request
  re-checks the user is active and the version matches, so deactivation is immediate.
* **Pure domain layer** (`src/server/domain`) so the rules the PRD cares about are unit-testable
  without a database.

## 3. Roles (subset of PRD §7)

| Role | Can |
|---|---|
| Owner | Everything in the organization, incl. staff and settlement approval |
| Manager | Properties, rooms, residents, allocation, billing, tickets, announcements (assigned properties) |
| Accountant | Billing, payments, expenses, reports, settlement approval (assigned properties) |
| Maintenance | Only tickets assigned to them — no finance or identity data |
| Resident | Only their own records through the portal |

## 4. Phases

| Phase | Output | Exit check |
|---|---|---|
| 0. Plan | This document, data model | Scope mapped to PRD |
| 1. Scaffold | Next.js, Tailwind + shadcn/ui, Prisma, lint, test runners | `npm run build` passes |
| 2. Backend | Schema + migrations, auth, RBAC, domain rules, services, seed | Unit + integration tests green |
| 3. Frontend | Staff console, resident portal, auth flows, loading/empty/error states | Manual walkthrough of every journey |
| 4. Testing | Vitest unit/integration, Playwright end-to-end journeys | `npm test` and `npm run test:e2e` green |
| 5. Ship | README, AI usage log, deployment (Vercel + managed Postgres) | Live URL with demo data |

## 5. Test strategy

* **Unit (Vitest)** — proration, rounding, FIFO allocation, settlement maths (the PRD example
  10 000 − 2 000 = 8 000), permission matrix, validation schemas.
* **Integration (Vitest + real Postgres)** — concurrent bed allocation has one winner, re-running
  a billing cycle creates nothing, duplicate payment submission is ignored, refund cannot be
  duplicated or exceed the deposit, cross-organization and cross-property access is denied,
  deactivated staff lose access.
* **End-to-end (Playwright)** — owner onboarding → property → beds → resident → check-in →
  invoice → payment → receipt; resident portal; complaint lifecycle; permission denial for
  maintenance staff.
