CREATE TABLE "proposal_ai_turns" (
	"id" text PRIMARY KEY NOT NULL,
	"proposal_id" text NOT NULL,
	"n" integer NOT NULL,
	"request" text NOT NULL,
	"status" text DEFAULT 'trabalhando' NOT NULL,
	"answer" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ai_files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"form" jsonb NOT NULL,
	"form_changed" boolean DEFAULT false NOT NULL,
	"base_form_hash" text NOT NULL,
	"summary" jsonb,
	"data" jsonb,
	"usage" jsonb,
	"error" text,
	"version_id" text,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "ai_files" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "proposal_ai_turns" ADD CONSTRAINT "proposal_ai_turns_proposal_id_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_ai_turns" ADD CONSTRAINT "proposal_ai_turns_version_id_proposal_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."proposal_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_ai_turns" ADD CONSTRAINT "proposal_ai_turns_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "proposal_ai_turns_n_uq" ON "proposal_ai_turns" USING btree ("proposal_id","n");--> statement-breakpoint
CREATE INDEX "proposal_ai_turns_status_idx" ON "proposal_ai_turns" USING btree ("status");