ALTER TABLE "portal_articles" ADD COLUMN "only_supervisors" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "portal_notices" ADD COLUMN "only_supervisors" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "portal_users" ADD COLUMN "supervisor" boolean DEFAULT false NOT NULL;