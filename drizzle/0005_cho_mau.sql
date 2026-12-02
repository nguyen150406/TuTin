CREATE TABLE "cho_mau_returns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"buyer_hash" text NOT NULL,
	"order_id" text NOT NULL,
	"reason" text NOT NULL,
	"resolution" text NOT NULL,
	"description" text NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"check_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "cho_mau_returns_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE INDEX "cho_mau_returns_buyer_idx" ON "cho_mau_returns" USING btree ("buyer_hash","order_id");