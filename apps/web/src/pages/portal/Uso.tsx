/**
 * Base dos clientes › Uso (Patch 2.5): o que os clientes fazem no portal.
 *
 *  - Quem entrou no período, os chamados abertos pelo portal e as mensagens que os clientes mandaram.
 *  - "Isso resolveu?": as respostas dos clientes em cada tutorial, com os que mais dizem "não" primeiro — os que pedem
 *    para ser reescritos.
 *  - As buscas: o que os clientes procuraram, com as que não acharam nada primeiro — os próximos tutoriais a escrever.
 *
 * A equipe (o login do Gestor) dentro do portal não conta em nada disto.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { PERIODOS_DO_USO, type BuscaNoUso, type TutorialNoUso } from '@gestor/shared';
import { api } from '../../api/index.js';
import { Carregando, Chip, Kpi, mensagemErro } from '../../components/ui/index.js';
import { plural, relativo } from '../../lib/format.js';
import { naoResolveuEmCem } from './contas.js';

type Periodo = (typeof PERIODOS_DO_USO)[number];
const NOME_DO_PERIODO: Record<Periodo, string> = { 30: '30 dias', 90: '90 dias', 365: '1 ano' };

export function UsoDoPortal() {
  const [dias, setDias] = useState<Periodo>(30);
  const uso = useQuery({ queryKey: ['portal-admin', 'uso', dias], queryFn: () => api.portalAdmin.uso(dias), placeholderData: (a) => a });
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
          <p className="text-[13px] text-muted">As respostas ao “Isso resolveu?” no fim de cada tutorial. Quem mais ouviu “não” vem primeiro.</p>
        </div>
        {u.tutoriais.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Tutorial</th><th className="!text-right">Não resolveu</th><th className="!text-right">Resolveu</th><th>De cada 100, não resolveu</th><th className="!text-right" title="O total de vezes que o tutorial foi aberto (desde sempre, não só no período)">Visualizações</th></tr></thead>
              <tbody>{u.tutoriais.map((t) => <LinhaDoTutorial key={t.numero} t={t} />)}</tbody>
            </table>
          </div>
        ) : <p className="px-4 pb-4 text-[13.5px] text-muted">Ninguém respondeu o “Isso resolveu?” neste período.</p>}
      </section>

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

function LinhaDoTutorial({ t }: { t: TutorialNoUso }) {
  const cem = naoResolveuEmCem(t);
  const total = t.sim + t.nao;
  return (
    <tr>
      {/* no celular, o número que importa (o "não resolveu") fica à vista sem rolar a tabela para o lado */}
      <td className="min-w-[170px] sm:min-w-[240px]">
        <Link className="font-medium hover:text-accent" to={`/portal-do-cliente/${t.numero}`}>{t.titulo}</Link>
        <div className="text-[12px] text-muted">{t.produto ?? 'Geral'}</div>
      </td>
      <td className={`text-right tnum ${t.nao ? 'font-semibold' : 'text-muted'}`}>{t.nao}</td>
      <td className="text-right tnum">{t.sim}</td>
      <td className="min-w-[180px]">
        <div className="flex items-center gap-2">
          <div className="h-2 flex-1 rounded-full bg-surface-2 overflow-hidden" role="img" aria-label={`${cem} de cada 100 respostas dizem que não resolveu`}>
            <div className={`h-full rounded-full ${cem >= 50 ? 'bg-bad' : cem >= 25 ? 'bg-signal' : 'bg-ok'}`} style={{ width: `${cem}%` }} />
          </div>
          <span className="tnum text-[13px] w-9 text-right">{cem}</span>
          <span className="text-[12px] text-muted whitespace-nowrap">em {plural(total, 'resposta', 'respostas')}</span>
        </div>
      </td>
      <td className="text-right tnum text-muted">{t.visualizacoes}</td>
    </tr>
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
