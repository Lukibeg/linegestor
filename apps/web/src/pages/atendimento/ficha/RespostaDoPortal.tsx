/**
 * A resposta do cliente pelo portal, no card da implantação (Patch 2.6.3, o pedido do Luan: "quando ele fizer alguma alteração,
 * vai aparecer para mim lá no card da implantação o que ele fez, e eu vou ter a opção de aprovar ou então de editar antes de
 * aprovar e de fato ela ser incluída no campo personalizado"; ele escolheu também o Descartar).
 *
 * Fica embaixo do campo, num quadro amarelo: quem mandou e quando, o valor e os arquivos. Aprovar grava no campo (como a ficha,
 * com as regras do campo); Editar e aprovar abre o valor para mudar antes; Descartar deixa o campo como está.
 */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, MessageSquareReply, Pencil, X } from 'lucide-react';
import { textoDoValor, type CampoPersonalizado, type OpcaoDoCampo, type RespostaNaFicha, type ValorDoCampo } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Confirmar, Spinner } from '../../../components/ui/index.js';
import { dataHoraCurta } from '../comum.js';
import { ListaDeAnexos } from './AnexosDoCampo.js';
import { useAberta, useAcao } from './base.js';

export function RespostaDoPortal({ c }: { c: CampoPersonalizado }) {
  const { f, pode } = useAberta();
  const r = f.respostasDoPortal?.find((x) => x.campoId === c.id);
  if (!r) return null;
  return <Quadro key={r.id} c={c} r={r} pode={pode} chamadoId={f.id} />;
}

function Quadro({ c, r, pode, chamadoId }: { c: CampoPersonalizado; r: RespostaNaFicha; pode: boolean; chamadoId: string }) {
  const acao = useAcao();
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState<ValorDoCampo | null>(r.valor);
  const [descartar, setDescartar] = useState(false);
  const qc = useQueryClient();
  // a equipe decide o que viu: se o cliente mandou de novo, o servidor recusa e o card relê (a resposta nova aparece aqui)
  const decidir = async (fazer: () => Promise<unknown>, ok: string) => {
    const x = await acao.rodar(fazer, ok);
    if (!x.ok) void qc.invalidateQueries({ queryKey: ['atendimento', 'chamado'] });
    return x;
  };
  const aprovar = (v?: ValorDoCampo | null) => decidir(() => api.atendimento.aprovarResposta(chamadoId, r.id, v, r.em), 'Resposta aprovada: está no campo');
  const texto = textoDoValor(c, r.valor);
  const anexos = r.arquivos.map((a) => ({ ...a, por: { id: '', nome: r.por }, em: r.em, podeTirar: false }));
  return (
    <div className="mt-2 rounded-lg border border-signal/50 bg-signal-soft px-3 py-2.5" data-resposta-do-portal={c.id}>
      <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
        <MessageSquareReply size={14} className="shrink-0 text-signal" aria-hidden />
        <span className="min-w-0">{r.por} mandou pelo portal · {dataHoraCurta(r.em)}</span>
      </p>
      {editando ? (
        <div className="mt-2"><EditorDoValor c={c} valor={valor} onChange={setValor} /></div>
      ) : r.mandouValor ? (
        texto ? <p className="mt-1.5 text-[13.5px] text-ink whitespace-pre-wrap break-words">{texto}</p> : <p className="mt-1.5 text-[13px] text-ink-2 italic">Pediu para deixar o campo vazio.</p>
      ) : null}
      {anexos.length > 0 && <ListaDeAnexos anexos={anexos} pequeno />}
      {pode && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {editando ? (
            <>
              <button type="button" className="btn-primary btn-sm" disabled={acao.ocupado} onClick={() => void aprovar(valor)} data-aprovar-editado="">
                {acao.ocupado ? <Spinner className="!text-current" /> : <><Check size={14} /> Aprovar o editado</>}
              </button>
              <button type="button" className="btn-ghost btn-sm" onClick={() => { setEditando(false); setValor(r.valor); }}>Cancelar</button>
            </>
          ) : (
            <>
              <button type="button" className="btn-primary btn-sm" disabled={acao.ocupado} onClick={() => void aprovar()} data-aprovar="">
                {acao.ocupado ? <Spinner className="!text-current" /> : <><Check size={14} /> Aprovar</>}
              </button>
              {c.tipo !== 'documento' && (
                <button type="button" className="btn-secondary btn-sm" onClick={() => setEditando(true)} data-editar-e-aprovar=""><Pencil size={13} /> Editar e aprovar</button>
              )}
              <button type="button" className="btn-ghost btn-sm text-muted" onClick={() => setDescartar(true)} data-descartar=""><X size={14} /> Descartar</button>
            </>
          )}
        </div>
      )}
      {acao.erro && <p role="alert" className="text-bad text-[12.5px] mt-1.5">{acao.erro}</p>}
      <Confirmar open={descartar} onClose={() => setDescartar(false)} loading={acao.ocupado} titulo="Descartar a resposta" botao="Descartar"
        onConfirm={async () => { await decidir(() => api.atendimento.descartarResposta(chamadoId, r.id, r.em), 'Resposta descartada'); setDescartar(false); }}
        texto={<>O campo <b>{c.nome}</b> fica como está{r.arquivos.length ? ', e os arquivos dela vão para a lixeira' : ''}. No portal, {r.por.replace(/\s+\([^)]*\)$/, '')} vê que a equipe não usou esta resposta.</>} />
    </div>
  );
}

/** O valor para editar antes de aprovar, pelo tipo do campo (como a ficha). */
function EditorDoValor({ c, valor, onChange }: { c: CampoPersonalizado; valor: ValorDoCampo | null; onChange: (v: ValorDoCampo | null) => void }) {
  const texto = typeof valor === 'string' ? valor : typeof valor === 'number' ? String(valor) : '';
  const ativas = (atual: string[]) => c.opcoes.filter((o: OpcaoDoCampo) => o.ativa || atual.includes(o.id));
  const rotulo = `${c.nome}: o valor para aprovar`;
  switch (c.tipo) {
    case 'texto_longo':
      return <textarea className="input min-h-[96px] bg-surface" value={texto} aria-label={rotulo} onChange={(e) => onChange(e.target.value || null)} autoFocus />;
    case 'data':
      return <input className="input bg-surface" type="date" value={texto} aria-label={rotulo} onChange={(e) => onChange(e.target.value || null)} autoFocus />;
    case 'sim_nao':
      return (
        <select className="input bg-surface" value={valor === true ? 'sim' : valor === false ? 'nao' : ''} aria-label={rotulo} onChange={(e) => onChange(e.target.value === 'sim' ? true : e.target.value === 'nao' ? false : null)}>
          <option value="">—</option><option value="sim">Sim</option><option value="nao">Não</option>
        </select>
      );
    case 'lista':
      return (
        <select className="input bg-surface" value={texto} aria-label={rotulo} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">—</option>
          {ativas(texto ? [texto] : []).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
        </select>
      );
    case 'lista_varios': {
      const marcadas = Array.isArray(valor) ? valor : [];
      return (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5" role="group" aria-label={rotulo}>
          {ativas(marcadas).map((o) => (
            <label key={o.id} className="inline-flex items-center gap-1.5 text-[13px]">
              <input type="checkbox" checked={marcadas.includes(o.id)} onChange={(e) => {
                const nova = e.target.checked ? [...marcadas, o.id] : marcadas.filter((x) => x !== o.id);
                onChange(nova.length ? nova : null);
              }} />
              {o.nome}
            </label>
          ))}
        </div>
      );
    }
    default:
      return <input className="input bg-surface" value={texto} aria-label={rotulo} inputMode={c.tipo === 'numero' ? 'decimal' : undefined} onChange={(e) => onChange(e.target.value || null)} autoFocus />;
  }
}
