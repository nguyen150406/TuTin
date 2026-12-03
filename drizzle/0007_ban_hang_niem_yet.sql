CREATE TABLE "ban_hang_listings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"title" text NOT NULL,
	"price_vnd" bigint,
	"stock" integer,
	"draft" jsonb NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ban_hang_listings" ADD CONSTRAINT "ban_hang_listings_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ban_hang_listings_sku_idx" ON "ban_hang_listings" USING btree ("account_id","sku");