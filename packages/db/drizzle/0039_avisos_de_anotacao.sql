-- As abas do sininho (04/12, o Luan na prévia: "quando alguém fizer uma anotação em um card que eu sou observador eu quero
-- que vá para a aba de citações"): a anotação num chamado que a pessoa observa ganha o tipo próprio `anotacao` (o evento
-- continua sendo o do observador: os Ajustes e o WhatsApp não mudam). Os avisos que já existem passam também, pela frase
-- que o Gestor grava ("Fulano anotou no SUP-12…: "…"" e "Fulano anexou 2 arquivos no SUP-12"); as outras novidades do
-- observador (moveu, mudou, assumiu, marcou…) continuam `observador`.
UPDATE "ticket_notifications" SET "kind" = 'anotacao'
WHERE "kind" = 'observador'
  AND ("body" ~ '^[^:"]+ anotou no [A-Za-z0-9]+-[0-9]+( \(com [0-9]+ anexos?\))?: "'
    OR "body" ~ '^[^:"]+ anexou [0-9]+ arquivos? no [A-Za-z0-9]+-[0-9]+$');
