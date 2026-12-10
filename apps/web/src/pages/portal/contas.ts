/**
 * As contas das telas da Base dos clientes › Avisos e Uso (Patch 2.5), separadas das telas para terem teste: o que a tela diz
 * do envio de um aviso, a frase de cada canal, a conta de a quem vai e para quem é o aviso.
 */
import type { AvisoDoPortalNaEquipe, DestinatariosDoAviso, EnvioDoCanal, QuemNoTutorial, RespostaNoUso, VisitaNoUso } from '@gestor/shared';

/**
 * O envio de um aviso por e-mail e pelo WhatsApp sai em segundo plano no servidor: a lista mostra "enviando" até o fim ficar
 * guardado. Meia hora sem terminar quer dizer que parou no meio (o servidor reiniciou durante o envio): a tela avisa, em vez
 * de ficar "enviando" para sempre.
 */
export type EstadoDoEnvio = 'sem_envio' | 'enviando' | 'parou' | 'terminou';
const ESPERA_DO_ENVIO_MS = 30 * 60_000;
export function estadoDoEnvio(a: Pick<AvisoDoPortalNaEquipe, 'mandarEmail' | 'mandarWhatsapp' | 'envio' | 'criadoEm'>, agora: Date): EstadoDoEnvio {
  if (!a.mandarEmail && !a.mandarWhatsapp) return 'sem_envio';
  if (a.envio?.terminouEm) return 'terminou';
  const comecou = Date.parse(a.envio?.comecouEm ?? a.criadoEm);
  return agora.getTime() - comecou > ESPERA_DO_ENVIO_MS ? 'parou' : 'enviando';
}

const NOME_DO_CANAL = { email: ['e-mail', 'e-mails'], whatsapp: ['WhatsApp', 'WhatsApps'] } as const;
const quantos = (n: number, canal: keyof typeof NOME_DO_CANAL) => (n === 0 ? `nenhum ${NOME_DO_CANAL[canal][0]}` : `${n} ${NOME_DO_CANAL[canal][n === 1 ? 0 : 1]}`);

/** "18 de 18 e-mails", "14 de 15 WhatsApps (1 não foi)"; nulo quando o canal não foi marcado. */
export function resumoDoCanal(canal: keyof typeof NOME_DO_CANAL, c: EnvioDoCanal | null | undefined): string | null {
  if (!c) return null;
  if (!c.total) return `nenhum ${NOME_DO_CANAL[canal][0]} cadastrado para mandar`;
  const faltou = c.total - c.enviados;
  return `${c.enviados} de ${c.total} ${NOME_DO_CANAL[canal][c.total === 1 ? 0 : 1]}${faltou > 0 ? ` (${faltou} ${faltou === 1 ? 'não foi' : 'não foram'})` : ''}`;
}

/** A conta de a quem o aviso vai, antes de publicar — a frase inteira: "Neste público hoje: 12 clientes, com 18 e-mails e 15 WhatsApps cadastrados." */
export function contaDosDestinatarios(d: DestinatariosDoAviso): string {
  if (!d.clientes) return 'Nenhum cliente da base entra neste público.';
  return `Neste público hoje: ${d.clientes} ${d.clientes === 1 ? 'cliente' : 'clientes'}, com ${quantos(d.emails, 'email')} e ${quantos(d.whatsapps, 'whatsapp')} cadastrados.`;
}

/** Para quem é o aviso, numa frase curta (a linha da lista). */
export function paraQuemE(a: Pick<AvisoDoPortalNaEquipe, 'publico' | 'produtos' | 'clientes'>): string {
  if (a.publico === 'todos') return 'Todos os clientes';
  if (a.publico === 'produtos') return `Quem tem ${a.produtos.map((p) => p.nome).join(' ou ')}`;
  const nomes = a.clientes.map((c) => c.nome);
  return nomes.length <= 3 ? nomes.join(', ') : `${nomes.slice(0, 3).join(', ')} e mais ${nomes.length - 3}`;
}

/**
 * Desde quando e até quando o aviso fica (ou ficou) no ar, na linha da lista. O aviso encerrado por alguém não guarda a hora
 * em que saiu: a frase não inventa um "até" (o fim marcado que ainda não chegou não é quando ele saiu).
 */
export function quandoDoAviso(a: Pick<AvisoDoPortalNaEquipe, 'desde' | 'fim' | 'situacao' | 'criadoPor'>, dataHora: (iso: string) => string, agora: Date = new Date()): string {
  const quem = a.criadoPor ? ` Publicado por ${a.criadoPor}.` : '';
  if (a.situacao === 'no_ar') return `No ar desde ${dataHora(a.desde)}, ${a.fim ? `sai sozinho em ${dataHora(a.fim)}` : 'até alguém encerrar'}.${quem}`;
  if (a.fim && Date.parse(a.fim) <= agora.getTime()) return `Ficou no ar de ${dataHora(a.desde)} até ${dataHora(a.fim)}.${quem}`;
  return `Publicado em ${dataHora(a.desde)}${a.criadoPor ? ` por ${a.criadoPor}` : ''}. Encerrado pela equipe.`;
}

/** De cada cem respostas do "Isso resolveu?", quantas disseram que não (0 sem resposta). */
export function naoResolveuEmCem(t: { sim: number; nao: number }): number {
  const total = t.sim + t.nao;
  return total ? Math.round((t.nao / total) * 100) : 0;
}

/**
 * Os números da tabela do Uso (08/12, o Luan: "quando eu clicar no número já abra o modal com quem marcou"): o "Não resolveu"
 * abre quem marcou que não resolveu, o "Resolveu" quem marcou que resolveu, e o "Quem viu" quem abriu o tutorial.
 */
export type ListaDoUso = 'nao' | 'sim' | 'viu';
export function listaDoUso(q: QuemNoTutorial, qual: 'viu'): VisitaNoUso[];
export function listaDoUso(q: QuemNoTutorial, qual: 'nao' | 'sim'): RespostaNoUso[];
export function listaDoUso(q: QuemNoTutorial, qual: ListaDoUso): RespostaNoUso[] | VisitaNoUso[];
export function listaDoUso(q: QuemNoTutorial, qual: ListaDoUso): RespostaNoUso[] | VisitaNoUso[] {
  if (qual === 'viu') return q.visitas;
  return q.respostas.filter((r) => r.resolveu === (qual === 'sim'));
}

/**
 * Os painéis escolhidos para os Meus chamados que não têm supervisores. O aviso "o cliente abriu um chamado pelo portal" (e o
 * da mensagem num chamado sem responsável) vai para os supervisores do painel: sem nenhum, ninguém é avisado — o chamado só
 * aparece no quadro. A tela dos ajustes do portal avisa.
 */
export function paineisSemQuemAvisar(escolhidos: readonly string[], paineis: ReadonlyArray<{ id: string; nome: string; ajustes: { supervisores: readonly string[] } }>): Array<{ id: string; nome: string }> {
  return escolhidos.flatMap((id) => {
    const p = paineis.find((x) => x.id === id);
    return p && !p.ajustes.supervisores.length ? [{ id: p.id, nome: p.nome }] : [];
  });
}

/** A ordem dos tópicos nos Ajustes (2.6): subir (-1) ou descer (1) troca com o vizinho; o primeiro não sobe, o último não desce. */
export function trocarDeLugar(ids: readonly string[], id: string, para: -1 | 1): string[] {
  const i = ids.indexOf(id);
  const j = i + para;
  if (i < 0 || j < 0 || j >= ids.length) return [...ids];
  const out = [...ids];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
