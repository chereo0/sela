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
| 6 | 3D geometry resize | ✅ the spot's real meshes are scaled along the face's width / height (`applySpotScale` in `VenueModel.tsx`), live while typing |
| 7 | Booking visualization (status colours, company labels) | ✅ booked red, reserved amber, not-for-sale grey; company name over confirmed bookings |
| 8 | Admin sidebar in the 3D view | ✅ `AdminSpotPanel.tsx`: size, price (fixed / per m²), for sale / not; GO TO DASHBOARD button (admins only) |
| 9 | Dashboard pages | ⏳ |
| 10 | Realtime in the browser | 🟡 3D view subscribes to the "venue" channel and re-fetches (`liveSpots.ts`); dashboard not yet |
| 11 | Testing | 🟡 service tests pass (12/12) |
| 12 | Documentation | ⏳ |

## Files (phases 1–5)

- `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts`, `prisma.config.ts`
- `src/server/{db,auth,admin-gate,http,audit,realtime,serialize,supabase}.ts`, `src/server/services/{spots,bookings,companies,dashboard}.ts`
- `src/app/api/auth/{login,verify,resend-code,register,logout,me}`, `src/app/login/{page,LoginForm}.tsx`, `spots`, `spots/[id]{,/dimensions,/price,/status}`, `bookings`, `bookings/[id]{,/cancel}`, `companies{,/[id]}`, `halls{,/[id]}`, `dashboard/{overview,analytics,recent-bookings,hall-statistics}`
- `src/proxy.ts`, `.env.example`, `tests/services.test.ts`
- Removed: `src/lib/db.ts` (JSON-file store), `src/app/api/ad-types`

## Files (phases 6–8)

- `src/components/venue/liveSpots.ts` — live spot data (+ who is viewing) from `/api/spots` and `/api/auth/me`, refreshed on Supabase Realtime broadcasts
- `src/components/venue/AdminSpotPanel.tsx` — admin editing panel, shown instead of the spot card for admins
- `src/components/venue/VenueModel.tsx` — `spotBasis` / `applySpotScale` (resize), status states in `applyHighlight`
- `src/components/venue/VenueScene.tsx` — `spotScale` and floating `labels`
- `src/components/venue/VenueApp.tsx` — merges the database onto the 3D catalog; dev hook `__selaResize(id, w, h)`
- `src/server/services/spots.ts` — public spot list includes the company of a confirmed booking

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
- Resizing scales the ad face itself: the wall or frame it sits on keeps its size, and the logo stretches with the face. A spot split across a hall model and its Blender supplement resizes each part about its own centre.
- Floor-standing items grow upwards from their base (bottom below 1 m in model space); others grow about their centre.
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

## Hall update from the venue team's Blender files (2026-12-04)

Source: `Hall 1.blend`, `Hall 2.blend`, `Hall 3.blend` (Google Drive "Blender Files"), kept locally in
`docs/research/blender-update/` (git-ignored, ~470 MB). They are raw SketchUp imports in the same
absolute site frame as the Venue Hive models (faces match to under 1 cm), but without spot names.

What changed, spot by spot (`node scripts/halls/assign-panels.mjs <hall>`):

| Hall | Before | After | Kept | Split | New | Gone |
|---|---|---|---|---|---|---|
| Hall 1 | 94 | 102 | 94 | — | 8 | — |
| Hall 2 | 168 | 189 | 158 | 1 → 5 | 26 | 9 |
| Hall 3 | 228 | 230 | 204 | 11 → 22 | 4 | 13 |

- Gone: Hall 2 centre pillar posters, two centre wall posters, one wing screen and one entrance glass
  poster (now aluminium / brass / plain in the file); Hall 3 zone C hanging banners (replaced by four
  long 3 m bands = the 4 new spots) and three D-column covers.
- Split: Hall 2's big outdoor left-side poster at the 2nd entry is five separate posters; Hall 3's
  eleven "CY-CC-D …-b" column covers are two halves each.
- New spots are named `H1-NEW-01` … with a price per m² taken from the nearest spot on the same side;
  rename / re-price them in the admin. Hall 1's `H1-NEW-05` / `-06` are two 45 × 17 m pink faces.
- Kept spots keep their name, official size and price; only their 3D surface is the new panel.

How it is built:

1. `blender -b "Hall N.blend" --python scripts/blender/spot_panels.py -- scan panels-hallN.json` lists the
   ad panels (pink / blue, split at corners).
2. `blender -b --factory-startup --python scripts/blender/adfaces.py -- ad-cur-hallN.json public/venue/hallN.glb`
   lists the current model's ad faces per spot.
3. `node scripts/halls/assign-panels.mjs hallN` matches them → `scripts/halls/hallN-layout.json` and the
   panel → surface mapping. Run it against the catalog built *without* the layouts (move the layout
   files away, `node scripts/build-venue.mjs`, then assign).
4. `blender -b "Hall N.blend" --python scripts/blender/spot_panels.py -- export mapping-hallN.json public/venue/hallN-spots.glb`
   writes the spot layer: one mesh per spot, 1.5 cm in front of the wall.
5. `node scripts/build-venue.mjs` applies the layouts to the catalog; `npm run db:seed` updates the
   database (removed spots are deleted when never booked, otherwise taken off sale).

In the 3D view the spot layer carries every spot; the Venue Hive hall models' own ad faces are shown
plain underneath (exact material list `OLD_AD` in `VenueModel.tsx`).

## Roads and speed (2026-12-04)

**Roads.** The venue team's master site model (`road.blend`, 575 MB: the whole 22 × 7 km site, 48 M
triangles) has the same ground layout as the site's outdoor model (checked on a 22 m grid around the
venue). Its road surfaces within 1.5 km of the venue are now the site's roads:

- `scripts/blender/roads.py` exports the faces of `Exposed Aggregate (92ITYU)` (roads) and
  `Polished Concrete (6GLVX8)` (car parks, hard ground) as one mesh each → `public/venue/roads.glb`
  (0.4 MB, 18 k triangles, WebP textures).
- `projectRoad` (`pavingTexture.ts`) maps them from above at the texture's real size (2.5 m / 4 m a
  repeat), measured from the mesh's corner, so nothing stretches or swims.
- `hideOldRoads` lowers the outdoor model's own asphalt and flat concrete ground to 0.40 m, under the
  road layer (≈0.49 m): where the file has no road, the old surface still fills the gap. Kerbs,
  markings and steps are untouched.
- Working files (cut-outs, plans, extracted textures) are in `docs/research/road/` (git-ignored).

**Speed.**

| | Before | After |
|---|---|---|
| 3D downloads | 123 MB | 71 MB |
| Draw calls per frame (overview) | ~2 350 | ~870 |
| Triangles per frame (overview) | 7.3 M | 3.4 M |
| Frame rate (preview browser, overview) | ~14 fps | ~30 fps |

- `scripts/optimize-models.mjs` (needs `@gltf-transform/cli`, a dev dependency): textures ≤ 2048 px as
  WebP, supplements and the outdoor model welded and gently simplified, Draco again. Always starts
  from the originals kept in `docs/research/models-original/` (git-ignored), so it can be re-run.
  Names are kept (the site finds spots, roofs and plain surfaces by name).
- Screen-size culling (`cullSmall`, `VenueModel.tsx`): fixed details under 1.5 px on screen are not
  drawn (ad spots never culled).
- The sun's shadow map is redrawn only when the view moves to a new 8 m grid point, or once a second,
  instead of every frame (`VenueLighting.tsx`).

**Hall 1 details.** `scripts/blender/details.py` exports the 7 loading gates from the venue files
(`public/venue/hall1-details.glb`); `cutAwayInside` removes Venue Hive's closed boxes in their place.
Walls whose texture coordinates collapsed (streaks) are re-mapped flat at load (`uvFix.ts`).
