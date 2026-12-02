CREATE TABLE "ban_hang_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text,
	"shop_name" text NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ban_hang_accounts_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "ban_hang_channel_fees" (
	"account_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"commission_pct" double precision,
	"payment_pct" double precision,
	"payment_fixed_vnd" integer,
	"service_pct" double precision,
	"service_cap_vnd" integer,
	"seller_pays_shipping" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ban_hang_channel_fees_account_id_channel_pk" PRIMARY KEY("account_id","channel")
);
--> statement-breakpoint
CREATE TABLE "ban_hang_imports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"rows" integer DEFAULT 0 NOT NULL,
	"mapping" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"mapping_source" text NOT NULL,
	"quality" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ban_hang_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"order_code" text NOT NULL,
	"placed_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"sku" text DEFAULT '' NOT NULL,
	"product_name" text DEFAULT '' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"gross_vnd" bigint DEFAULT 0 NOT NULL,
	"commission_vnd" bigint,
	"payment_fee_vnd" bigint,
	"service_fee_vnd" bigint,
	"shipping_fee_vnd" bigint,
	"import_id" uuid
);
--> statement-breakpoint
CREATE TABLE "ban_hang_payouts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"import_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"order_code" text NOT NULL,
	"paid_at" timestamp with time zone,
	"status_text" text DEFAULT '' NOT NULL,
	"gross_vnd" bigint DEFAULT 0 NOT NULL,
	"commission_vnd" bigint DEFAULT 0 NOT NULL,
	"payment_fee_vnd" bigint DEFAULT 0 NOT NULL,
	"service_fee_vnd" bigint DEFAULT 0 NOT NULL,
	"shipping_fee_vnd" bigint DEFAULT 0 NOT NULL,
	"adjustment_vnd" bigint DEFAULT 0 NOT NULL,
	"net_vnd" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ban_hang_products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"category" text,
	"cost_vnd" bigint,
	"price_vnd" bigint,
	"stock" integer,
	"image_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ban_hang_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ban_hang_channel_fees" ADD CONSTRAINT "ban_hang_channel_fees_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_imports" ADD CONSTRAINT "ban_hang_imports_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_orders" ADD CONSTRAINT "ban_hang_orders_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_payouts" ADD CONSTRAINT "ban_hang_payouts_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_products" ADD CONSTRAINT "ban_hang_products_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_sessions" ADD CONSTRAINT "ban_hang_sessions_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ban_hang_imports_account_idx" ON "ban_hang_imports" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ban_hang_orders_line_idx" ON "ban_hang_orders" USING btree ("account_id","channel","order_code","sku");--> statement-breakpoint
CREATE INDEX "ban_hang_orders_time_idx" ON "ban_hang_orders" USING btree ("account_id","placed_at");--> statement-breakpoint
CREATE INDEX "ban_hang_payouts_order_idx" ON "ban_hang_payouts" USING btree ("account_id","channel","order_code");--> statement-breakpoint
CREATE UNIQUE INDEX "ban_hang_payouts_line_idx" ON "ban_hang_payouts" USING btree ("import_id","line_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ban_hang_products_sku_idx" ON "ban_hang_products" USING btree ("account_id","sku");--> statement-breakpoint
CREATE INDEX "ban_hang_sessions_account_idx" ON "ban_hang_sessions" USING btree ("account_id");