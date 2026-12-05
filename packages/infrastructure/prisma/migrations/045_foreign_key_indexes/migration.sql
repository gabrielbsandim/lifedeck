-- Foreign keys read on every list, task and booking screen had no index.
CREATE INDEX "list_members_user_id_idx" ON "list_members"("user_id");

CREATE INDEX "tasks_assignee_id_idx" ON "tasks"("assignee_id");

CREATE INDEX "booking_services_owner_id_idx" ON "booking_services"("owner_id");

CREATE INDEX "bookings_service_id_idx" ON "bookings"("service_id");
