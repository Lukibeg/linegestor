/**
 * As contas do ícone de um produto no portal (2.6.4): qualquer imagem que a pessoa escolha vira um quadrado que fica bem no
 * azulejo — sem a sobra transparente em volta, com uma folga quando é só o símbolo, e legível quando o símbolo é branco.
 */
import { describe, expect, it } from 'vitest';
import { acharDesenho, encaixar, LADO_DO_ICONE } from './icone.js';

type Cor = [number, number, number, number];
const NADA: Cor = [0, 0, 0, 0];
/** Uma imagem de mentira: cada ponto pela função. */
const imagem = (largura: number, altura: number, ponto: (x: number, y: number) => Cor) => {
  const px = new Uint8ClampedArray(largura * altura * 4);
  for (let y = 0; y < altura; y++) for (let x = 0; x < largura; x++) px.set(ponto(x, y), (y * largura + x) * 4);
  return px;
};
const AZUL: Cor = [36, 87, 214, 255];
const BRANCO: Cor = [255, 255, 255, 255];

describe('o desenho dentro da imagem', () => {
  it('sem a sobra transparente em volta', () => {
    const px = imagem(40, 30, (x, y) => (x >= 10 && x < 20 && y >= 5 && y < 25 ? AZUL : NADA));
    expect(acharDesenho(px, 40, 30)).toEqual({ x: 10, y: 5, largura: 10, altura: 20, cheio: true, claro: false });
  });
  it('a imagem sem transparência, e a de cantos arredondados, enchem o quadrado; o símbolo vazado, não', () => {
    expect(acharDesenho(imagem(20, 20, () => AZUL), 20, 20)).toMatchObject({ largura: 20, altura: 20, cheio: true });
    const cantos = imagem(20, 20, (x, y) => ((x < 2 || x > 17) && (y < 2 || y > 17) ? NADA : AZUL));
    expect(acharDesenho(cantos, 20, 20)).toMatchObject({ largura: 20, altura: 20, cheio: true });
    const moldura = imagem(20, 20, (x, y) => (x < 2 || x > 17 || y < 2 || y > 17 ? AZUL : NADA));
    expect(acharDesenho(moldura, 20, 20)).toMatchObject({ cheio: false });
  });
  it('o símbolo branco é claro (some no fundo branco); o azul, não; a imagem vazia não tem desenho', () => {
    expect(acharDesenho(imagem(20, 20, (x, y) => (x < 2 || y < 2 || x > 17 ? BRANCO : NADA)), 20, 20)).toMatchObject({ claro: true, cheio: false });
    expect(acharDesenho(imagem(20, 20, (x) => (x < 4 ? AZUL : NADA)), 20, 20)).toMatchObject({ claro: false });
    expect(acharDesenho(imagem(8, 8, () => NADA), 8, 8)).toBeNull();
  });
});

describe('a imagem sem transparência, com o símbolo num fundo branco (o JPG)', () => {
  it('o branco em volta também é sobra: fica só o símbolo', () => {
    const px = imagem(60, 40, (x, y) => ((x >= 20 && x < 40 && y >= 10 && y < 30) && (x < 23 || y < 13) ? AZUL : BRANCO));
    expect(acharDesenho(px, 60, 40)).toEqual({ x: 20, y: 10, largura: 20, altura: 20, cheio: false, claro: false });
  });
  it('toda branca, não tem desenho; com a cor até a borda, fica inteira', () => {
    expect(acharDesenho(imagem(10, 10, () => BRANCO), 10, 10)).toBeNull();
    const comBrancoNoMeio = imagem(20, 20, (x, y) => (x >= 6 && x < 14 && y >= 6 && y < 14 ? BRANCO : AZUL));
    expect(acharDesenho(comBrancoNoMeio, 20, 20)).toMatchObject({ x: 0, y: 0, largura: 20, altura: 20, cheio: true });
  });
});

describe('o encaixe no quadrado', () => {
  it('cheio, vai até a borda; vazado, ganha uma folga; sempre no meio e sem esticar', () => {
    expect(encaixar({ largura: 100, altura: 100, cheio: true })).toEqual({ x: 0, y: 0, largura: LADO_DO_ICONE, altura: LADO_DO_ICONE });
    const folga = encaixar({ largura: 100, altura: 100, cheio: false });
    expect(folga.x).toBeGreaterThan(20);
    expect(folga).toMatchObject({ y: folga.x, largura: LADO_DO_ICONE - 2 * folga.x, altura: LADO_DO_ICONE - 2 * folga.x });
    const larga = encaixar({ largura: 200, altura: 50, cheio: true });
    expect(larga).toEqual({ x: 0, y: 96, largura: 256, altura: 64 });
  });
});
