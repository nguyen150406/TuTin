CREATE TABLE "family_alerts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"link_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "family_alerts_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "family_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_hash" text NOT NULL,
	"owner_label" text NOT NULL,
	"recipient_label" text NOT NULL,
	"recipient_email" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"scope" text DEFAULT 'risk_alerts' NOT NULL,
	"confirm_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "family_links_confirm_token_unique" UNIQUE("confirm_token")
);
--> statement-breakpoint
CREATE INDEX "family_alerts_link_idx" ON "family_alerts" USING btree ("link_id","created_at");--> statement-breakpoint
CREATE INDEX "family_links_owner_idx" ON "family_links" USING btree ("owner_hash","status");