CREATE TABLE "game_rooms" (
  "id" UUID NOT NULL, "host_id" UUID NOT NULL, "title" TEXT NOT NULL,
  "game_slug" TEXT, "create_hash" TEXT NOT NULL, "state" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1, "invite_code" TEXT NOT NULL,
  "invite_expires_at" TIMESTAMPTZ NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "game_rooms_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "game_rooms_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "game_rooms_invite_code_key" ON "game_rooms"("invite_code");
CREATE INDEX "game_rooms_host_id_created_at_idx" ON "game_rooms"("host_id", "created_at");
CREATE TABLE "game_members" (
  "room_id" UUID NOT NULL, "user_id" UUID NOT NULL, "name" TEXT NOT NULL,
  "role" TEXT NOT NULL, "seat_id" TEXT, "shelf_id" TEXT,
  CONSTRAINT "game_members_pkey" PRIMARY KEY ("room_id", "user_id"),
  CONSTRAINT "game_members_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "game_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "game_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "game_members_room_id_seat_id_key" ON "game_members"("room_id", "seat_id");
CREATE INDEX "game_members_user_id_idx" ON "game_members"("user_id");
CREATE TABLE "game_commands" (
  "room_id" UUID NOT NULL, "user_id" UUID NOT NULL, "request_id" UUID NOT NULL,
  "hash" TEXT NOT NULL, "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "game_commands_pkey" PRIMARY KEY ("room_id", "user_id", "request_id"),
  CONSTRAINT "game_commands_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "game_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
