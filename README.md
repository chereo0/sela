# Sela — Virtual Venue Ad Booking (draft)

Walk through the venue in 3D, click an ad space, preview your design on it, and request a booking.

## Run

```bash
npm install
npm run dev
```

- Venue: http://localhost:3000
- Admin (prices + booking requests): http://localhost:3000/admin — **no login yet**

## Plugging in the Blender model

1. In Blender, name every ad object after its spot id: `AD_LED_01`, `AD_BANNER_03`, `AD_POSTER_02`, …
   (full list in `src/lib/seed.ts`; add/remove spots there to match the model).
2. Export: File → Export → glTF 2.0 → format **glTF Binary (.glb)**.
3. Save it as `public/models/venue.glb`.
4. In `src/lib/config.ts` set `VENUE_MODEL_URL = "/models/venue.glb"`.

## Where things live

| What | File |
| --- | --- |
| Ad types, prices, spots (seed data) | `src/lib/seed.ts` |
| Storage (JSON file in `data/` for now) | `src/lib/db.ts` |
| API: spots / bookings / prices | `src/app/api/**` |
| 3D scene, walk + orbit controls | `src/components/venue/*` |
| Admin dashboard | `src/app/admin/*` |

## Before going live

- Add login for `/admin` and the admin API routes
- Move storage from `data/db.json` to a real database (Postgres / Supabase)
- Optional: online payment (Moyasar / Tap / Stripe) and email notifications
