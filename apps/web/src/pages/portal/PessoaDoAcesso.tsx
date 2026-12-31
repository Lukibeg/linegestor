/**
 * A pessoa do acesso ao portal: quem ela é nos Contatos do cliente, o nome, o WhatsApp e o e-mail (Patch 2.6.6, decisão 0083). O Luan, 31/12:
 * "todos os acesso na hora de cadastrar vamos ter que colocar o o email e o whatsapp". É a mesma parte no Dar acesso e no Corrigir.
 *
 * O WhatsApp e o e-mail ficam nos Contatos, num lugar só. A frase embaixo dos campos diz, antes de salvar, o que vai mudar lá: a conta é a
 * `contatoDoAcesso`, a mesma do servidor.
 */
import { useQuery } from '@tanstack/react-query';
import { contatoDoAcesso, emailValido, numeroWhatsApp, telefoneLegivel, type ContatoDoCliente } from '@gestor/shared';
import { api } from '../../api/index.js';
import { Campo, mensagemErro } from '../../components/ui/index.js';
import { ContatosParaEscolher } from '../clientes/Contatos.js';
import { oQueMudaNosContatos } from './contas.js';

/** O que está escrito. `id`: o contato escolhido na lista (nulo: nenhum deles). */
export type DadosDaPessoa = { id: string | null; nome: string; whatsapp: string; email: string };
export const PESSOA_VAZIA: DadosDaPessoa = { id: null, nome: '', whatsapp: '', email: '' };
export const pessoaDoContato = (c: Pick<ContatoDoCliente, 'id' | 'nome' | 'whatsapp' | 'email'>): DadosDaPessoa => ({ id: c.id, nome: c.nome, whatsapp: c.whatsapp ? telefoneLegivel(c.whatsapp) : '', email: c.email ?? '' });

/** Os contatos ativos do cliente, para escolher. */
export const useContatosDoCliente = (clienteId: string) => useQuery({ queryKey: ['client-contatos', clienteId], queryFn: () => api.clients.contatos(clienteId), enabled: !!clienteId, select: (l) => l.filter((c) => c.ativo) });

/** O que está escrito, conferido: o que falta acertar, o que muda nos Contatos e o pedido, como o servidor recebe. */
export function usePessoa(d: DadosDaPessoa, cliente: { id: string; nome: string }) {
  const contatos = useContatosDoCliente(cliente.id);
  const [fone, email] = [d.whatsapp.trim(), d.email.trim()];
  const erroNoFone = fone && !numeroWhatsApp(fone) ? 'Use DDD + número, como (71) 99999-0000.' : undefined;
  const erroNoEmail = email && !emailValido(email) ? 'Use o jeito nome@empresa.com.br.' : undefined;
  // sem a lista (ainda carregando, ou não deu para ler), quem confere é o servidor
  const r = contatos.data && !erroNoFone && !erroNoEmail ? contatoDoAcesso({ nome: d.nome, id: d.id, whatsapp: numeroWhatsApp(fone), email: email.toLowerCase() || null }, contatos.data) : null;
  const erro = r && 'erro' in r ? r.erro : null;
  return {
    contatos, erroNoFone, erroNoEmail, erro,
    /** o número que vai valer: o escrito ou o que o contato já tem */
    whatsapp: r && 'fica' in r ? r.fica.whatsapp : numeroWhatsApp(fone),
    muda: r && oQueMudaNosContatos(r, { nome: d.nome, whatsapp: fone || null, cliente: cliente.nome }),
    pronta: d.nome.trim().length >= 2 && !erroNoFone && !erroNoEmail && !erro,
    pedido: { id: d.id, whatsapp: fone || null, email: email || null },
  };
}

/** `comAcesso`: os contatos que já têm um acesso. `nenhum`: como se chama não ser nenhum da lista. `nomeFica`: escolher um contato não troca o nome escrito. */
export function CamposDaPessoa({ d, onChange, pessoa, cliente, comAcesso, nenhum, nomeFica = false }: {
  d: DadosDaPessoa; onChange: (d: DadosDaPessoa) => void; pessoa: ReturnType<typeof usePessoa>; cliente: { id: string; nome: string };
  comAcesso: ReadonlySet<string>; nenhum: string; nomeFica?: boolean;
}) {
  const { contatos } = pessoa;
  // quem ainda não tem acesso vem primeiro: é quem se procura
  const lista = [...(contatos.data ?? [])].sort((a, b) => Number(comAcesso.has(a.id)) - Number(comAcesso.has(b.id)));
  const escolher = (c: ContatoDoCliente | null) => {
    const nova = c ? pessoaDoContato(c) : d.id ? PESSOA_VAZIA : d;
    onChange(nomeFica ? { ...nova, nome: d.nome } : nova);
  };
  return (
    <>
      {contatos.isError ? <p className="text-[12.5px] text-muted">Não deu para ler os contatos do cliente ({mensagemErro(contatos.error)}). Escreva os dados da pessoa.</p> : (
        <ContatosParaEscolher id="acesso-contatos" rotulo={`Contatos de ${cliente.nome}`} vazio={`${cliente.nome} ainda não tem contatos cadastrados.`} contatos={lista} carregando={contatos.isLoading}
          escolhido={d.id} onEscolher={escolher} nenhum={nenhum} detalhe={(c) => [c.cargo, comAcesso.has(c.id) && 'já tem acesso'].filter(Boolean).join(', ') || null} />
      )}
      <Campo label="Nome da pessoa"><input className="input" id="acesso-nome" autoComplete="off" maxLength={120} value={d.nome} onChange={(e) => onChange({ ...d, nome: e.target.value })} placeholder="Maria Souza" /></Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="WhatsApp" erro={pessoa.erroNoFone}>
          <input className="input tnum" id="acesso-whatsapp" inputMode="tel" autoComplete="off" maxLength={40} value={d.whatsapp} onChange={(e) => onChange({ ...d, whatsapp: e.target.value })} placeholder="(71) 99999-0000" />
        </Campo>
        <Campo label="E-mail" erro={pessoa.erroNoEmail}>
          <input className="input" id="acesso-email" type="email" inputMode="email" autoComplete="off" spellCheck={false} maxLength={200} value={d.email} onChange={(e) => onChange({ ...d, email: e.target.value })} placeholder="nome@empresa.com.br" />
        </Campo>
        <div className="sm:col-span-2 -mt-1.5 flex flex-col gap-1 text-[12.5px]" id="acesso-aviso" role="status">
          {pessoa.erro ? <p className="text-bad">{pessoa.erro}</p> : <>
            {!d.whatsapp.trim() && !pessoa.whatsapp && <p className={d.nome.trim() ? 'text-signal' : 'text-muted'}>{d.nome.trim() ? 'Sem WhatsApp, esta pessoa não recebe os avisos por lá.' : 'É por eles que os avisos do portal chegam na pessoa.'}</p>}
            {pessoa.muda && <p className="text-muted">{pessoa.muda}</p>}
          </>}
        </div>
      </div>
    </>
  );
}
