CREATE TABLE "checks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cache_key" text,
	"mode" text DEFAULT 'tham_dinh' NOT NULL,
	"input" text NOT NULL,
	"answer" text,
	"status" text NOT NULL,
	"verdict" text,
	"result" jsonb,
	"events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"trace" jsonb,
	"duration_ms" integer,
	"rounds" integer,
	"tokens_in" integer,
	"tokens_out" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cache_until" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "checks_cache_idx" ON "checks" USING btree ("cache_key","cache_until");