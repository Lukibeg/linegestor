/**
 * Portal do cliente — a Minha empresa (Patch 2.5, decisão 0069): o que o cadastro da Ingline diz da empresa, só para ler — os
 * produtos e módulos ativos, os números, os aparelhos e os contatos. O que estiver errado, a pessoa avisa o suporte (ou abre
 * um chamado): quem muda o cadastro é a equipe.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, Mail, MessageCircle, Phone } from 'lucide-react';
import { telefoneLegivel } from '@gestor/shared';
import { api, logoSrc } from '../api/index.js';
import type { EuPortal } from '../api/types.js';
import { LogoCliente } from '../components/ui/index.js';
import { cnpjFormatado, data as dataCurta, didFormatado } from '../lib/format.js';
import { useResumo, useTituloDaAba } from './comum.js';
import { AzulejoDoProduto, Carregando, CartaoSuporte, Erro, Secao } from './pecas.js';

const NUMEROS_A_VISTA = 12;

export function Empresa({ eu }: { eu: EuPortal }) {
  const q = useQuery({ queryKey: ['portal', 'empresa'], queryFn: () => api.portal.empresa(), staleTime: 60_000 });
  const resumo = useResumo(eu);
  // quem tem uma faixa inteira de números vê os primeiros, e abre o resto se quiser
  const [todosOsNumeros, setTodosOsNumeros] = useState(false);
  useTituloDaAba('Minha empresa', eu.portal.titulo);
  if (q.isLoading) return <><h1 className="p-titulo">Minha empresa</h1><Carregando /></>;
  if (q.isError || !q.data) return <><h1 className="p-titulo">Minha empresa</h1><Erro e={q.error} onTentar={() => void q.refetch()} /></>;
  const e = q.data;
  const aparelhos = e.aparelhos.reduce((n, a) => n + a.quantidade, 0);
  return (
    <>
      <h1 className="p-titulo">Minha empresa</h1>
      <p className="p-texto mt-1">O que está no cadastro da Ingline. Alguma coisa mudou ou está errada? Avise o suporte.</p>

      <section className="mt-5 p-superficie p-4 sm:p-6 flex items-center gap-4" aria-label="A empresa" id="portal-empresa">
        <LogoCliente src={logoSrc(eu.cliente.logo)} nome={e.nome} tamanho={60} className="!rounded-2xl" />
        <div className="min-w-0">
          <p className="p-subtitulo break-words">{e.nome}</p>
          {e.razaoSocial && e.razaoSocial !== e.nome && <p className="p-texto break-words">{e.razaoSocial}</p>}
          {e.cnpj && <p className="p-miudo">CNPJ <span className="font-mono text-[12.5px] text-ink-2">{cnpjFormatado(e.cnpj)}</span></p>}
        </div>
      </section>

      <Secao titulo="Produtos" id="portal-empresa-produtos">
        {e.produtos.length ? (
          <ul className="p-superficie p-lista">
            {e.produtos.map((p) => (
              <li key={p.id} className="p-linha !items-start">
                <AzulejoDoProduto nome={p.nome} cor={p.cor} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[15.5px] text-ink">{p.nome}</p>
                  <p className="p-miudo">{p.desde ? `Com você desde ${dataCurta(p.desde)}` : 'Em implantação'}</p>
                  {p.modulos.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5 mt-2" aria-label={`Módulos do ${p.nome}`}>
                      {p.modulos.map((m) => <li key={m} className="chip bg-surface-2 text-ink-2">{m}</li>)}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="p-texto p-superficie px-4 py-5">Nenhum produto ativo no cadastro.</p>}
      </Secao>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8">
        <Secao titulo={e.numeros.length > NUMEROS_A_VISTA ? `Números (${e.numeros.length})` : 'Números'} id="portal-empresa-numeros">
          {e.numeros.length ? (
            <div className="p-superficie p-4 sm:p-5">
              <ul className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-x-6 gap-y-2">
                {(todosOsNumeros ? e.numeros : e.numeros.slice(0, NUMEROS_A_VISTA)).map((n) => <li key={n} className="font-mono text-[14.5px] text-ink tnum">{didFormatado(n)}</li>)}
              </ul>
              {e.numeros.length > NUMEROS_A_VISTA && (
                <button type="button" className="link font-semibold text-[14px] min-h-[44px] mt-1" aria-expanded={todosOsNumeros} onClick={() => setTodosOsNumeros((v) => !v)} id="portal-empresa-mais-numeros">
                  {todosOsNumeros ? 'Mostrar só os primeiros' : `Mostrar os outros ${e.numeros.length - NUMEROS_A_VISTA}`}
                </button>
              )}
            </div>
          ) : <p className="p-texto p-superficie px-4 py-5">Nenhum número no cadastro.</p>}
        </Secao>
        <Secao titulo="Aparelhos" id="portal-empresa-aparelhos"
          acao={eu.mostra.equipamentos && e.aparelhos.length > 0 ? <Link to="/portal/equipamentos" className="link font-semibold text-[14px] min-h-[44px] inline-flex items-center gap-1.5" id="portal-empresa-ver-equipamentos"><Phone size={15} aria-hidden /> Ver os equipamentos</Link> : undefined}>
          {e.aparelhos.length ? (
            <ul className="p-superficie p-lista">
              {e.aparelhos.map((a) => (
                <li key={a.modelo} className="p-linha !min-h-[52px]">
                  <span className="min-w-0 flex-1 text-[15px] text-ink">{a.modelo}</span>
                  <span className="p-miudo tnum whitespace-nowrap">{a.quantidade} {a.quantidade === 1 ? 'aparelho' : 'aparelhos'}</span>
                </li>
              ))}
              {e.aparelhos.length > 1 && <li className="p-linha !min-h-[52px] font-semibold"><span className="flex-1">No total</span><span className="tnum">{aparelhos}</span></li>}
            </ul>
          ) : <p className="p-texto p-superficie px-4 py-5">Nenhum aparelho da Ingline com a sua empresa.</p>}
        </Secao>
      </div>

      <Secao titulo="Contatos" id="portal-empresa-contatos">
        {e.contatos.length ? (
          <ul className="p-superficie p-lista">
            {e.contatos.map((c, i) => (
              <li key={`${c.nome}-${i}`} className="p-linha !items-start flex-col sm:flex-row sm:!items-center !gap-1 sm:!gap-4">
                <div className="min-w-0 sm:w-[240px] shrink-0">
                  <p className="font-semibold text-[15px] text-ink break-words">{c.nome}</p>
                  {c.cargo && <p className="p-miudo">{c.cargo}</p>}
                </div>
                <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-ink-2 min-w-0">
                  {c.whatsapp && <li className="inline-flex items-center gap-1.5 whitespace-nowrap"><MessageCircle size={14} aria-hidden className="text-muted" />{telefoneLegivel(c.whatsapp)}</li>}
                  {c.email && <li className="inline-flex items-center gap-1.5 min-w-0"><Mail size={14} aria-hidden className="text-muted shrink-0" /><span className="break-all">{c.email}</span></li>}
                </ul>
              </li>
            ))}
          </ul>
        ) : <p className="p-texto p-superficie px-4 py-5">Nenhum contato no cadastro. Diga ao suporte quem a equipe deve procurar.</p>}
        <p className="p-miudo mt-2">São as pessoas que a Ingline procura quando precisa falar com a sua empresa (e quem recebe os avisos por e-mail e pelo WhatsApp).</p>
      </Secao>

      {/* a implantação concluída sai do menu, mas continua aqui para quem quiser rever */}
      {eu.mostra.implantacao && resumo.data?.implantacao?.encerrada && (
        <p className="mt-6"><Link to="/portal/implantacao" className="link font-semibold inline-flex items-center gap-2 min-h-[44px]"><Building2 size={16} aria-hidden /> Rever a implantação concluída</Link></p>
      )}

      <CartaoSuporte titulo="Alguma coisa mudou?" texto="Um contato novo, um número que não é mais seu, um produto que falta: avise e a equipe atualiza o cadastro."
        mensagem={`Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Preciso atualizar o cadastro da empresa.`}
        abrir={{ eu, assunto: { titulo: 'Atualizar o cadastro da empresa', sobre: 'para atualizar o cadastro da empresa' } }} />
    </>
  );
}
