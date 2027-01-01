# O gerador de propostas (Patch 2.6, decisão 0072)

O `gerador/` é o pacote do projeto "Luan - Propostas", **sem mudança nenhuma** (o `VERSAO.txt` traz o sha256 de cada arquivo).
O `servidor.py` só recebe o JSON do Gestão, roda o `gerar_proposta.py` e devolve o resumo e os arquivos. Do que o script
faz, o Gestão guarda só o PDF, com a proposta e o contrato juntos (2.6.5); o .docx do contrato, de onde ele sai, fica de fora.

- **Versão nova do gerador:** chega num patch, como qualquer atualização. Troque os arquivos de `gerador/` pelos do pacote
  novo (o `VERSAO.txt` junto) e rode os exemplos. O `publicar.sh` refaz o contêiner quando os arquivos mudam.
- **Os exemplos (o critério de aceite):** `exemplos/*.json` e o texto dos PDFs de referência (`exemplos/texto-de-referencia/`).
  No servidor: `docker compose -f docker-compose.prod.yml exec propostas python3 testar_exemplos.py http://127.0.0.1:8080`.
  Aqui, sem o Docker: `cd servicos/propostas && PORTA=8091 python3 servidor.py` e, noutro terminal,
  `python3 testar_exemplos.py http://127.0.0.1:8091`.
- **Uma geração por vez** (duas conversões do LibreOffice ao mesmo tempo falham) e **sem internet** (a rede `propostas` é
  interna; o Chrome tenta falar com o Google em segundo plano e não faz falta).

## A pasta de trabalho da IA (`sessoes.py`, decisões 0074 e 0080)

Cada pedido da Conversa com a IA abre uma pasta com a cópia do gerador daquela proposta. O laço com a IA e a chave ficam no Gestão
(`apps/api/src/services/propostasIa.ts`); aqui ficam as ferramentas que ela usa. Desde o 2.6.5:

- `panorama`: o que o Gestão manda junto com o pedido (a proposta de agora, o que já foi mudado nela e o gerador com as linhas);
- `buscar` olha também dentro dos `.docx` e do `proposta_base.pdf`; `trocar_texto` troca também dentro do `.docx`;
- `gerar_proposta` devolve as imagens das páginas que mudaram; `_bom/` guarda a última vez que gerou sem erro;
- `imagens/`: as que a pessoa mandou.

Os testes rodam o gerador de verdade: `python3 -m unittest teste_sessoes` (uns 50 segundos). No servidor, dentro do contêiner:
`docker compose -f docker-compose.prod.yml exec propostas python3 -m unittest teste_sessoes`.

## Se o Gerar disser que o servidor não deixou guardar os arquivos

O sistema guarda os arquivos das propostas no volume `propostas` (a pasta `/propostas` do contêiner `app`), e precisa ser o dono
dela. No 2.6 o volume nasceu do `root` (o caso de 14/12: o Gerar dava "Erro interno"). Do 2.6.1 em diante, a imagem já cria
a pasta certa, mas num volume que já existia o dono fica como estava. Para acertar, uma vez, na pasta do projeto, no servidor:

```
docker compose -f docker-compose.prod.yml exec -u root app chown -R node:node /propostas
```

Não reinicia nada e não mexe nos dados. Depois, é só gerar de novo.
