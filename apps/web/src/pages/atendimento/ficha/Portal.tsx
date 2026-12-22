/**
 * O portal do cliente na ficha (Patch 2.5): a conversa com o cliente.
 *
 * O que o cliente escreve pelo portal aparece aqui — e não nas anotações —, e a equipe responde por aqui: a resposta aparece
 * para ele no portal, com o primeiro nome de quem respondeu. A anotação continua sendo da equipe: o cliente nunca lê.
 *
 * A seção aparece no chamado que o cliente acompanha pelo portal (o painel está nos ajustes do portal e o chamado tem cliente) e no
 * que já tem mensagens — se o portal foi desligado depois, a conversa fica à vista, sem o Responder. Ela diz também como o chamado
 * aparece para o cliente (Recebido, Em atendimento, Aguardando você…), que não é o nome da etapa. O card da implantação não tem
 * conversa pelo portal (2.6.4: é o grupo do WhatsApp): a seção só aparece nele com as mensagens de antes, para ler.
 */
import { useState } from 'react';
import { Globe, Send, Trash2 } from 'lucide-react';
import { DICA_SITUACAO_NO_PORTAL, NOME_SITUACAO_NO_PORTAL, situacaoNoPortal, type ComentarioDoPortal } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Confirmar, Spinner } from '../../../components/ui/index.js';
import { Avatar, dataHoraCurta } from '../comum.js';
import { ErroPerto, Secao, useAberta, useAcao } from './base.js';
import { dataCompleta } from './Cabecalho.js';

/** O mesmo limite do servidor (`PortalComentarioSchema`). */
const MAX_LETRAS = 3000;

export function PortalDoCliente() {
  const { f, pode, etapa } = useAberta();
  const p = f.portal;
  if (!p) return null;
  const empresa = f.cliente?.nome ?? 'O cliente';
  // como o chamado aparece para o cliente (a mesma conta do portal)
  const situacao = situacaoNoPortal({ tipoDaEtapa: etapa?.tipo ?? 'andamento', temResponsavel: !!f.responsavel, esperaDoCliente: f.espera?.tipo === 'cliente' });
  return (
    <Secao id="portal-do-cliente" titulo="Portal do cliente" icone={<Globe size={16} />}
      dica={p.comentarios.length ? `${p.comentarios.length} ${p.comentarios.length === 1 ? 'mensagem' : 'mensagens'}` : undefined}>
      <p className="text-[13px] text-ink-2 leading-relaxed" id="portal-como-aparece">
        {p.onde === 'implantacao' ? (
          <>A conversa da implantação saiu do portal: agora é pelo grupo do WhatsApp. O que já foi escrito fica guardado aqui, só para a equipe.</>
        ) : !p.visivel ? (
          <>O cliente não acompanha mais este chamado pelo portal (essa parte do portal foi desligada nos ajustes). A conversa que já houve fica guardada aqui.</>
        ) : (
          <><b className="font-semibold text-ink">{empresa}</b> acompanha este chamado no portal, em Meus chamados. Para o cliente ele aparece como{' '}
            <span className="chip bg-accent-soft text-accent-ink font-medium align-baseline" title={DICA_SITUACAO_NO_PORTAL[situacao]}>{NOME_SITUACAO_NO_PORTAL[situacao]}</span>.</>
        )}
        {p.visivel && <span className="text-muted"> As anotações ficam só com a equipe.</span>}
      </p>
      {/* o chamado que o cliente abriu pelo portal mostra o Relato para ele (são as palavras dele): quem mexer no Relato precisa saber */}
      {p.visivel && p.onde === 'chamados' && f.origem === 'portal' && (
        <p className="text-[12.5px] text-signal mt-1.5" id="portal-relato-a-vista">
          Este chamado foi aberto pelo cliente, no portal: ele vê o <b className="font-semibold">Relato</b> por lá (foi ele quem escreveu). O que alguém mudar no Relato aparece para ele; a Descrição, a Solução e a Causa, não.
        </p>
      )}

      {p.comentarios.length > 0 ? (
        <ul className="flex flex-col gap-3 mt-3" id="portal-mensagens">
          {p.comentarios.map((m) => <Mensagem key={m.id} m={m} />)}
        </ul>
      ) : (
        <p className="text-[13px] text-muted mt-2">Ninguém escreveu ainda. O que o cliente mandar pelo portal aparece aqui.</p>
      )}

      {pode && p.visivel && <Responder />}
    </Secao>
  );
}

function Mensagem({ m }: { m: ComentarioDoPortal }) {
  const { f, pode } = useAberta();
  const [apagar, setApagar] = useState(false);
  const acao = useAcao();
  const doCliente = m.de === 'cliente';
  return (
    <li className="group flex items-start gap-2.5" data-portal-mensagem={m.de}>
      <Avatar nome={m.autor} tamanho={26} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
          <b className="font-semibold">{m.autor}</b>
          <span className="text-[12px] text-muted">{doCliente ? 'escreveu pelo portal' : 'respondeu ao cliente'}</span>
          <time dateTime={m.em} title={dataCompleta(m.em)} className="text-[11.5px] text-muted">{dataHoraCurta(m.em)}</time>
          {pode && m.podeApagar && (
            <button type="button" className="btn-ghost btn-sm text-bad ml-auto -my-1 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100" onClick={() => setApagar(true)} aria-label="Apagar a mensagem do portal">
              <Trash2 size={13} /> <span className="hidden sm:inline">Apagar</span>
            </button>
          )}
        </div>
        {/* a do cliente na cor de destaque; a da equipe, como a anotação */}
        <div className={`mt-1 rounded-lg px-3 py-2 text-[14px] text-ink whitespace-pre-wrap break-words ${doCliente ? 'bg-accent-soft' : 'bg-surface-2'}`}>{m.texto}</div>
        <ErroPerto erro={acao.erro} />
      </div>
      {apagar && <Confirmar open onClose={() => setApagar(false)} loading={acao.ocupado} perigoso titulo="Apagar a mensagem do portal" botao="Apagar"
        onConfirm={async () => { await acao.rodar(() => api.atendimento.apagarDoPortal(f.id, m.id), 'Mensagem apagada'); setApagar(false); }}
        texto={<>A mensagem de <b>{m.autor}</b> some da ficha e do portal do cliente. A auditoria guarda o texto e quem apagou.</>} />}
    </li>
  );
}

function Responder() {
  const { f } = useAberta();
  const acao = useAcao();
  const [texto, setTexto] = useState('');
  const pronto = texto.trim().length > 0;
  const responder = async () => {
    if (!pronto || acao.ocupado) return;
    const r = await acao.rodar(() => api.atendimento.responderNoPortal(f.id, texto), 'Resposta enviada: o cliente lê no portal');
    if (r.ok) setTexto('');
  };
  return (
    <div className="mt-4 pt-3 border-t border-line">
      <label htmlFor="portal-resposta" className="label">Responder ao cliente</label>
      <textarea id="portal-resposta" className="input min-h-[76px]" value={texto} maxLength={MAX_LETRAS}
        placeholder={`Escreva para ${f.contato?.nome ?? 'o cliente'}…`}
        onChange={(e) => { setTexto(e.target.value); acao.limpar(); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void responder(); } }} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-2">
        <p className="text-[11.5px] text-muted leading-snug min-w-0 flex-1 basis-[260px]">
          O cliente lê quando abrir o portal: ele não recebe aviso por fora. Se for urgente, avise também pelo WhatsApp. O que é só da equipe vai nas Anotações.
        </p>
        <button type="button" className="btn-primary btn-sm ml-auto" id="portal-responder" disabled={!pronto || acao.ocupado} onClick={() => void responder()} title="Ctrl+Enter também envia">
          {acao.ocupado ? <Spinner className="text-white" /> : <><Send size={14} aria-hidden /> Responder ao cliente</>}
        </button>
      </div>
      <ErroPerto erro={acao.erro} />
    </div>
  );
}
