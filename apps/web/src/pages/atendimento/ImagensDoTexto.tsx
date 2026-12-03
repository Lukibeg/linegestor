/**
 * Os anexos do relato e da descrição, no Abrir chamado e na ficha: as imagens (Patch 2.4.11, o Luan: "quero poder colocar uma
 * imagem aqui tbm nos relatos e descrição") e, desde o 2.4.12, os arquivos ("Em descrição tem q ter a opção de eu colocar um
 * arquivo tbm anexado"):
 *
 *  - cola-se o print (ou o arquivo copiado) com Ctrl+V na caixa do texto (o texto colado junto continua indo para a caixa), ou
 *    escolhe-se no botão **Anexar** (era o Imagem do 2.4.11: o mesmo lugar, agora para qualquer arquivo);
 *  - a imagem (PNG, JPG, WEBP e GIF) aparece em miniatura; o arquivo (PDF, Word, Excel…), com o nome e o tamanho — na ficha, o
 *    PDF abre sem baixar;
 *  - até 30 MB cada (como os anexos dos campos); cada texto guarda até 20;
 *  - no Abrir chamado eles esperam o Abrir (até 10 e 30 MB juntos: o pedido não passa do que o servidor recebe; o que passar vai
 *    depois, na ficha); na ficha vão na hora, um de cada vez (um que falha não derruba os outros).
 */
import { useRef, type ClipboardEvent } from 'react';
import { FileSpreadsheet, FileText, Paperclip, X } from 'lucide-react';
import { MAX_BYTES_ANEXO_DO_TEXTO, MAX_IMAGENS_DE_UMA_VEZ, MAX_MB_ANEXO_DO_TEXTO } from '@gestor/shared';
import { Spinner } from '../../components/ui/index.js';
import { lerComoDataUrl, tamanhoDoArquivo } from '../../lib/arquivos.js';

const TIPOS_DE_IMAGEM = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const EXTENSAO: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
/** de uma vez (o Abrir chamado), até 30 MB: com o base64 (um terço a mais), o pedido fica abaixo dos 45 MB que o servidor recebe */
const MAX_BYTES_DE_UMA_VEZ = 30 * 1024 * 1024;

/** Um anexo lido, esperando o Abrir (o Abrir chamado). */
export type AnexoNovo = { id: number; nome: string; tamanho: number; tipo: string; imagem: boolean; conteudo: string };

let sequencia = 0;

/** O print colado vem como "image.png": ganha um nome que diz quando foi. */
export function nomeDoAnexo(a: File): string {
  if (a.name && a.name !== 'image.png' && a.name !== 'image.jpg') return a.name;
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `print-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${EXTENSAO[a.type] ?? 'png'}`;
}

/** O que impede o arquivo de ir (grande demais, vazio); nada, se ele pode ir. */
export function problemaDoAnexo(a: File): string | null {
  if (a.size > MAX_BYTES_ANEXO_DO_TEXTO) return `"${a.name}" tem ${tamanhoDoArquivo(a.size)}: o limite é ${MAX_MB_ANEXO_DO_TEXTO} MB por arquivo.`;
  if (a.size === 0) return `"${a.name || 'o arquivo'}" está vazio.`;
  return null;
}

/**
 * Lê os arquivos escolhidos ou colados no Abrir chamado: os que servem e, em palavras, o que ficou de fora (o grande demais, o
 * que passou do limite). `cabem`: quantos ainda cabem; `bytesJa`: o que já espera para ir junto.
 */
export async function lerAnexos(arquivos: File[], cabem: number, bytesJa = 0): Promise<{ anexos: AnexoNovo[]; problemas: string[] }> {
  const problemas: string[] = [];
  const anexos: AnexoNovo[] = [];
  const lugar = Math.min(cabem, MAX_IMAGENS_DE_UMA_VEZ);
  let bytes = bytesJa;
  if (lugar <= 0) return { anexos, problemas: [`Não cabe mais anexo: até ${MAX_IMAGENS_DE_UMA_VEZ} ao abrir o chamado (tire um para pôr outro; o resto vai depois, na ficha).`] };
  for (const a of arquivos) {
    const problema = problemaDoAnexo(a);
    if (problema) { problemas.push(problema); continue; }
    if (anexos.length >= lugar) { problemas.push(`Até ${lugar} ${lugar === 1 ? 'anexo' : 'anexos'} agora: "${a.name}" ficou de fora.`); continue; }
    if (bytes + a.size > MAX_BYTES_DE_UMA_VEZ) { problemas.push(`"${a.name}" passa dos 30 MB de anexos de uma vez: ponha depois, na ficha.`); continue; }
    try {
      anexos.push({ id: ++sequencia, nome: nomeDoAnexo(a), tamanho: a.size, tipo: a.type, imagem: TIPOS_DE_IMAGEM.includes(a.type), conteudo: await lerComoDataUrl(a) });
      bytes += a.size;
    } catch {
      problemas.push(`Não deu para ler "${a.name}".`);
    }
  }
  return { anexos, problemas };
}

/**
 * Os arquivos que vieram no Ctrl+V da caixa do texto (o print ou o arquivo copiado). Só o arquivo (sem texto junto): o navegador
 * não cola nada na caixa; com texto junto, o texto entra na caixa normalmente.
 */
export function anexosColados(e: ClipboardEvent<HTMLTextAreaElement>): File[] {
  const arquivos = [...e.clipboardData.items].filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter((x): x is File => !!x);
  if (arquivos.length && !e.clipboardData.getData('text/plain')) e.preventDefault();
  return arquivos;
}

/** O botão Anexar do texto (2.4.12; era o Imagem do 2.4.11): a caixa de escolher (escondida, qualquer arquivo) e o botão. */
export function BotaoAnexarNoTexto({ rotulo, onEscolher, ocupado = false, progresso, desativado = false, id }: {
  rotulo: string; onEscolher: (arquivos: File[]) => void; ocupado?: boolean; desativado?: boolean; id?: string;
  /** na ficha, de vários arquivos: "Anexando 2 de 3…" */
  progresso?: string | null;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={entrada} type="file" multiple className="hidden" aria-hidden tabIndex={-1}
        onChange={(e) => { const xs = [...(e.target.files ?? [])]; e.target.value = ''; onEscolher(xs); }} />
      <button type="button" id={id} className="btn-ghost btn-sm -my-1" disabled={desativado || ocupado} onClick={() => entrada.current?.click()}
        aria-label={rotulo} title={`${rotulo}: uma imagem ou um arquivo (PDF, Word, Excel…), até ${MAX_MB_ANEXO_DO_TEXTO} MB cada; o print também vai com Ctrl+V na caixa`} data-anexar-no-texto="">
        {ocupado ? <Spinner className="!w-3.5 !h-3.5" /> : <Paperclip size={13} aria-hidden />} {ocupado && progresso ? progresso : 'Anexar'}
      </button>
    </>
  );
}

const ehPlanilha = (nome: string) => /\.(xlsx?|xlsm|csv|ods)$/i.test(nome);
const ehDocumento = (nome: string, tipo: string) => tipo === 'application/pdf' || /\.(pdf|docx?|odt|rtf|txt)$/i.test(nome);

/** Os anexos que esperam o Abrir: a imagem em miniatura, o arquivo com o nome (cada um com o X para tirar). */
export function AnexosNovos({ lista, onTirar }: { lista: AnexoNovo[]; onTirar: (id: number) => void }) {
  if (!lista.length) return null;
  const imagens = lista.filter((a) => a.imagem);
  const arquivos = lista.filter((a) => !a.imagem);
  const tirar = (a: AnexoNovo) => (
    <button type="button" onClick={() => onTirar(a.id)} aria-label={`Tirar ${a.nome}`} title={`Tirar ${a.nome}`}
      className="absolute -top-1.5 -right-1.5 grid place-items-center w-5 h-5 rounded-full bg-surface border border-line text-muted hover:text-bad shadow-sm">
      <X size={12} aria-hidden />
    </button>
  );
  return (
    <div className="mt-2 flex flex-col gap-1.5" data-anexos-novos="">
      {imagens.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {imagens.map((a) => (
            <li key={a.id} className="relative group">
              <span className="block rounded-md border border-line overflow-hidden bg-surface" title={`${a.nome} · ${tamanhoDoArquivo(a.tamanho)}`}>
                <img src={a.conteudo} alt={a.nome} className="h-16 max-w-[140px] w-auto object-cover" />
              </span>
              {tirar(a)}
            </li>
          ))}
        </ul>
      )}
      {arquivos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {arquivos.map((a) => {
            const Icone = ehDocumento(a.nome, a.tipo) ? FileText : ehPlanilha(a.nome) ? FileSpreadsheet : Paperclip;
            return (
              <li key={a.id} className="relative group">
                <span className="chip bg-surface-2 text-ink-2 font-medium max-w-full pr-3" title={`${a.nome} · ${tamanhoDoArquivo(a.tamanho)}`} data-arquivo-novo="">
                  <Icone size={12} className="shrink-0" aria-hidden /> <span className="truncate max-w-[200px]">{a.nome}</span> <span className="text-muted font-normal">· {tamanhoDoArquivo(a.tamanho)}</span>
                </span>
                {tirar(a)}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
