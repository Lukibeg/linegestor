CREATE TABLE "ticket_portal_answers" (
	"id" text PRIMARY KEY NOT NULL,
	"ticket_id" text NOT NULL,
	"field_id" text NOT NULL,
	"value" jsonb,
	"status" text DEFAULT 'esperando' NOT NULL,
	"portal_user_id" text,
	"author_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by_id" text,
	"decided_at" timestamp with time zone,
	"final_value" jsonb
);
--> statement-breakpoint
ALTER TABLE "ticket_attachments" ADD COLUMN "portal_answer_id" text;--> statement-breakpoint
ALTER TABLE "ticket_fields" ADD COLUMN "portal_mode" text DEFAULT 'feito' NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_portal_answers" ADD CONSTRAINT "ticket_portal_answers_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_portal_answers" ADD CONSTRAINT "ticket_portal_answers_field_id_ticket_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."ticket_fields"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_portal_answers" ADD CONSTRAINT "ticket_portal_answers_portal_user_id_portal_users_id_fk" FOREIGN KEY ("portal_user_id") REFERENCES "public"."portal_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_portal_answers" ADD CONSTRAINT "ticket_portal_answers_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_portal_answers_ticket_idx" ON "ticket_portal_answers" USING btree ("ticket_id","status");--> statement-breakpoint
ALTER TABLE "ticket_attachments" ADD CONSTRAINT "ticket_attachments_portal_answer_id_ticket_portal_answers_id_fk" FOREIGN KEY ("portal_answer_id") REFERENCES "public"."ticket_portal_answers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- 2.6.3: o campo que o cliente já preenchia no portal (a chave do 2.5) continua preenchendo
UPDATE "ticket_fields" SET "portal_mode" = 'preenche' WHERE "portal" = true;