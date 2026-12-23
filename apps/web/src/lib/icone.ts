/**
 * O ícone de um produto no portal (2.6.4): prepara no navegador a imagem que a pessoa escolheu, para ela ficar bem no azulejo do
 * portal qualquer que seja o arquivo — o símbolo solto, a logo com sobra em volta, o JPG de fundo branco, o SVG. Sai sempre um PNG
 * quadrado de 256 px; o arquivo original não vai para o servidor.
 */

/** O lado do PNG que sai daqui (o azulejo tem 40 px; numa tela de alta definição, 80 ou 120). */
export const LADO_DO_ICONE = 256;
/** A folga em volta do símbolo solto; a imagem que já é um quadrado cheio vai até a borda. */
const FOLGA = 0.12;
/** Daqui para baixo, o ponto é transparente (a borda suavizada do desenho fica acima disso). */
const TRANSPARENTE = 24;
const QUASE_BRANCO = 245;
/** Quanto do retângulo do desenho está pintado para ele ser um quadrado cheio (o de cantos arredondados passa; um símbolo, não). */
const CHEIO = 0.9;
/** O brilho médio (0 a 255) de um símbolo claro demais para o fundo branco do azulejo. */
const CLARO = 200;

export type Desenho = { x: number; y: number; largura: number; altura: number; cheio: boolean; claro: boolean };

/**
 * Onde está o desenho na imagem, sem a sobra em volta: a transparente e, na imagem sem transparência nenhuma e de cantos brancos (o
 * JPG), a branca. Nulo: não há desenho (tudo transparente, ou tudo branco).
 */
export function acharDesenho(px: Uint8ClampedArray, largura: number, altura: number): Desenho | null {
  const branco = (i: number) => px[i]! >= QUASE_BRANCO && px[i + 1]! >= QUASE_BRANCO && px[i + 2]! >= QUASE_BRANCO;
  const total = largura * altura * 4;
  let semTransparencia = true;
  for (let i = 3; i < total && semTransparencia; i += 4) semTransparencia = px[i]! > 250;
  const fundoBranco = semTransparencia && [0, largura - 1, (altura - 1) * largura, altura * largura - 1].every((p) => branco(p * 4));
  const ehDesenho = (i: number) => (fundoBranco ? !branco(i) : px[i + 3]! > TRANSPARENTE);

  let x0 = largura, y0 = altura, x1 = -1, y1 = -1, pintados = 0, brilho = 0;
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = (y * largura + x) * 4;
      if (!ehDesenho(i)) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      pintados++;
      brilho += 0.2126 * px[i]! + 0.7152 * px[i + 1]! + 0.0722 * px[i + 2]!;
    }
  }
  if (!pintados) return null;
  const d = { x: x0, y: y0, largura: x1 - x0 + 1, altura: y1 - y0 + 1 };
  const cheio = pintados / (d.largura * d.altura) >= CHEIO;
  return { ...d, cheio, claro: !cheio && !fundoBranco && brilho / pintados > CLARO };
}

/** Onde o desenho entra no quadrado: no meio, sem esticar, com a folga quando é um símbolo solto. */
export function encaixar(d: Pick<Desenho, 'largura' | 'altura' | 'cheio'>): { x: number; y: number; largura: number; altura: number } {
  const folga = d.cheio ? 0 : Math.round(LADO_DO_ICONE * FOLGA);
  const espaco = LADO_DO_ICONE - 2 * folga;
  const escala = Math.min(espaco / d.largura, espaco / d.altura);
  const largura = Math.max(1, Math.round(d.largura * escala));
  const altura = Math.max(1, Math.round(d.altura * escala));
  return { x: Math.round((LADO_DO_ICONE - largura) / 2), y: Math.round((LADO_DO_ICONE - altura) / 2), largura, altura };
}

// ---------- no navegador ----------

/** O maior lado da imagem na hora de procurar o desenho: sobra detalhe para o ícone e a conta é rápida. */
const LADO_DE_TRABALHO = 1024;

function tela(largura: number, altura: number) {
  const canvas = document.createElement('canvas');
  canvas.width = largura; canvas.height = altura;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Não foi possível preparar a imagem neste navegador.');
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

/** A imagem escolhida, pronta para o portal (PNG de 256 px, embutido). O símbolo claro ganha a cor do produto de fundo. */
export async function prepararIcone(arquivo: File, corDoProduto: string): Promise<string> {
  if (!arquivo.type.startsWith('image/')) throw new Error('Escolha uma imagem (PNG, JPG, WEBP ou SVG).');
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falhou) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => falhou(new Error('Não foi possível ler esta imagem. Tente outra.'));
      i.src = url;
    });
    // o SVG não tem tamanho certo (às vezes nem diz um): desenha grande, para não perder o traço
    const svg = arquivo.type === 'image/svg+xml';
    const w = img.naturalWidth || LADO_DE_TRABALHO, h = img.naturalHeight || LADO_DE_TRABALHO;
    const escala = svg ? LADO_DE_TRABALHO / Math.max(w, h) : Math.min(1, LADO_DE_TRABALHO / Math.max(w, h));
    const largura = Math.max(1, Math.round(w * escala)), altura = Math.max(1, Math.round(h * escala));
    const original = tela(largura, altura);
    original.ctx.drawImage(img, 0, 0, largura, altura);
    const d = acharDesenho(original.ctx.getImageData(0, 0, largura, altura).data, largura, altura);
    if (!d) throw new Error('Esta imagem está em branco. Escolha outra.');
    const pronto = tela(LADO_DO_ICONE, LADO_DO_ICONE);
    if (d.claro) { pronto.ctx.fillStyle = corDoProduto; pronto.ctx.fillRect(0, 0, LADO_DO_ICONE, LADO_DO_ICONE); }
    const onde = encaixar(d);
    pronto.ctx.drawImage(original.canvas, d.x, d.y, d.largura, d.altura, onde.x, onde.y, onde.largura, onde.altura);
    return pronto.canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
