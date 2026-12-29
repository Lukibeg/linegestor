/**
 * As imagens de um pedido à IA da proposta (2.6.5; o Luan, 29/12: "quero tbm pode mandar imagens"): um print do que está errado, um
 * exemplo, uma logo. Cola-se com Ctrl+V na caixa do pedido, arrasta-se para ela ou escolhe-se no botão Imagem; a grande é reduzida
 * aqui mesmo. No pedido, elas aparecem em miniatura e abrem na tela.
 */
import { useRef } from 'react';
import { ImagePlus } from 'lucide-react';
import { MAX_IMAGENS_DO_PEDIDO, problemaDaImagemDoPedido, type ImagemDoPedido } from '@gestor/shared';
import { logoSrc } from '../../../api/index.js';
import { Modal, Spinner } from '../../../components/ui/index.js';
import { lerComoDataUrl, prepararImagem } from '../../../lib/arquivos.js';
import { nomeDoAnexo, type AnexoNovo } from '../../atendimento/ImagensDoTexto.js';

let sequencia = 0;

/** As imagens escolhidas, prontas para ir: as que servem e, em palavras, o que ficou de fora. `cabem`: quantas ainda cabem no pedido. */
export async function lerImagens(arquivos: File[], cabem: number): Promise<{ imagens: AnexoNovo[]; problemas: string[] }> {
  const imagens: AnexoNovo[] = [], problemas: string[] = [];
  for (const a of arquivos) {
    if (imagens.length >= cabem) { problemas.push(`Até ${MAX_IMAGENS_DO_PEDIDO} imagens por pedido: "${a.name}" ficou de fora.`); continue; }
    try {
      const pronta = await prepararImagem(a);
      const virou = pronta === a ? null : pronta.type === 'image/png' ? 'png' : 'jpg';
      const nome = virou ? `${nomeDoAnexo(a).replace(/\.[^.]+$/, '') || 'imagem'}.${virou}` : nomeDoAnexo(a);
      const problema = problemaDaImagemDoPedido({ nome, bytes: pronta.size, inicio: new Uint8Array(await pronta.slice(0, 16).arrayBuffer()) });
      if (problema) { problemas.push(problema); continue; }
      imagens.push({ id: ++sequencia, nome, tamanho: pronta.size, tipo: pronta.type, imagem: true, conteudo: await lerComoDataUrl(pronta) });
    } catch (e) {
      problemas.push(e instanceof Error ? e.message : `Não deu para ler "${a.name}".`);
    }
  }
  return { imagens, problemas };
}

/** O botão Imagem: a caixa de escolher (escondida) e o botão. */
export function BotaoDeImagem({ onEscolher, ocupado, desativado }: { onEscolher: (arquivos: File[]) => void; ocupado: boolean; desativado: boolean }) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={entrada} type="file" accept="image/*" multiple className="hidden" aria-hidden tabIndex={-1} id="proposta-pedido-imagens"
        onChange={(e) => { const xs = [...(e.target.files ?? [])]; e.target.value = ''; onEscolher(xs); }} />
      <button type="button" className="btn-secondary btn-sm" disabled={desativado || ocupado} onClick={() => entrada.current?.click()}
        title={`Pôr uma imagem no pedido (até ${MAX_IMAGENS_DO_PEDIDO}); o print também vai com Ctrl+V na caixa`}>
        {ocupado ? <Spinner className="!w-3.5 !h-3.5" /> : <ImagePlus size={15} aria-hidden />} Imagem
      </button>
    </>
  );
}

/** As imagens que foram com o pedido, em miniatura; o clique abre. */
export function MiniaturasDoPedido({ imagens, ver }: { imagens: ImagemDoPedido[]; ver: (i: ImagemDoPedido) => void }) {
  if (!imagens.length) return null;
  return (
    <ul className="flex flex-wrap gap-2 mt-2" aria-label="As imagens do pedido">
      {imagens.map((i) => (
        <li key={i.id}>
          <button type="button" className="block rounded-md border border-line overflow-hidden bg-surface" onClick={() => ver(i)} title={`Ver ${i.nome}`} aria-label={`Ver a imagem ${i.nome}`}>
            <img src={logoSrc(i.url) ?? ''} alt="" loading="lazy" className="h-20 max-w-[220px] w-auto object-contain" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function JanelaDaImagem({ imagem, onFechar }: { imagem: ImagemDoPedido; onFechar: () => void }) {
  return (
    <Modal open onClose={onFechar} largura="max-w-4xl" titulo={imagem.nome}>
      <img src={logoSrc(imagem.url) ?? ''} alt={imagem.nome} className="max-w-full max-h-[75vh] mx-auto object-contain" />
    </Modal>
  );
}
