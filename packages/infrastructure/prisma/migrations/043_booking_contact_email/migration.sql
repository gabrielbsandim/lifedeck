-- The address typed on the public form when it differs from the stored client.
-- That booking's notices go there, and the client record stays as it was.
ALTER TABLE "bookings" ADD COLUMN "contact_email" TEXT;
