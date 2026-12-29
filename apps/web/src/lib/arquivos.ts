/**
 * O arquivo que a pessoa escolhe no computador ou no celular, pronto para subir: lido como
 * "data:…" e, quando é foto grande, reduzido antes (a foto de 5 MB do celular vira umas centenas
 * de KB e o recibo continua legível — e o banco, que entra no backup, agradece).
 */
import { problemaDoRecibo, RECIBO, tipoDeclaradoDoRecibo, tipoDoRecibo } from '@gestor/shared';

/** "245 KB", "2,1 MB". */
export function tamanhoDoArquivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export const lerComoDataUrl = (arquivo: Blob) => new Promise<string>((ok, falhou) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => falhou(new Error('Não consegui ler esse arquivo'));
  r.readAsDataURL(arquivo);
});

/** A imagem aberta pelo navegador; a que ele não abre dá erro, com a frase para a pessoa. */
async function abrirImagem(arquivo: File, seNaoAbrir: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(arquivo);
  try {
    return await new Promise<HTMLImageElement>((ok, falhou) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => falhou(new Error(seNaoAbrir));
      i.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}

/** A imagem desenhada de novo, com no máximo `lado` px no lado maior (o JPG não tem transparência: ganha o fundo branco). */
async function redesenhar(img: HTMLImageElement, lado: number, tipo: 'image/jpeg' | 'image/png'): Promise<Blob> {
  const escala = Math.min(1, lado / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * escala));
  c.height = Math.max(1, Math.round(img.height * escala));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Este navegador não conseguiu preparar a foto.');
  if (tipo === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, falhou) => c.toBlob((b) => (b ? ok(b) : falhou(new Error('Não deu para preparar a foto.'))), tipo, 0.85));
}

/**
 * A foto com no máximo `lado` px no lado maior, em JPEG — recibo é papel, e papel fotografado em
 * PNG fica enorme. A foto que já é pequena (até o lado e até 1,5 MB) sobe como está.
 */
async function reduzirFoto(arquivo: File, lado: number): Promise<Blob> {
  const img = await abrirImagem(arquivo, `"${arquivo.name}" não abriu como foto. Tente outra (JPG ou PNG) ou o PDF.`);
  if (Math.max(img.width, img.height) <= lado && arquivo.size <= 1_500_000) return arquivo;
  return redesenhar(img, lado, 'image/jpeg');
}

/** O que a IA lê bem e não pesa: até 2.000 px no lado maior e 3 MB */
const LADO_DA_IMAGEM = 2000, BYTES_DA_IMAGEM = 3_000_000;
/**
 * A imagem que vai num pedido à IA (2.6.5): a pequena vai como está; a grande é reduzida. O PNG continua PNG (o print nítido, a logo
 * com fundo transparente) e só vira JPG se ainda ficar pesado; a que a IA não lê (GIF, BMP…), se o navegador abre, vira PNG.
 */
export async function prepararImagem(arquivo: File): Promise<Blob> {
  const img = await abrirImagem(arquivo, `"${arquivo.name}" não abriu como imagem. Mande em PNG ou JPG.`);
  const tipo = tipoDoRecibo(new Uint8Array(await arquivo.slice(0, 16).arrayBuffer()));
  if (tipo && Math.max(img.width, img.height) <= LADO_DA_IMAGEM && arquivo.size <= BYTES_DA_IMAGEM) return arquivo;
  if (tipo !== 'image/jpeg') {
    const png = await redesenhar(img, LADO_DA_IMAGEM, 'image/png');
    if (png.size <= BYTES_DA_IMAGEM) return png;
  }
  return redesenhar(img, LADO_DA_IMAGEM, 'image/jpeg');
}

/** Um arquivo do recibo pronto para subir. */
export type ReciboPronto = { fileName: string; conteudo: string; bytes: number; tipo: string };

/**
 * Confere o tipo, reduz a foto, confere o tamanho e lê. O erro já vem com a frase para a pessoa
 * (as mesmas regras do servidor, em `@gestor/shared/recibo.ts`).
 */
export async function prepararRecibo(arquivo: File): Promise<ReciboPronto> {
  // o tipo de verdade, pelos primeiros bytes (como o servidor confere): o ".pdf" que não é PDF já
  // avisa aqui, e não depois de a movimentação ser gravada. O arquivo vazio fica com o tipo
  // declarado, para o aviso ser "está vazio".
  const inicio = new Uint8Array(await arquivo.slice(0, 16).arrayBuffer());
  const tipo = tipoDoRecibo(inicio) ?? (arquivo.size > 0 ? '' : tipoDeclaradoDoRecibo({ nome: arquivo.name, tipo: arquivo.type }));
  const foto = tipo.startsWith('image/');
  // a foto grande ainda vai ser reduzida: o tamanho dela só conta depois
  const antes = problemaDoRecibo({ nome: arquivo.name, tipo, bytes: foto ? Math.min(arquivo.size, 1) : arquivo.size });
  if (antes) throw new Error(antes);
  const corpo = foto ? await reduzirFoto(arquivo, RECIBO.ladoMaximoDaFoto) : arquivo;
  const tipoFinal = corpo === arquivo ? tipo : corpo.type;
  const problema = problemaDoRecibo({ nome: arquivo.name, tipo: tipoFinal, bytes: corpo.size });
  if (problema) throw new Error(problema);
  // a foto reduzida virou JPG: o nome acompanha
  const fileName = corpo === arquivo ? arquivo.name : `${arquivo.name.replace(/\.[^.]+$/, '') || 'recibo'}.jpg`;
  return { fileName, conteudo: await lerComoDataUrl(corpo), bytes: corpo.size, tipo: tipoFinal };
}
