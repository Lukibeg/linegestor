CREATE TABLE "portal_notice_views" (
	"id" text PRIMARY KEY NOT NULL,
	"notice_id" text NOT NULL,
	"portal_user_id" text NOT NULL,
	"client_id" text,
	"times" integer DEFAULT 1 NOT NULL,
	"first_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "portal_notices" ADD COLUMN "past_deliveries" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "portal_notice_views" ADD CONSTRAINT "portal_notice_views_notice_id_portal_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."portal_notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_notice_views" ADD CONSTRAINT "portal_notice_views_portal_user_id_portal_users_id_fk" FOREIGN KEY ("portal_user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_notice_views" ADD CONSTRAINT "portal_notice_views_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "portal_notice_views_uq" ON "portal_notice_views" USING btree ("notice_id","portal_user_id");