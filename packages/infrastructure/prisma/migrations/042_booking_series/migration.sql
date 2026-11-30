-- Weekly series: every session is a real booking sharing one series id, and a
-- service opts in to letting clients book one from the public page.
ALTER TABLE "bookings" ADD COLUMN "series_id" TEXT;
CREATE INDEX "bookings_series_id_idx" ON "bookings"("series_id");

ALTER TABLE "booking_services" ADD COLUMN "allow_recurring" BOOLEAN NOT NULL DEFAULT false;
