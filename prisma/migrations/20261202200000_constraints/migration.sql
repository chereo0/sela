-- Guard rails the app also validates, enforced by the database itself.
ALTER TABLE "Spot"
  ADD CONSTRAINT "Spot_size_positive" CHECK ("width" > 0 AND "height" > 0 AND ("depth" IS NULL OR "depth" > 0)),
  ADD CONSTRAINT "Spot_base_positive" CHECK ("baseWidth" > 0 AND "baseHeight" > 0),
  ADD CONSTRAINT "Spot_area_positive" CHECK ("area" > 0),
  ADD CONSTRAINT "Spot_price_nonneg"  CHECK ("price" >= 0 AND ("pricePerSquareMeter" IS NULL OR "pricePerSquareMeter" >= 0));

ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_price_nonneg" CHECK ("priceSnapshot" >= 0 AND "areaSnapshot" > 0),
  ADD CONSTRAINT "Booking_dates_order"  CHECK ("startDate" IS NULL OR "endDate" IS NULL OR "endDate" >= "startDate"),
  -- an active booking carries its spot as the active key, and only active ones may
  ADD CONSTRAINT "Booking_active_key"   CHECK (
    ("status" IN ('PENDING', 'CONFIRMED') AND "activeSpotKey" = "spotId")
    OR ("status" IN ('CANCELLED', 'REJECTED') AND "activeSpotKey" IS NULL)
  );

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_amount_nonneg" CHECK ("amount" >= 0);
