-- 2.4.12: quem recebe as Novidades (o Luan, em 02/12: "quero que o usuário dashboard n receba as notas de atualização, não
-- precisa"). Todo mundo continua recebendo; o usuário do Dashboard (o papel com esse nome, ou o usuário com esse nome) já
-- começa desligado. Depois, liga e desliga em Administração › Usuários (Recebe as Novidades).
ALTER TABLE "users" ADD COLUMN "receives_release_notes" boolean DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE "users" u SET "receives_release_notes" = false
WHERE lower(btrim(u."name")) = 'dashboard'
   OR EXISTS (SELECT 1 FROM "roles" r WHERE r."id" = u."role_id" AND lower(btrim(r."name")) = 'dashboard');
