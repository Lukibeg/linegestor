CREATE TABLE "portal_topics" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "portal_articles" ADD COLUMN "topic_id" text;--> statement-breakpoint
ALTER TABLE "portal_topics" ADD CONSTRAINT "portal_topics_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_topics" ADD CONSTRAINT "portal_topics_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "portal_topics_product_idx" ON "portal_topics" USING btree ("product_id");--> statement-breakpoint
ALTER TABLE "portal_articles" ADD CONSTRAINT "portal_articles_topic_id_portal_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."portal_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- os tópicos que vêm dos módulos
-- (2.6) Até aqui, a página do produto no portal agrupava os tutoriais pelo módulo. Para nada ficar bagunçado no primeiro dia,
-- cada módulo que tem tutorial vira um tópico com o mesmo nome, no produto dele (na ordem dos módulos, depois dos que já
-- existirem), e os tutoriais daquele módulo entram nele. Não repete um tópico vivo com o mesmo nome.
INSERT INTO "portal_topics" ("id", "product_id", "name", "position")
SELECT substr(md5(random()::text || clock_timestamp()::text || m."id"), 1, 24), m."product_id", m."name",
       COALESCE((SELECT max(t."position") + 1 FROM "portal_topics" t WHERE t."product_id" = m."product_id" AND t."deleted_at" IS NULL), 0)
         + (row_number() OVER (PARTITION BY m."product_id" ORDER BY m."sort_order", m."name") - 1)
FROM "product_modules" m
WHERE EXISTS (SELECT 1 FROM "portal_articles" a WHERE a."module_id" = m."id" AND a."product_id" = m."product_id" AND a."kind" = 'tutorial' AND a."deleted_at" IS NULL AND a."topic_id" IS NULL)
  AND NOT EXISTS (SELECT 1 FROM "portal_topics" t WHERE t."product_id" = m."product_id" AND t."deleted_at" IS NULL AND lower(t."name") = lower(m."name"));
--> statement-breakpoint
UPDATE "portal_articles" a SET "topic_id" = (
  SELECT t."id" FROM "portal_topics" t JOIN "product_modules" m ON m."id" = a."module_id"
  WHERE t."product_id" = m."product_id" AND t."deleted_at" IS NULL AND lower(t."name") = lower(m."name") ORDER BY t."position" LIMIT 1)
WHERE a."module_id" IS NOT NULL AND a."topic_id" IS NULL AND a."kind" = 'tutorial' AND a."deleted_at" IS NULL
  AND EXISTS (SELECT 1 FROM "portal_topics" t JOIN "product_modules" m ON m."id" = a."module_id"
              WHERE t."product_id" = m."product_id" AND t."deleted_at" IS NULL AND lower(t."name") = lower(m."name"));
