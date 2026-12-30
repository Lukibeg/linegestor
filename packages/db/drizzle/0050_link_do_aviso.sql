-- o link de cada aviso (2.6.6): os que já existem ganham um código sorteado antes de o campo virar obrigatório
ALTER TABLE "portal_notices" ADD COLUMN "link_code" text;--> statement-breakpoint
UPDATE "portal_notices" SET "link_code" = left(replace(gen_random_uuid()::text, '-', ''), 12);--> statement-breakpoint
ALTER TABLE "portal_notices" ALTER COLUMN "link_code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "portal_notices" ADD COLUMN "article_id" text;--> statement-breakpoint
ALTER TABLE "portal_notices" ADD COLUMN "whatsapp" jsonb;--> statement-breakpoint
ALTER TABLE "portal_notices" ADD COLUMN "test" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "portal_notices" ADD CONSTRAINT "portal_notices_article_id_portal_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."portal_articles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "portal_notices_link_uq" ON "portal_notices" USING btree ("link_code");