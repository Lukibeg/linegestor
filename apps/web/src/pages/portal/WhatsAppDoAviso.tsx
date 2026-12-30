/**
 * O WhatsApp do Novo aviso (Patch 2.6.6, decisão 0081): o número oficial e o modelo aprovado, lidos do LineChat na hora, o que vai em
 * cada variável do modelo, a mensagem como ela chega e o teste para um número só.
 *
 * O pedido do Luan (30/12): "vc vai ter que puxar os templates e o número que eu quero enviar lá no linechat para eu selecionar" e "eu
 * vou criar um template só para aviso (…) acesse o link abaixo e você será direcionado para a novidade".
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Copy, ExternalLink, RefreshCw, Reply, Send } from 'lucide-react';
import {
  levaOLink, MARCADORES_DO_AVISO, mensagemDoAvisoPeloModelo, MODELO_SUGERIDO, NOME_DO_MARCADOR_DO_AVISO, NOME_TIPO_ARQUIVO_DO_MODELO, telefoneLegivel, valoresSugeridosNoAviso, variavelNoBotao,
  type MensagemDoModelo, type OpcoesDoWhatsAppNoAviso, type WhatsAppDoAviso as Escolha,
} from '@gestor/shared';
import { IS_DEMO } from '../../api/index.js';
import { Campo, mensagemErro, Spinner, useToast } from '../../components/ui/index.js';
import { linkDoPortal } from '../../portal/Corpo.js';
import { Resultado, TextoDoWhatsApp } from '../atendimento/ajustes/Avisos.js';

/** Quem recebe, no exemplo da tela. */
const EXEMPLO = { contato: 'Maria Souza', cliente: 'Clínica Aurora' };
const TEXTO_FIXO = 'fixo';
/** O link de um aviso, para abrir desta tela: o de verdade ou, na prévia, a página daqui (ela não tem o endereço do Gestão). */
export const paraAbrir = (link: string) => (IS_DEMO ? linkDoPortal(new URL(link).pathname) : link);

const CHAVE_DO_TESTE = 'avisos.numero-do-teste';
const lerNumeroDoTeste = () => { try { return localStorage.getItem(CHAVE_DO_TESTE) ?? ''; } catch { return ''; } };

export function WhatsAppDoAviso({ opcoes, atualizando, onAtualizar, escolha, onChange, titulo, texto, onTestar }: {
  opcoes: OpcoesDoWhatsAppNoAviso; atualizando: boolean; onAtualizar: () => void;
  escolha: Escolha; onChange: (e: Escolha) => void;
  titulo: string; texto: string | null;
  onTestar: (para: string) => Promise<{ ok: boolean; mensagem: string; link: string }>;
}) {
  const numero = opcoes.numeros.find((n) => n.numero === escolha.numero);
  const modelo = numero?.modelos.find((m) => m.id === escolha.modeloId);
  const escolherNumero = (n: string) => onChange({ numero: n, modeloId: '', variaveis: {} });
  const escolherModelo = (id: string) => {
    const m = numero?.modelos.find((x) => x.id === id);
    onChange({ ...escolha, modeloId: m?.id ?? '', variaveis: m ? valoresSugeridosNoAviso(m, escolha.variaveis) : {} });
  };
  if (!opcoes.numeros.length) return <p className="text-[13px] text-signal" role="alert">Nenhum número oficial ligado no LineChat: sem ele, o aviso não vai pelo WhatsApp.</p>;
  return (
    <div className="flex flex-col gap-3 min-w-0" id="aviso-whatsapp-escolha">
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-[190px_minmax(0,1fr)]">
        <Campo label="Número que manda">
          <select className="input" id="aviso-whatsapp-numero" aria-label="Número que manda" value={escolha.numero} onChange={(e) => escolherNumero(e.target.value)}>
            {!numero && <option value="">Escolha…</option>}
            {opcoes.numeros.map((n) => <option key={n.numero} value={n.numero}>{telefoneLegivel(n.numero)}</option>)}
          </select>
        </Campo>
        <Campo label="Modelo da mensagem">
          <div className="flex gap-1.5">
            <select className="input min-w-0" id="aviso-whatsapp-modelo" aria-label="Modelo da mensagem" value={modelo?.id ?? ''} disabled={!numero?.modelos.length} onChange={(e) => escolherModelo(e.target.value)}>
              {!modelo && <option value="">{numero && !numero.modelos.length ? 'Nenhum modelo aprovado neste número' : 'Escolha…'}</option>}
              {numero?.modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.categoria ? ` (${m.categoria})` : ''}</option>)}
            </select>
            <button type="button" className="btn-secondary px-2.5 shrink-0" id="aviso-whatsapp-reler" onClick={onAtualizar} disabled={atualizando} title="Ler de novo do LineChat (depois de criar ou aprovar um modelo)" aria-label="Ler os modelos de novo do LineChat">
              {atualizando ? <Spinner /> : <RefreshCw size={15} />}
            </button>
          </div>
        </Campo>
      </div>
      {!!numero?.naoAprovados.length && (
        <p className="text-[12.5px] text-muted -mt-1" id="aviso-whatsapp-nao-aprovados">
          Ainda não dá para usar: {numero.naoAprovados.slice(0, 4).map((m) => `${m.nome} (${m.situacao})`).join(', ')}{numero.naoAprovados.length > 4 ? ` e mais ${numero.naoAprovados.length - 4}` : ''}.
        </p>
      )}
      {numero && !modelo && <SemModelo />}
      {modelo && (
        <>
          <Variaveis key={modelo.id} modelo={modelo} valores={escolha.variaveis} onChange={(variaveis) => onChange({ ...escolha, variaveis })} />
          {!levaOLink(modelo, escolha.variaveis) && <p className="text-[12.5px] text-signal" role="alert">Esta mensagem não leva o link do aviso: quem receber não tem onde clicar.</p>}
          <div>
            <div className="label">A mensagem como ela chega <span className="font-normal text-muted">(um exemplo)</span></div>
            <BalaoDoModelo m={mensagemDoAvisoPeloModelo(modelo, escolha.variaveis, { ...EXEMPLO, link: opcoes.linkDeExemplo, titulo, texto })} />
            {modelo.tipoArquivo !== 'UNDEFINED' && <p className="text-[12.5px] text-muted mt-1.5">Vai com {NOME_TIPO_ARQUIVO_DO_MODELO[modelo.tipoArquivo]} no alto: a mesma que está no modelo do LineChat.</p>}
          </div>
          <Teste onTestar={onTestar} />
        </>
      )}
    </div>
  );
}

/** O que vai em cada variável do modelo. A do link de um botão é sempre o link do aviso: nem se escolhe. */
function Variaveis({ modelo, valores, onChange }: { modelo: OpcoesDoWhatsAppNoAviso['numeros'][number]['modelos'][number]; valores: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const marcador = (v: string) => MARCADORES_DO_AVISO.find((m) => v === `{${m}}`);
  // o "texto fixo" ainda sem nada escrito
  const [fixas, setFixas] = useState<string[]>(() => modelo.variaveis.filter((n) => valores[n] && !marcador(valores[n]!)));
  if (!modelo.variaveis.length) return null;
  return (
    <div className="min-w-0">
      <div className="label">O que vai em cada variável</div>
      <ul className="flex flex-col gap-2" id="aviso-whatsapp-variaveis">
        {modelo.variaveis.map((nome) => {
          const valor = valores[nome] ?? '';
          const botao = variavelNoBotao(modelo, nome);
          const fixa = fixas.includes(nome);
          const escolher = (v: string) => {
            setFixas((x) => (v === TEXTO_FIXO ? [...x, nome] : x.filter((n) => n !== nome)));
            onChange({ ...valores, [nome]: v === TEXTO_FIXO ? '' : v });
          };
          return (
            <li key={nome} data-variavel={nome} className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-mono text-[13px] w-28 shrink-0 break-all">[{nome}]</span>
              {botao ? <span className="text-[13px] text-ink-2">o link do aviso, no botão “{botao.texto}”</span> : (
                <>
                  <select className="input flex-1 basis-44 min-w-0" aria-label={`O que vai na variável ${nome}`} value={fixa ? TEXTO_FIXO : valor} onChange={(e) => escolher(e.target.value)}>
                    {!valor && !fixa && <option value="">Escolha…</option>}
                    {MARCADORES_DO_AVISO.map((m) => <option key={m} value={`{${m}}`}>{NOME_DO_MARCADOR_DO_AVISO[m]}</option>)}
                    <option value={TEXTO_FIXO}>um texto fixo…</option>
                  </select>
                  {fixa && <input className="input flex-1 basis-44 min-w-0" aria-label={`O texto da variável ${nome}`} maxLength={1000} placeholder="ex.: cliente" value={valor} onChange={(e) => onChange({ ...valores, [nome]: e.target.value })} />}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function BalaoDoModelo({ m }: { m: MensagemDoModelo }) {
  return (
    <div className="max-w-[440px] flex flex-col gap-1" id="aviso-whatsapp-mensagem">
      <div className="rounded-xl rounded-tl-sm border border-line bg-ok-soft text-ink px-3.5 py-2.5 text-[13.5px] leading-relaxed">
        {m.cabecalho && <p className="font-semibold mb-1">{m.cabecalho}</p>}
        <p className="whitespace-pre-wrap break-words"><TextoDoWhatsApp texto={m.texto} /></p>
        {m.rodape && <p className="text-[12px] text-muted mt-1.5">{m.rodape}</p>}
      </div>
      {m.botoes.map((b, i) => (
        <div key={i} className="rounded-xl border border-line bg-surface text-accent text-[13.5px] font-medium py-2 px-3 flex items-center justify-center gap-1.5" title={b.url ?? undefined}>
          {b.url ? <ExternalLink size={14} aria-hidden /> : <Reply size={14} aria-hidden />} {b.texto}
        </div>
      ))}
    </div>
  );
}

/** Sem modelo escolhido: como cadastrar um, com o texto pronto para copiar. */
function SemModelo() {
  const toast = useToast();
  const copiar = async () => { try { await navigator.clipboard.writeText(MODELO_SUGERIDO); toast.push('ok', 'Texto copiado: cole no modelo do LineChat'); } catch { toast.push('erro', 'Não deu para copiar.'); } };
  return (
    <details className="rounded-lg bg-surface-2 px-3 py-2 text-[13px]" id="aviso-whatsapp-sem-modelo">
      <summary className="cursor-pointer font-medium text-ink">Ainda não tem um modelo para os avisos? Veja um pronto</summary>
      <p className="whitespace-pre-wrap text-ink-2 mt-2">{MODELO_SUGERIDO}</p>
      <p className="text-[12.5px] text-muted mt-2">Cadastre no LineChat (Ajustes › Modelos de mensagem), neste número. O que está entre colchetes é variável: o sistema preenche em cada aviso. O texto não pode começar nem terminar numa variável, senão o WhatsApp recusa. Aprovado, ele aparece aqui: use o botão de ler de novo.</p>
      <button type="button" className="btn-secondary btn-sm mt-2 mb-1" onClick={copiar}><Copy size={14} /> Copiar o texto</button>
    </details>
  );
}

/** Manda para um WhatsApp só, antes de publicar: a mensagem chega como a de verdade, e o link abre para a equipe (com o login do Gestor). */
function Teste({ onTestar }: { onTestar: (para: string) => Promise<{ ok: boolean; mensagem: string; link: string }> }) {
  const [para, setPara] = useState(lerNumeroDoTeste);
  const testar = useMutation({
    mutationFn: () => onTestar(para),
    onSuccess: () => { try { localStorage.setItem(CHAVE_DO_TESTE, para); } catch { /* sem armazenamento: só não lembra o número */ } },
  });
  const r = testar.data;
  return (
    <div className="rounded-lg bg-surface-2 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-[190px]">
          <label className="label" htmlFor="aviso-teste-numero">Mandar um teste para</label>
          <input className="input" id="aviso-teste-numero" type="tel" autoComplete="off" maxLength={30} placeholder="(71) 99999-0000" value={para} onChange={(e) => setPara(e.target.value)} />
        </div>
        <button type="button" className="btn-secondary" id="aviso-testar" disabled={testar.isPending || !para.trim()} onClick={() => testar.mutate()}>{testar.isPending ? <Spinner /> : <Send size={15} />} Mandar o teste</button>
      </div>
      {testar.isError ? <Resultado r={{ ok: false, mensagem: mensagemErro(testar.error) }} className="mt-2" /> : r ? (
        <>
          <Resultado r={r} className="mt-2" />
          {/* na prévia, outra aba começaria a demonstração do zero, sem este teste */}
          {r.ok && !IS_DEMO && <a className="link text-[13px] inline-flex items-center gap-1 mt-2" href={paraAbrir(r.link)} target="_blank" rel="noreferrer" id="aviso-teste-link"><ExternalLink size={13} aria-hidden /> Ver o que o link abre</a>}
        </>
      ) : <p className="text-[12.5px] text-muted mt-1.5">Só este número recebe, e nada aparece no portal. Para abrir o link do teste, entre com o seu e-mail e a sua senha do Gestão.</p>}
    </div>
  );
}
