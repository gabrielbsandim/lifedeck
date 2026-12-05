-- Security-relevant account actions. No foreign key to users on purpose: the
-- record of an account deletion has to outlive the account.
CREATE TABLE "audit_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "metadata" JSONB,
    "request_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_events_user_id_created_at_idx" ON "audit_events"("user_id", "created_at");
