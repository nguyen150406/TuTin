CREATE TABLE "ban_hang_alloc_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"trigger" text NOT NULL,
	"changes" jsonb NOT NULL,
	"moved_units" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ban_hang_alloc_settings" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"auto" boolean DEFAULT true NOT NULL,
	"reserve_pct" integer DEFAULT 10 NOT NULL,
	"min_per_channel" integer DEFAULT 2 NOT NULL,
	"locked_skus" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"locked_channels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ban_hang_momo_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"order_id" text NOT NULL,
	"request_id" text NOT NULL,
	"amount_vnd" bigint NOT NULL,
	"items" jsonb NOT NULL,
	"note" text,
	"pay_url" text,
	"qr_data" text,
	"deeplink" text,
	"status" text DEFAULT 'cho_thanh_toan' NOT NULL,
	"result_code" integer,
	"message" text,
	"trans_id" text,
	"pay_type" text,
	"env" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	CONSTRAINT "ban_hang_momo_payments_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
CREATE TABLE "ban_hang_stock_alloc" (
	"account_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"channel" text NOT NULL,
	"qty" integer NOT NULL,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ban_hang_stock_alloc_account_id_sku_channel_pk" PRIMARY KEY("account_id","sku","channel")
);
--> statement-breakpoint
ALTER TABLE "ban_hang_alloc_runs" ADD CONSTRAINT "ban_hang_alloc_runs_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_alloc_settings" ADD CONSTRAINT "ban_hang_alloc_settings_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_momo_payments" ADD CONSTRAINT "ban_hang_momo_payments_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_stock_alloc" ADD CONSTRAINT "ban_hang_stock_alloc_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ban_hang_alloc_runs_account_idx" ON "ban_hang_alloc_runs" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "ban_hang_momo_payments_account_idx" ON "ban_hang_momo_payments" USING btree ("account_id","created_at");