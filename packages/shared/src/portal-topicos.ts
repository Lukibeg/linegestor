/**
 * Os tópicos dos tutoriais do portal (Patch 2.6). O Luan, em 10/12: "quero que fique separado por produto, que é o que já tem
 * hoje […] e dentro dos produtos tem os tópicos […] no LinePBX tem a parte de equipamento, que é um tópico, uma parte sobre o
 * Omniboard, que é um tópico, qualquer outra coisa que eu queira colocar como tópico".
 *
 *  - Uma lista por produto (o Geral também: produto nulo), na ordem que a equipe escolher, e um nível só.
 *  - O tópico só organiza a lista do portal: quem vê o tutorial continua sendo o produto e o módulo.
 *  - O nome não repete no mesmo produto, nem mudando só a maiúscula, o acento ou os espaços (`chaveDoNomeDoTopico`).
 *  - O tutorial sem tópico fica no fim do produto, em "Outros".
 */
import { z } from 'zod';

/** O grupo dos tutoriais sem tópico, no fim de cada produto. */
export const NOME_SEM_TOPICO = 'Outros';

/** O nome do tópico: sem as pontas e com os espaços do meio juntados num só. */
const NomeDoTopico = z.string()
  .transform((s) => s.replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(2, 'Escreva o nome do tópico').max(60, 'O nome do tópico vai até 60 letras'));

/** Criar um tópico: o produto (nulo = os tutoriais gerais) e o nome. Entra no fim da ordem. */
export const TopicoCriarSchema = z.object({ produtoId: z.string().min(1).nullable(), nome: NomeDoTopico });
export type TopicoCriar = z.infer<typeof TopicoCriarSchema>;

/** Renomear: os tutoriais acompanham (eles guardam o tópico, e não o nome). */
export const TopicoRenomearSchema = z.object({ nome: NomeDoTopico });
export type TopicoRenomear = z.infer<typeof TopicoRenomearSchema>;

/** A ordem dos tópicos de um produto: todos os ids dele, na ordem nova. */
export const TopicosOrdemSchema = z.object({ produtoId: z.string().min(1).nullable(), ids: z.array(z.string().min(1)).min(1).max(200) });
export type TopicosOrdem = z.infer<typeof TopicosOrdemSchema>;

/** O que diz se dois nomes são o mesmo tópico: sem maiúscula, sem acento e sem os espaços a mais. */
export function chaveDoNomeDoTopico(nome: string): string {
  return nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Um tópico, como a equipe vê (o cadastro e os Ajustes): `tutoriais` = quantos tutoriais vivos estão nele. */
export type TopicoDoPortal = { id: string; produtoId: string | null; nome: string; ordem: number; tutoriais: number };

/** O tópico no cartão do tutorial (a lista da equipe e as do cliente): a `ordem` arruma os grupos do portal. */
export type TopicoNoCartao = { id: string; nome: string; ordem: number };
