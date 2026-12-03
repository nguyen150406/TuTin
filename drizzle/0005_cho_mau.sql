-- Chạy lại được (03/12): DB chính thức đã áp bản PR #48 của file này (thiếu 10 cột dưới), PR #49 tạo lại file với mốc mới
-- nên Drizzle chạy lại nó. IF NOT EXISTS + ADD COLUMN IF NOT EXISTS: DB cũ được bổ sung cột, DB mới không đổi gì.
CREATE TABLE IF NOT EXISTS "cho_mau_orders" (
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
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "quantity" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "shipping_vnd" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "discount_vnd" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "shipping_method" text DEFAULT 'tieu_chuan' NOT NULL;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "payment_method" text DEFAULT 'vi_mo_phong' NOT NULL;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "voucher" text;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "checkout_id" text;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "cancelled_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "cancel_reason" text;
--> statement-breakpoint
ALTER TABLE "cho_mau_orders" ADD COLUMN IF NOT EXISTS "received_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cho_mau_returns" (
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
CREATE INDEX IF NOT EXISTS "cho_mau_orders_buyer_idx" ON "cho_mau_orders" USING btree ("buyer_hash","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cho_mau_returns_buyer_idx" ON "cho_mau_returns" USING btree ("buyer_hash","order_id");