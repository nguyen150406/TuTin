-- Món đã kiểm của tài khoản TuTin. Viết để chạy lại được (IF NOT EXISTS), tránh kẹt migration như 0005.
CREATE TABLE IF NOT EXISTS "account_checks" (
	"account_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_checks_account_id_check_id_pk" PRIMARY KEY("account_id","check_id")
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "account_checks" ADD CONSTRAINT "account_checks_account_id_ban_hang_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ban_hang_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_checks_account_created_idx" ON "account_checks" USING btree ("account_id","created_at");
