/**
 * A proposta feita fora do Gestão, anexada (Patch 2.6.1, decisão 0075). O pedido do Luan (21/12): "no caso de eu não ter feito
 * direto pelo Ingline Gestão, eu poder anexar"; ela aparece "nas 2" (no card e na tela das Propostas). É uma proposta como as
 * outras (o número é o nome, tem versões, liga e desliga, vai para a lixeira), sem ficha, sem Gerar e sem IA: cada Anexar é uma
 * versão, com o total por mês como está escrito nela.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileUp, Link2, Paperclip, Trash2, Unlink, X } from 'lucide-react';
import { MAX_ANEXOS_DA_PROPOSTA, MAX_BYTES_DO_ANEXO_DA_PROPOSTA, type ArquivoDaProposta, type Proposta } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Pagina } from '../../../components/layout/AppShell.js';
import { Confirmar, Modal, Spinner, useToast } from '../../../components/ui/index.js';
import { JanelaDoPdf, Versoes } from './Arquivos.js';
import { JanelaDeLigar } from './Ligar.js';
import { CHAVE_DAS_PROPOSTAS, ChipDaNegociacaoDaProposta, SeloFeitaFora, erroDasPropostas, tamanhoDoArquivo } from './comum.js';

type Escolhido = { nome: string; bytes: number; conteudo: string };

/** Os arquivos escolhidos, lidos como data URL; o que não é PDF nem Word, ou passa de 20 MB, já avisa aqui (o servidor confere de novo). */
function lerArquivos(lista: FileList): Promise<{ ok: Escolhido[]; erros: string[] }> {
  const erros: string[] = [];
  const bons = [...lista].filter((f) => {
    if (!/\.(pdf|docx)$/i.test(f.name)) { erros.push(`"${f.name}" não é PDF nem Word (.docx).`); return false; }
    if (f.size > MAX_BYTES_DO_ANEXO_DA_PROPOSTA) { erros.push(`"${f.name}" passa de 20 MB.`); return false; }
    return true;
  });
  return Promise.all(bons.map((f) => new Promise<Escolhido>((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok({ nome: f.name, bytes: f.size, conteudo: String(r.result) });
    r.onerror = () => falha(new Error(`Não deu para ler "${f.name}".`));
    r.readAsDataURL(f);
  }))).then((ok) => ({ ok, erros }));
}

/** A escolha dos arquivos (até 4), com a lista e o tirar. */
function EscolherArquivos({ arquivos, mudar }: { arquivos: Escolhido[]; mudar: (a: Escolhido[]) => void }) {
  const [erros, setErros] = useState<string[]>([]);
  const cabe = MAX_ANEXOS_DA_PROPOSTA - arquivos.length;
  return (
    <div className="flex flex-col gap-2">
      <span className="label mb-0">Os arquivos da proposta</span>
      {!!arquivos.length && (
        <ul className="flex flex-col gap-1" id="anexar-escolhidos">
          {arquivos.map((a, i) => (
            <li key={`${a.nome}-${i}`} className="flex items-center gap-2 text-[13px] rounded-lg bg-surface-2 px-2.5 py-1.5 min-w-0">
              <Paperclip size={14} className="text-muted shrink-0" aria-hidden />
              <span className="truncate flex-1 min-w-0" title={a.nome}>{a.nome}</span>
              <span className="text-muted tabular-nums shrink-0">{tamanhoDoArquivo(a.bytes)}</span>
              <button type="button" className="btn-ghost btn-xs px-1" onClick={() => mudar(arquivos.filter((_, j) => j !== i))} aria-label={`Tirar ${a.nome}`}><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      {cabe > 0 && (
        <label className="btn-secondary btn-sm self-start cursor-pointer">
          <FileUp size={14} aria-hidden /> {arquivos.length ? 'Mais um arquivo' : 'Escolher o PDF ou o Word'}
          <input type="file" className="sr-only" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple id="anexar-arquivo"
            onChange={(e) => {
              const lista = e.target.files;
              if (!lista?.length) return;
              void lerArquivos(lista).then(({ ok, erros: e2 }) => { setErros(e2); mudar([...arquivos, ...ok].slice(0, MAX_ANEXOS_DA_PROPOSTA)); });
              e.target.value = '';
            }} />
        </label>
      )}
      <p className="text-[12px] text-muted">PDF ou Word (.docx), até 20 MB cada, até {MAX_ANEXOS_DA_PROPOSTA} arquivos (a proposta, o contrato…).</p>
      {!!erros.length && <ul className="text-bad text-[13px]" role="alert">{erros.map((e) => <li key={e}>{e}</li>)}</ul>}
    </div>
  );
}

/** Anexar a proposta feita fora: o número, o cliente, o total por mês e os arquivos. Do card, já nasce ligada a ele. */
export function JanelaDeAnexar({ negociacao, onFechar, onAnexada }: {
  negociacao: { id: string; codigo: string; empresa: string | null } | null;
  onFechar: () => void;
  onAnexada?: (p: Proposta) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [numero, setNumero] = useState('');
  const [cliente, setCliente] = useState(negociacao?.empresa ?? '');
  const [total, setTotal] = useState('');
  const [arquivos, setArquivos] = useState<Escolhido[]>([]);
  const m = useMutation({
    mutationFn: () => api.propostas.anexar({ numero, cliente, totalMensal: total, negociacaoId: negociacao?.id ?? null, arquivos: arquivos.map(({ nome, conteudo }) => ({ nome, conteudo })) }),
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS] });
      if (negociacao) void qc.invalidateQueries({ queryKey: ['atendimento'] });
      toast.push('ok', `A ${p.numero} foi anexada${negociacao ? ` na ${negociacao.codigo}` : ''}.`);
      onAnexada?.(p);
      onFechar();
    },
  });
  const pronto = !!numero.trim() && arquivos.length > 0 && !m.isPending;
  return (
    <Modal open onClose={onFechar} largura="max-w-lg" titulo={negociacao ? `Anexar uma proposta na ${negociacao.codigo}` : 'Anexar uma proposta feita fora'}
      rodape={<>
        <button type="button" className="btn-ghost" onClick={onFechar}>Cancelar</button>
        <button type="button" className="btn-primary" disabled={!pronto} onClick={() => m.mutate()} id="anexar-confirmar">
          {m.isPending ? <><Spinner className="text-white" /> Anexando</> : 'Anexar'}
        </button>
      </>}>
      <form className="flex flex-col gap-3" id="anexar-proposta" onSubmit={(e) => { e.preventDefault(); if (pronto) m.mutate(); }}>
        <p className="text-[13px] text-muted">Para a proposta que não saiu do Gestão (feita no Word, por exemplo). Ela entra nas Propostas com o selo "feita fora"{negociacao ? ' e na parte Propostas do card' : ''}; uma versão nova é outro Anexar.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="anexar-numero">Número da proposta</label>
            <input id="anexar-numero" className="input" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ex.: ATK.001" autoFocus maxLength={60} />
          </div>
          <div>
            <label className="label" htmlFor="anexar-total">Total por mês <span className="text-muted font-normal">(opcional)</span></label>
            <input id="anexar-total" className="input" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="Como está na proposta" maxLength={40} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="anexar-cliente">Cliente</label>
          <input id="anexar-cliente" className="input" value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder="O nome curto do cliente" maxLength={120} />
        </div>
        <EscolherArquivos arquivos={arquivos} mudar={setArquivos} />
        {m.isError && <p className="text-bad text-[13px]" role="alert">{erroDasPropostas(m.error)}</p>}
      </form>
    </Modal>
  );
}

/** A versão nova de uma feita fora: outro Anexar. */
function JanelaDeAnexarVersao({ proposta, onFechar, onAnexada }: { proposta: Proposta; onFechar: () => void; onAnexada: (p: Proposta) => void }) {
  const toast = useToast();
  const [total, setTotal] = useState(proposta.totalMensal ?? '');
  const [arquivos, setArquivos] = useState<Escolhido[]>([]);
  const m = useMutation({
    mutationFn: () => api.propostas.anexarVersao(proposta.id, { totalMensal: total, arquivos: arquivos.map(({ nome, conteudo }) => ({ nome, conteudo })) }),
    onSuccess: (p) => { toast.push('ok', `A v${p.versao} da ${p.numero} foi anexada${p.negociacao ? ` (e está no card da ${p.negociacao.codigo})` : ''}.`); onAnexada(p); onFechar(); },
  });
  return (
    <Modal open onClose={onFechar} largura="max-w-lg" titulo={`A v${proposta.versao + 1} da ${proposta.numero}`}
      rodape={<>
        <button type="button" className="btn-ghost" onClick={onFechar}>Cancelar</button>
        <button type="button" className="btn-primary" disabled={!arquivos.length || m.isPending} onClick={() => m.mutate()} id="anexar-versao-confirmar">
          {m.isPending ? <><Spinner className="text-white" /> Anexando</> : `Anexar a v${proposta.versao + 1}`}
        </button>
      </>}>
      <div className="flex flex-col gap-3">
        <div>
          <label className="label" htmlFor="anexar-versao-total">Total por mês <span className="text-muted font-normal">(opcional)</span></label>
          <input id="anexar-versao-total" className="input" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="Como está na proposta" maxLength={40} />
        </div>
        <EscolherArquivos arquivos={arquivos} mudar={setArquivos} />
        {m.isError && <p className="text-bad text-[13px]" role="alert">{erroDasPropostas(m.error)}</p>}
      </div>
    </Modal>
  );
}

/** A tela da feita fora: as versões com os arquivos, o Anexar a versão nova, a negociação e a lixeira. */
export function FeitaForaTela({ inicial, podeMexer, naJanela }: { inicial: Proposta; podeMexer: boolean; naJanela?: { fechar: () => void } }) {
  const qc = useQueryClient();
  const toast = useToast();
  const nav = useNavigate();
  const [proposta, setProposta] = useState(inicial);
  const [vendo, setVendo] = useState<ArquivoDaProposta | null>(null);
  const [anexando, setAnexando] = useState(false);
  const [ligando, setLigando] = useState(false);
  const [desligar, setDesligar] = useState(false);
  const [lixeira, setLixeira] = useState(false);
  const depois = (p: Proposta) => {
    setProposta(p);
    qc.setQueryData([...CHAVE_DAS_PROPOSTAS, 'proposta', p.id], p);
    void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'lista'] });
    void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'da-negociacao'] });
    if (p.negociacao) void qc.invalidateQueries({ queryKey: ['atendimento'] });
  };
  const tirar = useMutation({
    mutationFn: () => api.propostas.desligar(proposta.id),
    onSuccess: (p) => { depois(p); setDesligar(false); toast.push('ok', 'A proposta saiu da negociação (e da parte Propostas do card).'); },
    onError: (e) => toast.push('erro', erroDasPropostas(e)),
  });
  const apagar = useMutation({
    mutationFn: () => api.propostas.apagar(proposta.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS] });
      toast.push('ok', `A ${proposta.numero} foi para a lixeira (a Administração restaura).`);
      if (naJanela) naJanela.fechar(); else nav('/comercial/propostas');
    },
    onError: (e) => toast.push('erro', erroDasPropostas(e)),
  });
  return (
    <Pagina titulo={<span className="inline-flex items-center gap-2 flex-wrap">Proposta {proposta.numero} <SeloFeitaFora /></span>}
      sub={proposta.cliente || 'Sem cliente'}
      voltar={naJanela ? undefined : <Link to="/comercial/propostas" className="link text-[13px] inline-flex items-center gap-1"><ArrowLeft size={14} aria-hidden /> Propostas</Link>}
      acoes={podeMexer ? <button type="button" className="btn-primary" onClick={() => setAnexando(true)} id="feita-fora-anexar"><FileUp size={15} aria-hidden /> Anexar a v{proposta.versao + 1}</button> : <span className="chip bg-surface-2 text-muted">Só lendo</span>}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] items-start" id="feita-fora">
        <div className="flex flex-col gap-3 min-w-0">
          <p className="text-[13px] text-muted">Feita fora do Gestão e anexada: não tem ficha nem Gerar. Para mudar, anexe a versão nova (a proposta e o contrato, como saíram).</p>
          {proposta.versoes.length ? <Versoes versoes={proposta.versoes} ver={setVendo} feitaFora /> : <p className="text-[13px] text-muted">Sem arquivo ainda.</p>}
        </div>
        <aside className="flex flex-col gap-3 lg:sticky lg:top-4">
          <section className="card p-4 flex flex-col gap-2" aria-labelledby="feita-fora-h-negociacao" id="proposta-negociacao">
            <h2 id="feita-fora-h-negociacao" className="font-display text-[15px] font-semibold">Negociação</h2>
            {proposta.negociacao ? (
              <>
                <div className="min-w-0"><ChipDaNegociacaoDaProposta n={proposta.negociacao} /></div>
                <p className="text-[12.5px] text-muted">{proposta.negociacao.titulo}. Ela fica na parte Propostas do card, com os arquivos de cada versão.</p>
                {podeMexer && <button type="button" className="btn-ghost btn-sm self-start -ml-2" onClick={() => setDesligar(true)}><Unlink size={14} aria-hidden /> Desligar</button>}
              </>
            ) : (
              <>
                <p className="text-[12.5px] text-muted">Em espera. Ligada a uma negociação do Comercial, ela aparece na parte Propostas do card.</p>
                {podeMexer && <button type="button" className="btn-secondary btn-sm self-start" onClick={() => setLigando(true)} id="proposta-ligar-abrir"><Link2 size={14} aria-hidden /> Ligar a uma negociação</button>}
              </>
            )}
          </section>
          {podeMexer && <button type="button" className="btn-ghost btn-sm self-start text-muted" onClick={() => setLixeira(true)}><Trash2 size={14} aria-hidden /> Mandar para a lixeira</button>}
        </aside>
      </div>
      {anexando && <JanelaDeAnexarVersao proposta={proposta} onFechar={() => setAnexando(false)} onAnexada={depois} />}
      {ligando && <JanelaDeLigar proposta={proposta} onFechar={() => setLigando(false)} onLigada={depois} />}
      {vendo && <JanelaDoPdf arquivo={vendo} onFechar={() => setVendo(null)} />}
      <Confirmar open={desligar} onClose={() => setDesligar(false)} onConfirm={() => tirar.mutate()} loading={tirar.isPending} botao="Desligar"
        titulo="Desligar da negociação?" texto={<>A proposta volta para Geradas e sai da parte Propostas do card da {proposta.negociacao?.codigo ?? 'negociação'}. As anotações do histórico continuam.</>} />
      <Confirmar open={lixeira} onClose={() => setLixeira(false)} onConfirm={() => apagar.mutate()} loading={apagar.isPending} perigoso botao="Mandar para a lixeira"
        titulo={`Mandar a ${proposta.numero} para a lixeira?`} texto="Ela sai do quadro e do card, com as versões. A Administração restaura pela lixeira." />
    </Pagina>
  );
}
