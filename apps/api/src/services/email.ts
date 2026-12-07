/**
 * O e-mail de envio (Patch 2.5): a conta que manda os avisos do portal por e-mail (o pedido do Luan: "tem que ter a opção
 * de, além desses avisos, enviar notificação por e-mail e por WhatsApp também"). Até o 2.4.12 o Gestor não mandava e-mail.
 *
 * É uma conta SMTP comum (o servidor de saída, a porta, a segurança, o usuário e a senha), configurada em Base dos clientes ›
 * Ajustes por quem administra. Os ajustes ficam em `settings.email`; **a senha fica no cofre** (cifrada, como as outras
 * chaves) e nunca volta na leitura. O teste manda um e-mail de verdade e guarda o resultado.
 *
 * Os testes trocam o transporte (`trocarFerramentasDoEmail`): nada sai do servidor.
 */
import nodemailer from 'nodemailer';
import type { Db } from '@gestor/db';
import { EMAIL_AJUSTES_PADRAO, faltaNoEmail, type EmailAjustes, type EmailAjustesTela, type EmailGuardado } from '@gestor/shared';
import * as integ from './integracoes.js';
import type { SecretsVault } from './secrets.js';

type Mensagem = { from: string; to: string; subject: string; text: string };
export type Transporte = { sendMail(m: Mensagem): Promise<unknown>; close?(): void };
export type ConexaoSmtp = { host: string; port: number; secure: boolean; requireTLS: boolean; auth?: { user: string; pass: string } };
type Ferramentas = { criarTransporte: (o: ConexaoSmtp) => Transporte };
let ferramentas: Ferramentas = {
  // os prazos: o servidor que não responde não prende o envio dos outros
  criarTransporte: (o) => nodemailer.createTransport({ ...o, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000 }),
};
/** Os testes trocam o transporte (nada sai do servidor de verdade). */
export function trocarFerramentasDoEmail(f: Partial<Ferramentas>) { ferramentas = { ...ferramentas, ...f }; }

const ROTULO_DA_SENHA = 'Senha do e-mail de envio (os avisos do portal)';

async function guardado(db: Db): Promise<{ valor: EmailGuardado; secretId: string | null; temSenha: boolean }> {
  const { valor, secretId, temSegredo } = await integ.ler<EmailGuardado>(db, 'email');
  return { valor: { ...EMAIL_AJUSTES_PADRAO, ...valor }, secretId, temSenha: temSegredo };
}

/** Os ajustes para a tela: sem a senha, com o "tem senha guardada" e o que falta para mandar. */
export async function lerAjustes(db: Db): Promise<EmailAjustesTela> {
  const { valor, temSenha } = await guardado(db);
  return { ...valor, temSenha, falta: faltaNoEmail({ ...valor, temSenha }) };
}

/** Grava os ajustes; a senha só muda quando vem (vazia: fica a guardada) e vai para o cofre. */
export async function gravarAjustes(db: Db, vault: SecretsVault, d: EmailAjustes, userId: string): Promise<EmailAjustesTela> {
  const atual = await guardado(db);
  const { senha, ...resto } = d;
  const secretId = senha ? await vault.save(db, { existingId: atual.secretId, label: ROTULO_DA_SENHA, plain: senha, userId }) : atual.secretId;
  await integ.gravar(db, 'email', { ...resto, ultimoTeste: atual.valor.ultimoTeste }, { secretId, userId });
  return lerAjustes(db);
}

export type ResultadoEmail = { ok: true } | { ok: false; mensagem: string };

/** O remetente como o e-mail escreve: "Nome" <endereço>. */
const remetente = (v: EmailGuardado) => (v.remetenteNome ? `"${v.remetenteNome.replace(/["\\\r\n]/g, '')}" <${v.remetenteEmail}>` : v.remetenteEmail);

/** O erro do servidor de e-mail, em português (o que dá para a pessoa resolver). */
function erroEmPortugues(e: unknown): string {
  const codigo = String((e as { code?: unknown })?.code ?? '');
  const resposta = Number((e as { responseCode?: unknown })?.responseCode ?? 0);
  if (codigo === 'EAUTH' || resposta === 535) return 'O servidor de e-mail recusou o usuário ou a senha.';
  if (codigo === 'EENVELOPE' || (resposta >= 550 && resposta < 560)) return 'O servidor de e-mail recusou o destinatário.';
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED', 'ENOTFOUND', 'ETLS'].includes(codigo)) {
    return 'Não consegui falar com o servidor de e-mail: confira o endereço, a porta e a segurança.';
  }
  const texto = e instanceof Error ? e.message : String(e);
  return `O servidor de e-mail respondeu: ${texto.replace(/\s+/g, ' ').slice(0, 200)}`;
}

export type EnvioAberto = { mandar(m: { para: string; assunto: string; texto: string }): Promise<ResultadoEmail>; fechar(): void };

/**
 * Abre a conta para mandar (vários e-mails seguidos usam a mesma conexão). `falta`: o que falta nos ajustes para mandar —
 * a mesma frase da tela.
 */
export async function abrirEnvio(db: Db, vault: SecretsVault): Promise<{ falta: string } | EnvioAberto> {
  const { valor: v, temSenha } = await guardado(db);
  const falta = faltaNoEmail({ ...v, temSenha });
  if (falta) return { falta };
  const senha = v.usuario ? await integ.segredo(db, vault, 'email') : null;
  const t = ferramentas.criarTransporte({
    host: v.servidor, port: v.porta, secure: v.seguranca === 'ssl', requireTLS: v.seguranca === 'starttls',
    ...(v.usuario ? { auth: { user: v.usuario, pass: senha ?? '' } } : {}),
  });
  const from = remetente(v);
  return {
    mandar: async (m) => {
      try { await t.sendMail({ from, to: m.para, subject: m.assunto, text: m.texto }); return { ok: true }; } catch (e) { return { ok: false, mensagem: erroEmPortugues(e) }; }
    },
    fechar: () => { try { t.close?.(); } catch { /* a conexão já fechou */ } },
  };
}

/** Manda um e-mail de teste pela conta configurada e guarda o resultado (a tela mostra quando foi e se deu certo). */
export async function testar(db: Db, vault: SecretsVault, para: string, portal: string): Promise<{ ok: boolean; mensagem: string }> {
  const envio = await abrirEnvio(db, vault);
  let resultado: { ok: boolean; mensagem: string };
  if ('falta' in envio) resultado = { ok: false, mensagem: envio.falta };
  else {
    const r = await envio.mandar({
      para, assunto: `Teste do e-mail de envio (${portal})`,
      texto: `Este é um teste do e-mail que manda os avisos da ${portal}.\nSe você recebeu esta mensagem, está tudo certo.`,
    });
    envio.fechar();
    resultado = r.ok ? { ok: true, mensagem: `E-mail de teste mandado para ${para}.` } : { ok: false, mensagem: r.mensagem };
  }
  const atual = await guardado(db);
  // sem `secretId`, o `gravar` mantém a senha guardada
  await integ.gravar(db, 'email', { ...atual.valor, ultimoTeste: { em: new Date().toISOString(), ...resultado } });
  return resultado;
}
