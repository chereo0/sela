# Development status — admin management system

Updated after each phase. Plan agreed 2026-12-02.

## Architecture (adapted to this project)

| Spec | Here | Why |
|---|---|---|
| Express server in `backend/` | Next.js route handlers in `src/app/api/**`, logic in `src/server/` (services, auth, http, audit, realtime) | The site runs on Vercel, which can't host a long-running Express server. Same REST endpoints. |
| Socket.IO | Supabase Realtime broadcast (`src/server/realtime.ts`), sent after commit | Vercel can't hold websocket connections. |
| JWT + bcrypt | Supabase Auth (bcrypt + JWT); role in our `User` table, checked on every admin endpoint | Chosen with the user (Supabase, email + password). |
| Stand width × depth | Ad surface width × height (depth optional) | The spots are wall/pillar/glass posters and hanging screens in the Venue Hive models. |

Stack: Next.js 16, React Three Fiber, Prisma 7 (`prisma-client` + `@prisma/adapter-pg`), PostgreSQL (Supabase in production, `prisma dev` locally), zod.

## Phases

| # | Phase | Status |
|---|---|---|
| 1 | Project analysis | ✅ |
| 2–3 | Database: Prisma schema, migrations (incl. CHECK constraints), seed from the 3D catalog | ✅ |
| 4 | Auth: Supabase login/register/logout/me, roles, `requireAdmin`, `proxy.ts` session refresh; admin two-step sign-in (password + emailed code), `/login` page | ✅ tested against Supabase · ⏳ code email needs the template change below |
| 5 | Spot / booking / company / hall / dashboard APIs | ✅ |
| 6 | 3D geometry resize | ⏳ next |
| 7 | Booking visualization (status colours, company labels) | ⏳ |
| 8 | Admin sidebar in the 3D view | ⏳ |
| 9 | Dashboard pages | ⏳ |
| 10 | Realtime in the browser | ⏳ (server side done) |
| 11 | Testing | 🟡 service tests pass (12/12) |
| 12 | Documentation | ⏳ |

## Files (phases 1–5)

- `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts`, `prisma.config.ts`
- `src/server/{db,auth,admin-gate,http,audit,realtime,serialize,supabase}.ts`, `src/server/services/{spots,bookings,companies,dashboard}.ts`
- `src/app/api/auth/{login,verify,resend-code,register,logout,me}`, `src/app/login/{page,LoginForm}.tsx`, `spots`, `spots/[id]{,/dimensions,/price,/status}`, `bookings`, `bookings/[id]{,/cancel}`, `companies{,/[id]}`, `halls{,/[id]}`, `dashboard/{overview,analytics,recent-bookings,hall-statistics}`
- `src/proxy.ts`, `.env.example`, `tests/services.test.ts`
- Removed: `src/lib/db.ts` (JSON-file store), `src/app/api/ad-types`

## Rules enforced

- No duplicate active bookings: row lock (`FOR UPDATE`) in the booking transaction + unique `Booking.activeSpotKey` (set only while PENDING/CONFIRMED) + a CHECK constraint tying it to the status.
- Sizes > 0, ≤ 3× the size built in the model; prices ≥ 0; end date ≥ start date — validated in the API and by database CHECK constraints.
- Booking history is never deleted (CANCELLED / REJECTED + `BookingEvent` rows); price and size snapshots on each booking.
- Resizing a reserved/booked spot needs `confirmBooked: true` and is written to the booking's history; the booking keeps its agreed size and price.
- Admin sign-in needs the password AND a code emailed to the admin (`src/server/admin-gate.ts`). A Supabase session alone (password only or code only, e.g. signing in to Supabase directly) gives no admin power: admin endpoints and `/admin` also need a signed `sela_admin` cookie that only `/api/auth/verify` issues, bound to that user and Supabase session (12 h).
- Admin writes go to `AuditLog`. Login, sign-up, booking and admin writes are rate-limited (per server instance).

## Testing

`npm test` (local DB): 12/12 pass — multi-spot booking, double booking refused, two simultaneous bookings → exactly one wins, clients see only their own bookings, client can't confirm, confirm → BOOKED + history, resizing a booked spot needs confirmation, invalid sizes refused, price per m² follows size, cancel frees the spot and keeps the record, invalid status transitions refused, dashboard counts match the database.

Supabase (2026-12-04): migrations applied, seed done (3 halls, 490 spots, admin). Checked by hand: admin password → `{step:"code"}` and no session; admin APIs 401 before the code; wrong code refused; verify without the password step refused; `/admin` redirects to `/login`. Not yet: entering a real emailed code (needs the template change), realtime delivery.

`npm test` uses `DATABASE_URL` from `.env.local`, which now points at Supabase — run the tests against the local `prisma dev` database, not the live one.

## Outstanding / known issues

- Supabase project values (and `ADMIN_SESSION_SECRET`) must go in Vercel too (see `.env.example`).
- Admin code email: Supabase → Authentication → Emails → **Magic Link** template must show `{{ .Token }}` (otherwise the email has only a link, no code). Supabase's built-in sender only delivers to the project's team members and a few emails per hour — set up custom SMTP (Authentication → Emails → SMTP Settings, e.g. Resend or Brevo) before going live.
- 33 spots arrive BOOKED from the Venue Hive catalog without a booking/company: they show as booked with no company name.
- Rate limiting is per serverless instance (not a global limit).
- The old `/admin` page still targets the removed draft API; it is replaced in phase 9.

## Local development (Windows, PowerShell)

```powershell
npm install
npx prisma dev --name sela --detach
npm run db:deploy
npm run db:seed
npm run dev
npm test
```
