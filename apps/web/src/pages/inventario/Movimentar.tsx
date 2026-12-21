/**
 * Painel "Movimentar aparelhos": leva aparelhos do estoque para um cliente (locação, venda,
 * comodato) ou traz de volta do cliente para o estoque (devolução).
 *
 * O valor não se informa aqui: ele é do modelo (ou do próprio aparelho) e é o que soma na
 * ficha do cliente. Aqui só se diz o que vai, para onde — cliente e unidade —, e em que
 * condição fica. A unidade sai das unidades cadastradas no cliente; a da estrela é a padrão.
 * Para cliente, o recibo de entrega pode ir junto (1.9, decisão 0042): primeiro a movimentação é
 * gravada, depois sobe cada arquivo — se um falhar, a movimentação fica e o recibo se anexa depois.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ClipboardList, X } from 'lucide-react';
import { api } from '../../api/index.js';
import type { Device } from '../../api/types.js';
import { Campo, Chip, EscolherComBusca, Modal, Spinner, TODOS, mensagemErro, useToast } from '../../components/ui/index.js';
import { CONDICOES_APARELHO, lerLista, macLimpo, MODALIDADES, serieLimpa } from '../../lib/format.js';
import type { ReciboPronto } from '../../lib/arquivos.js';
import { CampoRecibo, enviarRecibos } from './Recibos.js';

const NOVA = '__nova__';

export function Movimentar({ open, onClose, preset }: { open: boolean; onClose: () => void; preset?: { devices?: Device[] } }) {
  const [modality, setModality] = useState<keyof typeof MODALIDADES>('locacao');
  const [toClientId, setTo] = useState('');
  const [fromClientId, setFrom] = useState('');
  const [newCondition, setCond] = useState('');
  const [unit, setUnit] = useState('');
  const [novaUnidade, setNovaUnidade] = useState('');
  const [note, setNote] = useState('');
  const [recibos, setRecibos] = useState<ReciboPronto[]>([]);
  const [escolhidos, setEscolhidos] = useState<Device[]>([]);
  const [busca, setBusca] = useState('');
  const [modelId, setModelId] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const qc = useQueryClient(); const toast = useToast();

  const clients = useQuery({ queryKey: ['client-options', 'equip'], queryFn: () => api.clients.options({ productCode: 'equipamentos' }), enabled: open });
  // na devolução só faz sentido oferecer quem está com aparelho nosso agora
  const comAparelho = useQuery({ queryKey: ['client-options', 'com-aparelho'], queryFn: () => api.clients.options({ withDevices: true }), enabled: open });
  const models = useQuery({ queryKey: ['models'], queryFn: () => api.inventory.models(), enabled: open });
  const devolucao = modality === 'devolucao';
  const origem = devolucao ? (fromClientId || undefined) : 'stock';
  // a lista inteira de disponíveis, sem corte: "selecionar todos" pega todos mesmo
  const devices = useQuery({
    queryKey: ['devices-pick', origem, busca, modelId],
    queryFn: () => api.inventory.devices({ q: busca, clientId: origem, modelId, page: 1, pageSize: TODOS }),
    enabled: open && (!devolucao || !!fromClientId),
  });
  const unidades = useQuery({ queryKey: ['client-units', toClientId], queryFn: () => api.clients.units(toClientId), enabled: open && !devolucao && !!toClientId });
  // para a lista colada: TODOS os aparelhos da origem, sem os filtros de busca e de modelo da tela
  const todosDaOrigem = useQuery({
    queryKey: ['devices-pick', origem, 'todos'],
    queryFn: () => api.inventory.devices({ clientId: origem, page: 1, pageSize: TODOS }),
    enabled: open && (!devolucao || !!fromClientId),
  });
  const [colar, setColar] = useState(false);
  const [lista, setLista] = useState('');
  const [resultadoLista, setResultadoLista] = useState<{ achados: number; faltando: string[]; jaEscolhidos: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setErr(''); setEscolhidos(preset?.devices ?? []); setBusca(''); setModelId(''); setNote(''); setCond(''); setUnit(''); setNovaUnidade(''); setTo(''); setRecibos([]);
    setColar(false); setLista(''); setResultadoLista(null);
    setFrom(preset?.devices?.[0]?.clientId ?? '');
    if (preset?.devices?.[0]?.clientId) setModality('devolucao');
  }, [open, preset]);

  // trocou o cliente: a unidade volta para a padrão dele (assim que a lista dele chegar)
  useEffect(() => { setUnit(''); setNovaUnidade(''); }, [toClientId]);
  useEffect(() => {
    const matriz = unidades.data?.find((u) => u.isMain);
    if (!unit && matriz) setUnit(matriz.name);
  }, [unidades.data, unit]);

  const disponiveis = useMemo(() => (devices.data?.items ?? []).filter((d) => !escolhidos.some((e) => e.id === d.id)), [devices.data, escolhidos]);

  /**
   * A lista colada (MACs ou N/S, um por linha ou separados por vírgula/espaço) vira seleção:
   * o que existe na origem entra; o que não existe (ou está em outro lugar) é listado para a
   * pessoa conferir, sem barrar o resto.
   */
  const aplicarLista = () => {
    const itens = lerLista(lista);
    const todos = todosDaOrigem.data?.items ?? [];
    const novos: Device[] = []; const faltando: string[] = []; let jaEscolhidos = 0;
    for (const it of itens) {
      const mac = macLimpo(it); const serie = serieLimpa(it);
      const d = todos.find((x) => (mac.length === 12 && x.mac === mac) || (!!serie && (x.serialNumber ?? '').toUpperCase() === serie.toUpperCase()));
      if (!d) { faltando.push(it); continue; }
      if (escolhidos.some((e) => e.id === d.id) || novos.some((e) => e.id === d.id)) { jaEscolhidos++; continue; }
      novos.push(d);
    }
    setEscolhidos([...escolhidos, ...novos]);
    setResultadoLista({ achados: novos.length, faltando, jaEscolhidos });
    if (!faltando.length) setLista('');
  };
  const rotulo = (d: Device) => `${d.modelName} · ${d.identificacaoTipo === 'nenhum' ? 'sem identificação' : d.identificacaoTipo === 'serie' ? `N/S ${d.identificacao}` : d.identificacao}`;
  const unidadeFinal = unit === NOVA ? novaUnidade.trim() : unit;

  const run = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.inventory.move({
        modality,
        toClientId: devolucao ? null : toClientId,
        newCondition: newCondition || null,
        unit: devolucao ? null : unidadeFinal || null,
        note: note || null,
        items: escolhidos.map((d) => ({ deviceId: d.id })),
      });
      // o recibo sobe depois da movimentação gravada; o que falhar se anexa na lista de movimentações
      const falhas = !devolucao && recibos.length ? await enviarRecibos(r.id, recibos) : [];
      const comRecibo = !devolucao && recibos.length > falhas.length ? ', com o recibo' : '';
      toast.push('ok', `${MODALIDADES[modality]} de ${r.quantity} aparelho(s) registrada${comRecibo}`);
      if (falhas.length) toast.push('erro', `A movimentação foi registrada, mas ${falhas.length === 1 ? `"${falhas[0]!.nome}" não subiu` : `${falhas.length} arquivos do recibo não subiram`} (${falhas[0]!.erro.replace(/\.$/, '')}). Anexe de novo em Inventário › Movimentações.`);
      await Promise.all(['devices', 'devices-pick', 'models', 'model-devices', 'movements', 'dashboard', 'client-devices', 'client-units', 'client', 'device', 'inventory', 'clients'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      onClose();
    } catch (e) { setErr(mensagemErro(e)); } finally { setBusy(false); }
  };

  const destinoOk = devolucao || (!!toClientId && !(unit === NOVA && !novaUnidade.trim()));
  return (
    <Modal open={open} onClose={onClose} lateral largura="max-w-2xl" titulo="Movimentar aparelhos"
      rodape={<><button className="btn-secondary" onClick={onClose}>Cancelar</button>
        <button className="btn-primary" disabled={busy || !escolhidos.length || !destinoOk} onClick={run}>{busy ? <Spinner className="text-white" /> : `${MODALIDADES[modality]} · ${escolhidos.length} aparelho(s)`}</button></>}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo label="Modalidade" dica={devolucao ? 'volta do cliente para o nosso estoque' : undefined}>
            <select className="input" value={modality} onChange={(e) => { setModality(e.target.value as any); setEscolhidos([]); if (e.target.value === 'devolucao') setRecibos([]); }}>
              {Object.entries(MODALIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Campo>
          {devolucao
            ? <Campo label="Devolvido por (cliente)" dica="só clientes que estão com aparelho nosso"><EscolherComBusca className="input w-full" valor={fromClientId} onChange={(v) => { setFrom(v); setEscolhidos([]); }} placeholder={comAparelho.data && !comAparelho.data.length ? 'Nenhum cliente está com aparelho' : 'Selecione…'} opcoes={(comAparelho.data ?? []).map((c) => ({ id: c.id, nome: c.name }))} rotulo="Devolvido por (cliente)" procurar="Procurar cliente…" /></Campo>
            : <Campo label="Cliente de destino" dica="só clientes que assinam Equipamentos"><EscolherComBusca className="input w-full" valor={toClientId} onChange={setTo} placeholder="Selecione…" opcoes={(clients.data ?? []).map((c) => ({ id: c.id, nome: c.name }))} rotulo="Cliente de destino" procurar="Procurar cliente…" /></Campo>}
          <Campo label="Condição" dica="vazio = manter como está">
            <select className="input" value={newCondition} onChange={(e) => setCond(e.target.value)}>
              <option value="">manter atual</option>
              {Object.entries(CONDICOES_APARELHO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Campo>
          {!devolucao && (
            <Campo label="Unidade do cliente" dica={toClientId ? 'as unidades cadastradas na ficha do cliente' : 'escolha o cliente primeiro'}>
              <select className="input" value={unit} onChange={(e) => setUnit(e.target.value)} disabled={!toClientId || unidades.isLoading}>
                {!toClientId && <option value="">—</option>}
                {unidades.data?.map((u) => <option key={u.id} value={u.name}>{u.name}{u.isMain ? ' (padrão)' : ''}</option>)}
                {toClientId && <option value={NOVA}>+ nova unidade…</option>}
              </select>
              {unit === NOVA && <input className="input mt-2" placeholder="nome da unidade nova" value={novaUnidade} onChange={(e) => setNovaUnidade(e.target.value)} autoFocus />}
              {toClientId && <div className="text-[12px] mt-1"><Link className="link" to={`/clientes/${toClientId}?aba=unidades`} onClick={onClose}>gerenciar unidades deste cliente</Link></div>}
            </Campo>
          )}
        </div>

        <div className="card p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="eyebrow">Aparelhos selecionados ({escolhidos.length})</span>
            {escolhidos.length > 1 && <button className="btn-ghost btn-sm text-muted" onClick={() => setEscolhidos([])}>limpar</button>}
          </div>
          {escolhidos.length === 0 ? <div className="text-muted text-sm">Nenhum ainda. Escolha abaixo.</div> : (
            <ul className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
              {escolhidos.map((d) => (
                <li key={d.id}>
                  <Chip tone="accent">{rotulo(d)} <button onClick={() => setEscolhidos(escolhidos.filter((x) => x.id !== d.id))} aria-label={`remover ${rotulo(d)}`}><X size={12} /></button></Chip>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="eyebrow">Aparelhos {devolucao ? 'com o cliente' : 'no estoque'}</span>
            <button type="button" className={`btn-ghost btn-sm ${colar ? 'text-accent' : ''}`} onClick={() => setColar(!colar)} disabled={devolucao && !fromClientId} aria-pressed={colar}><ClipboardList size={14} /> Colar lista de MACs / N/S</button>
          </div>
          {colar && (
            <div className="card p-3 mb-2 flex flex-col gap-2">
              <textarea className="input font-mono" rows={4} placeholder={'EC:74:D7:68:58:9E\nEC:74:D7:68:58:AC\nHS-2026-0001'} value={lista} onChange={(e) => setLista(e.target.value)} autoComplete="off" autoFocus />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn-secondary btn-sm" disabled={!lerLista(lista).length || todosDaOrigem.isLoading} onClick={aplicarLista}>Selecionar os {lerLista(lista).length || ''} da lista</button>
                <span className="text-[12.5px] text-muted">um por linha, ou separados por vírgula ou espaço</span>
              </div>
              {resultadoLista && (
                <div className="text-[12.5px] flex flex-col gap-0.5">
                  <span className="text-ok">{resultadoLista.achados} aparelho(s) selecionado(s) pela lista{resultadoLista.jaEscolhidos ? ` · ${resultadoLista.jaEscolhidos} já estava(m) selecionado(s)` : ''}</span>
                  {resultadoLista.faltando.length > 0 && <span className="text-bad">{resultadoLista.faltando.length} não encontrado(s) {devolucao ? 'com este cliente' : 'no estoque'}: <span className="font-mono">{resultadoLista.faltando.slice(0, 10).join(', ')}{resultadoLista.faltando.length > 10 ? '…' : ''}</span></span>}
                </div>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-2 mb-2">
            <select className="input sm:w-auto" value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={devolucao && !fromClientId}>
              <option value="">Todos os modelos</option>
              {models.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <input className="input font-mono" placeholder="filtrar por MAC, N/S ou unidade" value={busca} onChange={(e) => setBusca(e.target.value)} disabled={devolucao && !fromClientId} />
          </div>
          <div className="max-h-64 overflow-y-auto border border-line rounded-lg">
            {devolucao && !fromClientId ? <div className="p-3 text-muted text-sm">Escolha o cliente que está devolvendo.</div>
              : devices.isLoading ? <div className="p-3 text-muted text-sm">Buscando…</div>
              : !disponiveis.length ? <div className="p-3 text-muted text-sm">Nenhum aparelho disponível com esses filtros.</div>
              : (
                <>
                  {disponiveis.length > 1 && (
                    <button type="button" className="w-full text-left px-3 py-1.5 text-[12.5px] text-accent hover:bg-surface-2 border-b border-line sticky top-0 bg-surface"
                      onClick={() => setEscolhidos([...escolhidos, ...disponiveis])}>
                      Selecionar os {disponiveis.length} da lista
                    </button>
                  )}
                  {disponiveis.map((d) => (
                    <button key={d.id} type="button" onClick={() => setEscolhidos([...escolhidos, d])}
                      className="w-full text-left px-3 py-1.5 text-sm hover:bg-surface-2 flex justify-between gap-3">
                      <span className="min-w-0 truncate">
                        {d.identificacaoTipo === 'nenhum' ? <span className="text-muted">sem identificação</span> : <span className="font-mono">{d.identificacaoTipo === 'serie' && <span className="text-muted font-sans text-[11px] mr-1">N/S</span>}{d.identificacao}</span>}
                        {d.unit && <span className="text-muted"> · {d.unit}</span>}
                      </span>
                      <span className="text-muted whitespace-nowrap">{d.modelName}</span>
                    </button>
                  ))}
                </>
              )}
          </div>
        </div>

        <Campo label="Observação"><input className="input" autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} /></Campo>
        {!devolucao && <CampoRecibo prontos={recibos} onChange={setRecibos} />}
        {err && <div className="text-bad text-sm">{err}</div>}
      </div>
    </Modal>
  );
}
