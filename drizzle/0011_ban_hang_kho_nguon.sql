-- Kho xuất nhập + nguồn hàng của Kênh người bán. Viết để chạy lại được (IF NOT EXISTS): máy đã chạy bản 0010_ban_hang_kho_nguon cũ không bị kẹt.
CREATE TABLE IF NOT EXISTS "ban_hang_stock_docs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"supplier_id" uuid,
	"reason" text,
	"note" text,
	"total_vnd" bigint DEFAULT 0 NOT NULL,
	"applied" jsonb,
	"source" text DEFAULT 'nguoi_ban' NOT NULL,
	"ordered_at" timestamp with time zone,
	"expected_at" timestamp with time zone,
	"posted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ban_hang_stock_moves" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"doc_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"qty_ordered" integer DEFAULT 0 NOT NULL,
	"qty_defect" integer DEFAULT 0 NOT NULL,
	"qty" integer NOT NULL,
	"unit_cost_vnd" bigint
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ban_hang_supplier_quotes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"unit_cost_vnd" bigint NOT NULL,
	"ship_per_unit_vnd" bigint DEFAULT 0 NOT NULL,
	"moq" integer DEFAULT 1 NOT NULL,
	"lead_days" integer NOT NULL,
	"defect_pct" double precision DEFAULT 0 NOT NULL,
	"note" text,
	"quoted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ban_hang_suppliers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"region" text,
	"contact" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ban_hang_stock_docs" ADD CONSTRAINT "ban_hang_stock_docs_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ban_hang_stock_docs" ADD CONSTRAINT "ban_hang_stock_docs_supplier_id_ban_hang_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."ban_hang_suppliers"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ban_hang_stock_moves" ADD CONSTRAINT "ban_hang_stock_moves_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ban_hang_stock_moves" ADD CONSTRAINT "ban_hang_stock_moves_doc_id_ban_hang_stock_docs_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."ban_hang_stock_docs"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ban_hang_supplier_quotes" ADD CONSTRAINT "ban_hang_supplier_quotes_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ban_hang_supplier_quotes" ADD CONSTRAINT "ban_hang_supplier_quotes_supplier_id_ban_hang_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."ban_hang_suppliers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ban_hang_suppliers" ADD CONSTRAINT "ban_hang_suppliers_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ban_hang_stock_docs_code_idx" ON "ban_hang_stock_docs" USING btree ("account_id","code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ban_hang_stock_docs_time_idx" ON "ban_hang_stock_docs" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ban_hang_stock_moves_sku_idx" ON "ban_hang_stock_moves" USING btree ("account_id","sku");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ban_hang_stock_moves_doc_idx" ON "ban_hang_stock_moves" USING btree ("doc_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ban_hang_supplier_quotes_sku_idx" ON "ban_hang_supplier_quotes" USING btree ("account_id","sku","quoted_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ban_hang_suppliers_name_idx" ON "ban_hang_suppliers" USING btree ("account_id","name");