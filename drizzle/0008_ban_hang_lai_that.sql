CREATE TABLE "ban_hang_costs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"channel" text,
	"kind" text NOT NULL,
	"period_from" timestamp with time zone NOT NULL,
	"period_to" timestamp with time zone NOT NULL,
	"amount_vnd" bigint NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ban_hang_fee_versions" (
	"account_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"commission_pct" double precision,
	"payment_pct" double precision,
	"payment_fixed_vnd" integer,
	"service_pct" double precision,
	"service_cap_vnd" integer,
	"seller_pays_shipping" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ban_hang_fee_versions_account_id_channel_effective_from_pk" PRIMARY KEY("account_id","channel","effective_from")
);
--> statement-breakpoint
ALTER TABLE "ban_hang_costs" ADD CONSTRAINT "ban_hang_costs_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ban_hang_fee_versions" ADD CONSTRAINT "ban_hang_fee_versions_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ban_hang_costs_account_idx" ON "ban_hang_costs" USING btree ("account_id","period_to");