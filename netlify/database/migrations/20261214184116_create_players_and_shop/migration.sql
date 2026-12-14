CREATE TABLE "owned_items" (
	"player_id" text,
	"item_id" text,
	"acquired_at" bigint NOT NULL,
	CONSTRAINT "owned_items_pkey" PRIMARY KEY("player_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "pending_games" (
	"code" text PRIMARY KEY,
	"started_at" bigint NOT NULL,
	"players_json" text NOT NULL,
	"instance_id" text DEFAULT '' NOT NULL,
	"seen_at" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" text PRIMARY KEY,
	"token_hash" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"password_hash" text,
	"password_salt" text,
	"coins" integer DEFAULT 0 NOT NULL,
	"coins_earned" integer DEFAULT 0 NOT NULL,
	"total_points" integer DEFAULT 0 NOT NULL,
	"games_played" integer DEFAULT 0 NOT NULL,
	"rounds_won" integer DEFAULT 0 NOT NULL,
	"correct_answers" integer DEFAULT 0 NOT NULL,
	"buzz_count" integer DEFAULT 0 NOT NULL,
	"total_buzz_ms" bigint DEFAULT 0 NOT NULL,
	"best_buzz_ms" integer,
	"equipped_skin" text DEFAULT 'skin-classic' NOT NULL,
	"equipped_avatar" text DEFAULT 'avatar-initials' NOT NULL,
	"equipped_background" text DEFAULT 'bg-classic' NOT NULL,
	"equipped_effect" text DEFAULT 'effect-classic' NOT NULL,
	"equipped_frame" text DEFAULT 'frame-classic' NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "owned_items_player" ON "owned_items" ("player_id");--> statement-breakpoint
CREATE UNIQUE INDEX "players_name_key_unique" ON "players" ("name_key");--> statement-breakpoint
ALTER TABLE "owned_items" ADD CONSTRAINT "owned_items_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;