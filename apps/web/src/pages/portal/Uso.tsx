/**
 * Base dos clientes › Uso (Patch 2.5): o que os clientes fazem no portal.
 *
 *  - Quem entrou no período, os chamados abertos pelo portal e as mensagens que os clientes mandaram.
 *  - "Isso resolveu?": as respostas dos clientes em cada tutorial, com os que mais dizem "não" primeiro — os que pedem
 *    para ser reescritos. Desde 08/12 (o Luan: "quero poder ver quem marcou como resolveu e não resolveu, quem visualizou"),
 *    cada número da linha abre quem está nele: o "Não resolveu" e o "Resolveu", quem marcou (com a empresa e quando); o
 *    "Quem viu", quem abriu (quantas vezes e a última). Na janela, dá para passar de uma lista para a outra.
 *  - As buscas: o que os clientes procuraram, com as que não acharam nada primeiro — os próximos tutoriais a escrever.
 *
 * A equipe (o login do Gestor) dentro do portal não conta em nada disto.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Eye } from 'lucide-react';
import { PERIODOS_DO_USO, type BuscaNoUso, type TutorialNoUso } from '@gestor/shared';
import { api } from '../../api/index.js';
import { Abas, Carregando, Chip, Kpi, mensagemErro, Modal } from '../../components/ui/index.js';
import { data, plural, relativo } from '../../lib/format.js';
import { listaDoUso, naoResolveuEmCem, type ListaDoUso } from './contas.js';

type Periodo = (typeof PERIODOS_DO_USO)[number];
const NOME_DO_PERIODO: Record<Periodo, string> = { 30: '30 dias', 90: '90 dias', 365: '1 ano' };

export function UsoDoPortal() {
  const [dias, setDias] = useState<Periodo>(30);
  const uso = useQuery({ queryKey: ['portal-admin', 'uso', dias], queryFn: () => api.portalAdmin.uso(dias), placeholderData: (a) => a });
  // o número clicado na tabela: o tutorial e a lista que ele abre (quem não resolveu, quem resolveu, quem viu)
  const [aberto, setAberto] = useState<{ t: TutorialNoUso; qual: ListaDoUso } | null>(null);
  if (uso.isLoading) return <Carregando />;
  if (uso.isError || !uso.data) return <p className="text-bad text-sm">{mensagemErro(uso.error)}</p>;
  const u = uso.data;
  const buscas = u.buscas.reduce((n, b) => n + b.vezes, 0);
  const semResultado = u.buscas.reduce((n, b) => n + b.semResultado, 0);
  return (
    <div className="flex flex-col gap-4" id="uso-do-portal">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-[13.5px] text-ink-2 max-w-[70ch] min-w-0 flex-1 basis-[320px]">
          O que os clientes fazem no portal. As buscas sem resultado são os próximos tutoriais a escrever; os tutoriais com mais “não resolveu” são os que pedem outra versão.
        </p>
        <div className="inline-flex rounded-lg border border-line-strong p-0.5 bg-surface" role="radiogroup" aria-label="Período">
          {PERIODOS_DO_USO.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={dias === p} onClick={() => setDias(p)} data-periodo={p}
              className={`px-2.5 py-1 rounded-md text-[13px] font-semibold ${dias === p ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-surface-2'}`}>
              {NOME_DO_PERIODO[p]}
            </button>
          ))}
        </div>
      </div>

      <div className={`grid grid-cols-2 lg:grid-cols-4 gap-3 ${uso.isPlaceholderData ? 'opacity-60' : ''}`}>
        <Kpi label="Pessoas que entraram" valor={u.pessoasQueEntraram} tone="accent"
          sub={u.pessoasQueEntraram ? `de ${plural(u.clientesQueEntraram, 'cliente', 'clientes')}` : 'ninguém entrou no período'} />
        <Kpi label="Chamados abertos pelo portal" valor={u.chamadosPeloPortal} sub="em vez de chamar no WhatsApp" />
        <Kpi label="Mensagens dos clientes" valor={u.mensagensDoCliente} sub="nos chamados e na implantação" />
        <Kpi label="Buscas sem resultado" valor={semResultado} tone={semResultado ? 'signal' : 'ok'}
          sub={buscas ? `de ${plural(buscas, 'busca', 'buscas')}` : 'ninguém procurou no período'} />
      </div>

      <section className="card min-w-0" aria-labelledby="uso-tutoriais">
        <div className="p-4 pb-2">
          <h2 className="font-display font-semibold text-[15px]" id="uso-tutoriais">O tutorial resolveu?</h2>
          <p className="text-[13px] text-muted">As respostas ao “Isso resolveu?” no fim de cada tutorial, e quem o abriu. Quem mais ouviu “não” vem primeiro. Clique num número para ver quem está nele.</p>
        </div>
        {u.tutoriais.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Tutorial</th><th className="!text-right">Não resolveu</th><th className="!text-right">Resolveu</th><th>De cada 100, não resolveu</th><th className="!text-right whitespace-nowrap" title="Quantas pessoas dos clientes abriram o tutorial no período">Quem viu</th><th className="!text-right" title="O total de vezes que o tutorial foi aberto (desde sempre, não só no período)">Visualizações</th></tr></thead>
              <tbody>{u.tutoriais.map((t) => <LinhaDoTutorial key={t.numero} t={t} onVer={(qual) => setAberto({ t, qual })} />)}</tbody>
            </table>
          </div>
        ) : <p className="px-4 pb-4 text-[13.5px] text-muted">Ninguém respondeu o “Isso resolveu?” nem abriu um tutorial neste período.</p>}
      </section>
      {aberto && <QuemNoTutorial t={aberto.t} inicial={aberto.qual} dias={dias} onFechar={() => setAberto(null)} />}

      <section className="card min-w-0" aria-labelledby="uso-buscas">
        <div className="p-4 pb-2">
          <h2 className="font-display font-semibold text-[15px]" id="uso-buscas">O que os clientes procuraram</h2>
          <p className="text-[13px] text-muted">As buscas do portal, juntas pela palavra. As que não acharam nada vêm primeiro.</p>
        </div>
        {u.buscas.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Busca</th><th className="!text-right">Vezes</th><th className="!text-right">Sem resultado</th><th className="!text-right">Clientes</th><th>A última</th></tr></thead>
              <tbody>{u.buscas.map((b) => <LinhaDaBusca key={b.termo} b={b} />)}</tbody>
            </table>
          </div>
        ) : <p className="px-4 pb-4 text-[13.5px] text-muted">Ninguém usou a busca do portal neste período.</p>}
      </section>
    </div>
  );
}

/** O nome de cada lista, na janela e no que o leitor de tela diz do número. */
const NOME_DA_LISTA: Record<ListaDoUso, string> = { nao: 'Não resolveu', sim: 'Resolveu', viu: 'Quem viu' };
const DIZ_A_LISTA: Record<ListaDoUso, string> = { nao: 'marcaram que não resolveu', sim: 'marcaram que resolveu', viu: 'abriram o tutorial' };

/** Um número da tabela: com alguém nele, é um botão que abre quem é; zero fica só o número. */
function NumeroQueAbre({ n, qual, onVer, forte = false }: { n: number; qual: ListaDoUso; onVer: (qual: ListaDoUso) => void; forte?: boolean }) {
  if (!n) return <span className="text-muted">0</span>;
  return (
    <button type="button" onClick={() => onVer(qual)} data-uso-lista={qual} title={`Ver quem ${DIZ_A_LISTA[qual]}`}
      aria-label={`${n}: ver quem ${DIZ_A_LISTA[qual]}`}
      className={`tnum underline decoration-dotted decoration-1 underline-offset-[3px] hover:text-accent hover:decoration-solid rounded px-1 -mx-1 ${forte ? 'font-semibold' : ''}`}>{n}</button>
  );
}

function LinhaDoTutorial({ t, onVer }: { t: TutorialNoUso; onVer: (qual: ListaDoUso) => void }) {
  const cem = naoResolveuEmCem(t);
  const total = t.sim + t.nao;
  return (
    <tr>
      {/* no celular, o número que importa (o "não resolveu") fica à vista sem rolar a tabela para o lado */}
      <td className="min-w-[170px] sm:min-w-[240px]">
        <Link className="font-medium hover:text-accent" to={`/portal-do-cliente/${t.numero}`}>{t.titulo}</Link>
        <div className="text-[12px] text-muted">{t.produto ?? 'Geral'}</div>
      </td>
      <td className="text-right tnum" data-numero={t.numero}><NumeroQueAbre n={t.nao} qual="nao" onVer={onVer} forte /></td>
      <td className="text-right tnum"><NumeroQueAbre n={t.sim} qual="sim" onVer={onVer} /></td>
      <td className="min-w-[180px]">
        <div className="flex items-center gap-2">
          <div className="h-2 flex-1 rounded-full bg-surface-2 overflow-hidden" role="img" aria-label={`${cem} de cada 100 respostas dizem que não resolveu`}>
            <div className={`h-full rounded-full ${cem >= 50 ? 'bg-bad' : cem >= 25 ? 'bg-signal' : 'bg-ok'}`} style={{ width: `${cem}%` }} />
          </div>
          <span className="tnum text-[13px] w-9 text-right">{cem}</span>
          <span className="text-[12px] text-muted whitespace-nowrap">em {plural(total, 'resposta', 'respostas')}</span>
        </div>
      </td>
      <td className="text-right tnum"><NumeroQueAbre n={t.pessoas} qual="viu" onVer={onVer} /></td>
      <td className="text-right tnum text-muted">{t.visualizacoes}</td>
    </tr>
  );
}

/**
 * A janela que o número abre: quem está naquela lista (quem marcou que não resolveu, quem marcou que resolveu, quem viu), no
 * período. As abas de cima passam de uma lista para a outra sem fechar.
 */
function QuemNoTutorial({ t, inicial, dias, onFechar }: { t: TutorialNoUso; inicial: ListaDoUso; dias: Periodo; onFechar: () => void }) {
  const [qual, setQual] = useState<ListaDoUso>(inicial);
  const q = useQuery({ queryKey: ['portal-admin', 'uso', 'quem', t.numero, dias], queryFn: () => api.portalAdmin.quemNoTutorial(t.numero, dias) });
  const d = q.data;
  // os números das abas: os da lista quando ela chega; até lá, os da tabela
  const quantos: Record<ListaDoUso, number> = d
    ? { nao: listaDoUso(d, 'nao').length, sim: listaDoUso(d, 'sim').length, viu: d.visitas.length }
    : { nao: t.nao, sim: t.sim, viu: t.pessoas };
  const abas = (['nao', 'sim', 'viu'] as const).map((id) => ({ id, label: <span className="inline-flex items-center gap-1.5">{NOME_DA_LISTA[id]} <span className="tnum text-muted">{quantos[id]}</span></span> }));
  return (
    <Modal open onClose={onFechar} largura="max-w-2xl" titulo={<span className="min-w-0">{t.titulo}<span className="block text-[12.5px] font-normal text-muted">{t.produto ?? 'Geral'}, nos últimos {NOME_DO_PERIODO[dias]}</span></span>}>
      <div className="flex flex-col gap-4" id="uso-quem" data-lista={qual}>
        <Abas abas={abas} atual={qual} onChange={setQual} />
        {q.isLoading ? <Carregando /> : q.isError || !d ? <p className="text-bad text-sm">{mensagemErro(q.error)}</p> : qual === 'viu' ? (
          d.visitas.length ? (
            <ul className="divide-y divide-line border border-line rounded-lg" aria-label="Quem viu">
              {d.visitas.map((v) => (
                <li key={v.login} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className="min-w-0 flex-1"><span className="font-medium">{v.nome}</span> <span className="text-muted text-[13px]">· {v.cliente}</span></span>
                  <span className="text-[13px] tnum inline-flex items-center gap-1"><Eye size={13} className="text-muted" aria-hidden /> {plural(v.vezes, 'vez', 'vezes')}</span>
                  <span className="text-[12.5px] text-muted whitespace-nowrap" title={`Primeira vez: ${data(v.primeira, true)}`}>a última {relativo(v.ultima)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[13.5px] text-muted">Ninguém dos clientes abriu este tutorial neste período.</p>
        ) : (() => {
          const lista = listaDoUso(d, qual);
          return lista.length ? (
            <ul className="divide-y divide-line border border-line rounded-lg" aria-label={NOME_DA_LISTA[qual]}>
              {lista.map((r) => (
                <li key={r.login} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className="min-w-0 flex-1"><span className="font-medium">{r.nome}</span> <span className="text-muted text-[13px]">· {r.cliente}</span></span>
                  <span className="text-[12.5px] text-muted whitespace-nowrap" title={data(r.em, true)}>{relativo(r.em)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[13.5px] text-muted">Ninguém {DIZ_A_LISTA[qual].replace('marcaram', 'marcou')} neste período.</p>;
        })()}
        <p className="text-[12px] text-muted">A equipe, quando entra no portal com o login do Gestor, não aparece aqui. Quem viu é contado desde a versão 2.5; o total da coluna Visualizações inclui as de antes.</p>
      </div>
    </Modal>
  );
}

function LinhaDaBusca({ b }: { b: BuscaNoUso }) {
  return (
    <tr>
      <td className="min-w-[170px] sm:min-w-[220px]">
        <span className="font-medium">{b.exemplo}</span>
        {b.semResultado > 0 && <Chip tone="signal" className="ml-2">{b.semResultado === b.vezes ? 'nunca achou nada' : 'às vezes sem resultado'}</Chip>}
      </td>
      <td className="text-right tnum">{b.vezes}</td>
      <td className={`text-right tnum ${b.semResultado ? 'text-signal font-semibold' : 'text-muted'}`}>{b.semResultado}</td>
      <td className="text-right tnum">{b.clientes}</td>
      <td className="text-muted whitespace-nowrap">{relativo(b.ultima)}</td>
    </tr>
  );
}
