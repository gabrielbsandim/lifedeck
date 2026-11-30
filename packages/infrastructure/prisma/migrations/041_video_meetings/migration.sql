-- Zoom and Teams accounts a host links, one per provider, and the call each
-- booking got from them, so it can be moved, deleted and shown to the client.
CREATE TABLE "video_connections" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "external_account_id" TEXT NOT NULL,
    "account_email" TEXT,
    "access_token" TEXT NOT NULL,
    "refresh_token" TEXT NOT NULL,
    "token_expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "video_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "video_connections_owner_id_provider_key" ON "video_connections"("owner_id", "provider");
CREATE INDEX "video_connections_provider_external_account_id_idx" ON "video_connections"("provider", "external_account_id");

ALTER TABLE "video_connections" ADD CONSTRAINT "video_connections_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "bookings" ADD COLUMN "meeting_provider" TEXT;
ALTER TABLE "bookings" ADD COLUMN "meeting_external_id" TEXT;
ALTER TABLE "bookings" ADD COLUMN "meeting_url" TEXT;
