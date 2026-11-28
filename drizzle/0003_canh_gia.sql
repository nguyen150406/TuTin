CREATE TABLE "watches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"check_id" uuid NOT NULL,
	"product_name" text NOT NULL,
	"email" text,
	"target_vnd" integer NOT NULL,
	"targets" jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"cancel_token" text NOT NULL,
	"last_checked_at" timestamp with time zone,
	"notified_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watches_cancel_token_unique" UNIQUE("cancel_token")
);
--> statement-breakpoint
CREATE INDEX "watches_status_idx" ON "watches" USING btree ("status","last_checked_at");--> statement-breakpoint
CREATE INDEX "watches_email_idx" ON "watches" USING btree ("email","status");