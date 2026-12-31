/**
 * As contas das telas da Base dos clientes › Avisos e Uso (Patch 2.5), separadas das telas para terem teste: o que a tela diz
 * do envio de um aviso, a frase de cada canal, a conta de a quem vai e para quem é o aviso.
 */
import {
  paraBusca, semNinguemParaMandar, telefoneLegivel, valoresSugeridosNoAviso,
  type AvisoDoPortalNaEquipe, type ContaDoEnvio, type ContatoDoAcesso, type DestinatariosDoAviso, type EnvioDoAviso, type EnvioDoCanal, type OpcoesDoWhatsAppNoAviso, type PessoaDoPublico, type QuemNoTutorial, type QuemViu, type RespostaNoUso,
  type VisitaNoUso, type WhatsAppDoAviso,
} from '@gestor/shared';
import type { AcessoPortal } from '../../api/types.js';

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

/** "18 de 18 e-mails", "14 de 15 WhatsApps (1 não foi)"; nulo quando o canal não foi marcado. `ainda`: o envio não terminou, e o que falta não é "não foi". */
export function resumoDoCanal(canal: keyof typeof NOME_DO_CANAL, c: EnvioDoCanal | null | undefined, ainda = false): string | null {
  if (!c) return null;
  if (!c.total) return `nenhum ${NOME_DO_CANAL[canal][0]} cadastrado para mandar`;
  const faltou = ainda ? 0 : c.total - c.enviados;
  return `${c.enviados} de ${c.total} ${NOME_DO_CANAL[canal][c.total === 1 ? 0 : 1]}${faltou > 0 ? ` (${faltou} ${faltou === 1 ? 'não foi' : 'não foram'})` : ''}`;
}

const canaisDoEnvio = (e: Pick<EnvioDoAviso, 'email' | 'whatsapp'>) => [resumoDoCanal('email', e.email), resumoDoCanal('whatsapp', e.whatsapp)].filter(Boolean).join(' e ') || 'nada';
const SO_QUEM_FALTAVA = 'só para quem ainda não tinha visto';

/**
 * O último envio do aviso, numa frase: quantos foram, por qual número e com qual modelo. O que foi mandado de novo (2.6.6) diz quando, por
 * quem e para quem.
 */
export function envioPorExtenso(a: { envio: EnvioDoAviso; whatsapp: AvisoDoPortalNaEquipe['whatsapp'] }, dataHora: (iso: string) => string): string {
  const e = a.envio;
  const comeco = e.por ? `Mandado de novo em ${dataHora(e.comecouEm)} por ${e.por}, ${e.soQuemNaoViu ? SO_QUEM_FALTAVA : 'para todos'}` : `Mandado por fora${e.soQuemNaoViu ? `, ${SO_QUEM_FALTAVA}` : ''}`;
  return `${comeco}: ${canaisDoEnvio(e)}${e.whatsapp && a.whatsapp ? `, pelo ${telefoneLegivel(a.whatsapp.numero)} (modelo ${a.whatsapp.modelo})` : ''}.`;
}
/** Um envio de antes, na lista dos que o aviso já teve: "30/12/2026, 09:00: 15 de 15 WhatsApps". */
export const envioDeAntes = (e: EnvioDoAviso, dataHora: (iso: string) => string) =>
  `${dataHora(e.comecouEm)}${e.por ? `, por ${e.por}` : ''}: ${canaisDoEnvio(e)}${e.soQuemNaoViu ? `, ${SO_QUEM_FALTAVA}` : ''}`;

/** O que sai pelos canais marcados: "12 e-mails e 61 WhatsApps". */
export const mensagensQueSaem = (d: { mandarEmail?: boolean; mandarWhatsapp?: boolean }, c: ContaDoEnvio) =>
  [d.mandarEmail && quantos(c.emails, 'email'), d.mandarWhatsapp && quantos(c.whatsapps, 'whatsapp')].filter(Boolean).join(' e ');

/** "1 pessoa com acesso ao portal", "9 pessoas com acesso ao portal"; no que é só para supervisores, "3 supervisores". */
const gente = (n: number, soSupervisores: boolean) => (soSupervisores ? `${n} ${n === 1 ? 'supervisor' : 'supervisores'}` : `${n} ${n === 1 ? 'pessoa' : 'pessoas'} com acesso ao portal`);
const NINGUEM = (soSupervisores: boolean) => (soSupervisores ? 'Nenhum cliente deste público tem um supervisor ainda' : 'Ninguém deste público tem acesso ao portal ainda');

/** Quantas pessoas já viram a notícia ou o aviso, de quantas têm acesso ao portal (2.6.6; o Luan: "seja por usuário e n por empresa") ou são supervisoras. */
export function quantosJaViram({ pessoas, de }: AvisoDoPortalNaEquipe['viram'], soSupervisores = false): string {
  if (!de) return NINGUEM(soSupervisores);
  if (de === 1) return `${soSupervisores ? 'O único supervisor' : 'A única pessoa com acesso ao portal'} ${pessoas ? 'já viu' : 'ainda não viu'}`;
  const quem = gente(de, soSupervisores);
  if (!pessoas) return `${soSupervisores ? 'Nenhum dos' : 'Nenhuma das'} ${quem} viu ainda`;
  return pessoas >= de ? `${soSupervisores ? 'Os' : 'As'} ${quem} já viram` : `${pessoas} de ${quem} já ${pessoas === 1 ? 'viu' : 'viram'}`;
}

/** Destas pessoas, quem não recebe por nenhum dos canais marcados: falta o WhatsApp (ou o e-mail). Nulo: todas recebem. */
export function quemNaoRecebe(pessoas: readonly PessoaDoPublico[], d: { mandarEmail: boolean; mandarWhatsapp: boolean }): string | null {
  const canal = [d.mandarWhatsapp && 'WhatsApp', d.mandarEmail && 'e-mail'].filter(Boolean).join(' nem ');
  const fora = canal ? pessoas.filter((f) => !(d.mandarWhatsapp && f.whatsapp) && !(d.mandarEmail && f.email)).map((f) => f.nome) : [];
  if (!fora.length) return null;
  return `${fora.length} ${fora.length === 1 ? 'não recebe' : 'não recebem'}, sem ${canal} cadastrado: ${osPrimeiros(fora)}.`;
}
/** Os cinco primeiros nomes, e quantos mais. */
const osPrimeiros = (nomes: readonly string[]) => `${nomes.slice(0, 5).join(', ')}${nomes.length > 5 ? ` e mais ${nomes.length - 5}` : ''}`;

// ---------- os acessos: o WhatsApp e o e-mail da pessoa (2.6.6, decisão 0083) ----------

/** Dos acessos que valem, os que estão sem WhatsApp: os avisos não chegam neles por lá. */
export const acessosSemWhatsApp = <A extends Pick<AcessoPortal, 'situacao' | 'whatsapp'>>(lista: readonly A[]): A[] => lista.filter((a) => !a.whatsapp && (a.situacao === 'ativo' || a.situacao === 'sem_senha'));

/** A lista de acessos já só com quem está sem WhatsApp. */
export const SEM_WHATSAPP = '/portal-do-cliente?aba=acessos&sem=whatsapp';

/** Este cliente ainda não tem um supervisor (decisão 0084): o que é só para eles não chega em ninguém de lá. */
export const semSupervisor = (acessos: ReadonlyArray<Pick<AcessoPortal, 'clienteId' | 'supervisor' | 'situacao'>>, clienteId: string): boolean =>
  !acessos.some((a) => a.clienteId === clienteId && a.supervisor && a.situacao !== 'bloqueado');

const DADO_DO_CONTATO = { whatsapp: 'WhatsApp', email: 'e-mail' } as const;
/**
 * O que vai acontecer nos Contatos do cliente quando o acesso for salvo, dito antes. Nulo: nada muda lá (ou o que se escreveu não confere).
 * `whatsapp`: o que está escrito (nulo: o campo está vazio).
 */
export function oQueMudaNosContatos(r: ContatoDoAcesso, d: { nome: string; whatsapp: string | null; cliente: string }): string | null {
  if ('erro' in r || r.faz === 'nada') return null;
  if (r.faz === 'cria') return d.nome.trim() ? `${d.nome.trim()} entra nos Contatos de ${d.cliente}.` : null;
  const { nome } = r.contato;
  const quais = (l: typeof r.muda) => l.map((k) => `o ${DADO_DO_CONTATO[k]}`).join(' e ');
  if (!r.escolhido) {
    const usa = `Já está nos Contatos${paraBusca(nome) === paraBusca(d.nome) ? '' : `, com o nome ${nome}`}: o acesso usa esse contato${r.muda.length ? `, e ${quais(r.muda)} ${r.muda.length > 1 ? 'entram' : 'entra'} nele` : ''}.`;
    return !d.whatsapp && r.fica.whatsapp ? `${usa} O WhatsApp é o ${telefoneLegivel(r.fica.whatsapp)}.` : usa;
  }
  const [troca, sai] = [r.muda.filter((k) => r.fica[k]), r.muda.filter((k) => !r.fica[k])];
  return [troca.length && `Nos Contatos, muda também ${quais(troca)} de ${nome}.`, sai.length && `Nos Contatos, ${nome} fica sem ${sai.map((k) => DADO_DO_CONTATO[k]).join(' e sem ')}.`].filter(Boolean).join(' ') || null;
}

// ---------- a quem o aviso vai ----------

/** A conta de a quem o aviso vai, antes de publicar: "Neste público hoje: 9 pessoas com acesso ao portal, de 5 clientes." */
export function contaDosDestinatarios(d: Pick<DestinatariosDoAviso, 'clientes' | 'pessoas' | 'semAcesso'>, soSupervisores: boolean): string {
  if (!d.clientes) return 'Nenhum cliente da base entra neste público.';
  if (!d.pessoas.length) return `${NINGUEM(soSupervisores)}.`;
  const de = d.clientes - d.semAcesso.length;
  return `Neste público hoje: ${gente(d.pessoas.length, soSupervisores)}, de ${de} ${de === 1 ? 'cliente' : 'clientes'}.`;
}

/** Os clientes do público que ficam de fora, por não ter ninguém com acesso ao portal (ou nenhum supervisor). Nulo: nenhum; ou todos, e a conta já disse. */
export function clientesDeFora(d: Pick<DestinatariosDoAviso, 'clientes' | 'semAcesso'>, soSupervisores: boolean): string | null {
  const n = d.semAcesso.length;
  if (!n || n === d.clientes) return null;
  return `${n} ${n === 1 ? 'cliente fica' : 'clientes ficam'} de fora, sem ${soSupervisores ? 'supervisor' : 'ninguém com acesso ao portal'}: ${osPrimeiros(d.semAcesso)}.`;
}

/** A quem o "Mandar" vai: só a quem ainda não viu (`so`) ou a todos. Sem ninguém, por quê. */
export function paraQuemVai(d: Pick<QuemViu, 'pessoas' | 'naoViram' | 'soSupervisores'>, so: boolean): string {
  const n = so ? d.naoViram.length : d.pessoas;
  if (!n) return semNinguemParaMandar({ mandarEmail: true, mandarWhatsapp: true }, { emails: 0, whatsapps: 0 }, { pessoas: d.pessoas, faltam: so ? n : null, soSupervisores: d.soSupervisores })!;
  return `${gente(n, d.soSupervisores)}${so ? ` ainda não ${n === 1 ? 'viu' : 'viram'}` : ', também quem já viu'}.`;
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

/**
 * Com o que o WhatsApp do Novo aviso abre (2.6.6): a escolha do último aviso, se o número e o modelo ainda estão no LineChat; senão,
 * o único número oficial e o único modelo com cara de aviso. O que não dá para saber fica vazio, para a pessoa escolher.
 */
export function escolhaInicial(o: OpcoesDoWhatsAppNoAviso): WhatsAppDoAviso {
  const n = o.numeros.find((x) => x.numero === o.escolha?.numero) ?? (o.numeros.length === 1 ? o.numeros[0] : undefined);
  if (!n) return { numero: '', modeloId: '', variaveis: {} };
  const deAviso = n.modelos.filter((m) => /(aviso|novidade|comunicado)/.test(paraBusca(m.nome)));
  const m = (o.escolha && n.modelos.find((x) => x.id === o.escolha!.modeloId)) || (deAviso.length === 1 ? deAviso[0] : undefined);
  return { numero: n.numero, modeloId: m?.id ?? '', variaveis: m ? valoresSugeridosNoAviso(m, m.id === o.escolha?.modeloId ? o.escolha.variaveis : {}) : {} };
}

/** O que o link do aviso pode abrir (2.6.6): as notícias e, depois, os tutoriais, cada um dizendo o que é (e se é só para supervisores). */
export function novidadesParaEscolher(noticias: ReadonlyArray<NovidadeDaLista>, tutoriais: ReadonlyArray<NovidadeDaLista>): Array<{ id: string; nome: string; dica: string }> {
  const opcao = (tipo: string) => (t: NovidadeDaLista) => ({ id: t.id, nome: t.titulo, dica: [tipo, t.produto?.nome, t.soSupervisores && 'só supervisores'].filter(Boolean).join(' · ') });
  return [...noticias.map(opcao('notícia')), ...tutoriais.map(opcao('tutorial'))];
}
type NovidadeDaLista = { id: string; titulo: string; produto: { nome: string } | null; soSupervisores: boolean };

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
