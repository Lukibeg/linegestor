/**
 * O e-mail de envio da proposta (a seção "E-mail de envio" da ficha de proposta): os tópicos marcados, o modelo da Ingline
 * montado aqui mesmo (`montarEmailDaProposta`, sem IA), a prévia que dá para retocar e os botões de copiar já formatado e o
 * assunto. Os trechos em amarelo ainda precisam ser preenchidos. As "Outras observações" passam pela IA da base no
 * servidor (2.6.1: a chave fica no cofre e nunca chega ao navegador); sem a IA, fica o modelo, com o aviso.
 */
import { useRef, useState } from 'react';
import { Copy, Mail, RefreshCw } from 'lucide-react';
import { api } from '../../../api/index.js';
import { Spinner } from '../../../components/ui/index.js';
import { erroDasPropostas } from './comum.js';
import { assinaturaDoEmail, limparHtmlDoEmail, montarEmailDaProposta, SAUDACOES_DO_EMAIL, type FichaDaProposta, type PropostaMontada } from '@gestor/shared';

type Topico = keyof FichaDaProposta['email']['topicos'];
const TOPICOS: Array<[Topico, string]> = [
  ['visita', 'Agradecer a visita de hoje'],
  ['erp', 'Integração das confirmações automáticas com o ERP'],
  ['desconto', 'Mostrar o valor cheio junto do valor com desconto'],
  ['implantacao', 'Implantação: antes, durante e depois'],
  ['suporte', 'Suporte e SLA'],
  ['multa', 'Sem multa contratual'],
  ['clientes', 'Clientes que confiam na Ingline'],
];
type Gerado = { html: string; assunto: string; assinatura: string };
type Aviso = { tom: 'ok' | 'warn'; texto: string } | null;

/** O HTML para colar no e-mail: a prévia (com o que a pessoa retocou), sem as marcas de classe. */
function htmlParaCopiar(el: HTMLElement) {
  const c = el.cloneNode(true) as HTMLElement;
  c.querySelectorAll('[class]').forEach((s) => s.removeAttribute('class'));
  return `<div>${c.innerHTML}</div>`;
}
function copiarPeloEvento(html: string, texto: string): boolean {
  let ok = false;
  const pegar = (e: ClipboardEvent) => { try { e.clipboardData?.setData('text/html', html); e.clipboardData?.setData('text/plain', texto); e.preventDefault(); ok = true; } catch { /* segue */ } };
  document.addEventListener('copy', pegar);
  try { document.execCommand('copy'); } catch { /* segue */ }
  document.removeEventListener('copy', pegar);
  return ok;
}
function selecionar(el: HTMLElement) {
  const r = document.createRange(); r.selectNodeContents(el);
  const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r);
}

export function SecaoDoEmail({ ficha, montada, mudar, desativado }: {
  ficha: FichaDaProposta; montada: Pick<PropostaMontada, 'dados' | 'resumo'>;
  mudar: (e: Partial<FichaDaProposta['email']>) => void; desativado: boolean;
}) {
  const E = ficha.email, P = ficha.prod;
  const [gerado, setGerado] = useState<Gerado | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const previa = useRef<HTMLDivElement>(null);
  const soVoiceNet = P.vn && ficha.vn.docs && !P.pbx && !P.chat;
  const mudou = !!gerado && gerado.assinatura !== assinaturaDoEmail(ficha);
  const topico = (k: Topico, v: boolean) => mudar({ topicos: { ...E.topicos, [k]: v } });

  const [comIa, setComIa] = useState(false);
  const vez = useRef(0);
  async function gerar() {
    const e = montarEmailDaProposta(ficha, montada);
    const assinatura = assinaturaDoEmail(ficha);
    const html = limparHtmlDoEmail(e.html);
    setGerado({ html, assunto: e.assunto, assinatura });
    setAviso(null);
    const obs = E.obs.trim();
    if (!obs) return;
    // as "Outras observações": a IA reescreve o modelo (sem mudar valores nem números)
    const minha = ++vez.current;
    setComIa(true);
    try {
      const r = await api.propostas.emailIa({ html, obs });
      if (minha !== vez.current) return;
      setGerado({ html: limparHtmlDoEmail(r.html), assunto: e.assunto, assinatura });
      setAviso({ tom: 'ok', texto: 'A IA ajustou o e-mail com as outras observações. Confira antes de copiar.' });
    } catch (err) {
      if (minha !== vez.current) return;
      setAviso({ tom: 'warn', texto: `Saiu o modelo da Ingline, sem as outras observações: ${erroDasPropostas(err)} Ajuste o texto na prévia.` });
    } finally {
      if (minha === vez.current) setComIa(false);
    }
  }
  async function copiar() {
    const el = previa.current;
    if (!el || !gerado) return;
    const html = htmlParaCopiar(el), texto = el.innerText.replace(/\n{3,}/g, '\n\n').trim();
    const pendentes = el.querySelectorAll('.ph').length;
    const ok: Aviso = { tom: pendentes ? 'warn' : 'ok', texto: `E-mail copiado. Cole no corpo do e-mail com Ctrl+V.${pendentes ? ` Ainda há ${pendentes} ${pendentes === 1 ? 'trecho' : 'trechos'} em amarelo para completar.` : ''}` };
    try {
      if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]);
        setAviso(ok);
        return;
      }
    } catch { /* tenta do outro jeito */ }
    if (copiarPeloEvento(html, texto)) { setAviso(ok); return; }
    selecionar(el);
    setAviso({ tom: 'warn', texto: 'Não deu para copiar sozinho. O e-mail ficou selecionado: use Ctrl+C e cole no e-mail.' });
  }
  async function copiarAssunto() {
    if (!gerado) return;
    try { await navigator.clipboard.writeText(gerado.assunto); setAviso({ tom: 'ok', texto: 'Assunto copiado.' }); }
    catch { setAviso({ tom: 'warn', texto: `Não deu para copiar sozinho. O assunto é: ${gerado.assunto}` }); }
  }

  return (
    <section className="card p-4 sm:p-5 flex flex-col gap-4" aria-labelledby="proposta-h-email" id="proposta-email">
      <div>
        <h2 id="proposta-h-email" className="font-display text-[17px] font-semibold flex items-center gap-2"><Mail size={17} className="text-muted" aria-hidden /> E-mail de envio</h2>
        <p className="text-[13px] text-muted mt-1">Marque os tópicos e clique em Montar o e-mail: ele sai no modelo da Ingline, pronto para copiar já formatado. LinePBX, LineChat e SIP Trunk entram conforme os produtos marcados acima.</p>
      </div>
      <fieldset disabled={desativado} className="flex flex-col gap-4 min-w-0">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="em-contato">Nome do contato</label>
            <input className="input" id="em-contato" value={E.contato} onChange={(e) => mudar({ contato: e.target.value })} placeholder="Bárbara" autoComplete="off" />
            <p className="text-[12.5px] text-muted mt-1">Vai na saudação: "Olá, {E.contato.trim() || 'Bárbara'}".</p>
          </div>
          <div>
            <label className="label" htmlFor="em-saudacao">Saudação</label>
            <select className="input" id="em-saudacao" value={E.saudacao} onChange={(e) => mudar({ saudacao: e.target.value as FichaDaProposta['email']['saudacao'] })}>
              {SAUDACOES_DO_EMAIL.map((s) => <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>)}
            </select>
          </div>
        </div>
        <div>
          <div className="label">O que o e-mail aborda</div>
          <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {TOPICOS.slice(0, 1).map(([k, t]) => <Marcar key={k} id={`em-t-${k}`} marcado={E.topicos[k]} onChange={(v) => topico(k, v)}>{t}</Marcar>)}
            {P.pbx && <Marcar id="em-t-comodato" marcado={ficha.pbx.comodato} desativado>Equipamentos em comodato <span className="text-muted text-[12px]">(a opção do LinePBX)</span></Marcar>}
            {TOPICOS.slice(1).map(([k, t]) => <Marcar key={k} id={`em-t-${k}`} marcado={E.topicos[k]} onChange={(v) => topico(k, v)}>{t}</Marcar>)}
          </div>
        </div>
        {E.topicos.erp && (
          <div className="max-w-md">
            <label className="label" htmlFor="em-erp">Nome do ERP</label>
            <input className="input" id="em-erp" value={E.erp} onChange={(e) => mudar({ erp: e.target.value })} placeholder="O sistema de gestão do cliente" autoComplete="off" />
            <p className="text-[12.5px] text-muted mt-1">O sistema de onde saem as confirmações automáticas de agendamento.</p>
          </div>
        )}
        <div>
          <label className="label" htmlFor="em-obs">Outras observações</label>
          <textarea className="input min-h-[76px]" id="em-obs" rows={3} value={E.obs} onChange={(e) => mudar({ obs: e.target.value })}
            placeholder="O que não está nos tópicos. Ex.: dizer que a visita técnica fica para segunda-feira; tirar a parte de mobilidade." />
          <p className="text-[12.5px] text-muted mt-1">A IA reescreve o e-mail com estas instruções, sem mudar valores nem números.</p>
        </div>
        {soVoiceNet && <p className="text-[12.5px] text-muted">Só os documentos da VoiceNet: implantação, SLA, multa e clientes da Ingline ficam fora do e-mail.</p>}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={gerado ? 'btn-secondary' : 'btn-primary'} onClick={() => void gerar()} id="em-gerar" disabled={comIa}>
          {comIa ? <><Spinner /> A IA está ajustando</> : gerado ? <><RefreshCw size={15} aria-hidden /> Montar de novo</> : <><Mail size={15} aria-hidden /> Montar o e-mail</>}
        </button>
        {gerado && !comIa && <>
          <button type="button" className="btn-primary" onClick={() => void copiar()} id="em-copiar"><Copy size={15} aria-hidden /> Copiar e-mail formatado</button>
          <button type="button" className="btn-secondary" onClick={() => void copiarAssunto()} id="em-copiar-assunto">Copiar assunto</button>
        </>}
      </div>
      {mudou && <p className="text-[13px] font-semibold text-signal" role="status">A ficha mudou depois que o e-mail foi montado. Clique em Montar de novo para atualizar.</p>}
      {aviso && <p className={`text-[13px] ${aviso.tom === 'ok' ? 'text-ok' : 'text-signal'}`} role="status" id="em-aviso">{aviso.texto}</p>}
      {gerado && (
        <div className="flex flex-col gap-2">
          <div className="text-[13px]"><span className="text-muted">Assunto: </span><span className="font-semibold" id="em-assunto">{gerado.assunto}</span></div>
          {/* a prévia dá para retocar antes de copiar; os trechos em amarelo ainda precisam ser preenchidos */}
          <div ref={previa} key={gerado.html} contentEditable suppressContentEditableWarning spellCheck id="em-previa" role="textbox" aria-multiline aria-label="O e-mail (dá para retocar)"
            className="rounded-lg border border-line bg-surface px-4 py-3 text-[14px] leading-relaxed text-ink max-h-[460px] overflow-y-auto focus:outline-none focus:border-accent [&_.ph]:bg-amarelo-soft [&_.ph]:text-amarelo-ink [&_.ph]:rounded [&_.ph]:px-1"
            dangerouslySetInnerHTML={{ __html: gerado.html }} />
          <p className="text-[12.5px] text-muted">Os títulos vão em negrito, tamanho 16, e o resto pega a fonte padrão do seu e-mail.</p>
        </div>
      )}
    </section>
  );
}

export function Marcar({ id, marcado, onChange, desativado, children }: { id: string; marcado: boolean; onChange?: (v: boolean) => void; desativado?: boolean; children: React.ReactNode }) {
  return (
    <label htmlFor={id} className={`flex items-start gap-2 text-sm py-0.5 select-none ${desativado ? 'text-ink-2' : 'cursor-pointer'}`}>
      <input type="checkbox" id={id} className="mt-[3px] accent-[var(--accent)]" checked={marcado} disabled={desativado} onChange={(e) => onChange?.(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}
