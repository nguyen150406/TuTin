CREATE TABLE "cho_mau_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"buyer_hash" text NOT NULL,
	"product_id" text NOT NULL,
	"variant" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"price_vnd" integer NOT NULL,
	"shipping_vnd" integer DEFAULT 0 NOT NULL,
	"discount_vnd" integer DEFAULT 0 NOT NULL,
	"shipping_method" text DEFAULT 'tieu_chuan' NOT NULL,
	"payment_method" text DEFAULT 'vi_mo_phong' NOT NULL,
	"voucher" text,
	"checkout_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"received_at" timestamp with time zone,
	CONSTRAINT "cho_mau_orders_code_unique" UNIQUE("code")
);
--> statement-breakpoint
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
CREATE INDEX "cho_mau_orders_buyer_idx" ON "cho_mau_orders" USING btree ("buyer_hash","created_at");--> statement-breakpoint
CREATE INDEX "cho_mau_returns_buyer_idx" ON "cho_mau_returns" USING btree ("buyer_hash","order_id");