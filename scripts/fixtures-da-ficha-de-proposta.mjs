/**
 * As respostas da FICHA DE PROPOSTA de hoje (docs/propostas/ficha_proposta.html, o artefato do claude.ai) para uma lista de
 * fichas preenchidas: o JSON que ela manda ao gerador, o que falta, os avisos, o resumo e o e-mail. Os testes das Propostas
 * (packages/shared/src/propostas.test.ts) conferem que o Gestão monta igual (o pedido: "o JSON que a página monta é igual ao
 * que a ficha monta para os mesmos campos"; "o e-mail sem observações sai igual ao da ficha").
 *
 *   node scripts/fixtures-da-ficha-de-proposta.mjs     (escreve packages/shared/src/propostas.ficha.json)
 *
 * O código da ficha roda aqui como está (as funções `build`, `montarEmail` e as que elas usam), sem a tela.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(raiz, 'docs/propostas/ficha_proposta.html'), 'utf8');
const js = html.slice(html.indexOf('<script>\n(function(){') + 8, html.lastIndexOf('</script>'));
const trecho = (de, ate) => { const i = js.indexOf(de), j = js.indexOf(ate, i); if (i < 0 || j < 0) throw new Error(`não achei ${de}`); return js.slice(i, j); };
const codigo = [
  trecho('function esc(s)', 'function migrarMens()'),
  trecho('/* mesma leitura de valores do gerar_proposta.py */', 'function val(v)'),
  trecho('var CLIENTES_INGLINE', '/* o e-mail só é montado no clique'),
  trecho('function promptObs(obs,html)', '/* só as marcas simples do modelo'),
].join('\n');
const ficha = new Function('S', `${codigo}\nreturn { novo, build, montarEmail, promptObs };`);

const base = ficha(null).novo();
const mesclar = (a, b) => { const o = structuredClone(a); for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? mesclar(o[k] ?? {}, v) : v; return o; };
const geral = { numero: 'EXE.001', cliente: 'Clínica Exemplo', razao: 'CLÍNICA EXEMPLO LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua Exemplo, 123, Centro, Salvador - BA, CEP 40000-000',
  email_com: 'contato@exemplo.com.br', email_fin: 'financeiro@exemplo.com.br', data: '2026-12-10' };
const email = { contato: 'Bárbara', saudacao: 'boa tarde' };

const CASOS = {
  // os 7 exemplos do pacote, como a ficha os preenche
  'exemplo 1 completo': { geral, prod: { pbx: true, chat: true, vn: true }, pbx: { ramais: '170', agentes: '12', servidores: '1', comodato: true, cheio: '2.690,00' },
    chat: { licencas: '12', canais: '1', cheio: '860,40' }, vn: { canais: '30', ddr: '100', cheio: '890,00' }, ativ: { cheio: '6.000,00', final: '5.000,00', parcelas: '2' }, email },
  'exemplo 2 LinePBX com comodato': { geral: { ...geral, numero: 'EXE.002', cliente: 'Escritório Exemplo', razao: 'ESCRITÓRIO EXEMPLO LTDA' }, prod: { pbx: true }, pbx: { ramais: '25', agentes: '0', servidores: '1', comodato: true, eq_tel: '20', eq_head: '5', cheio: '750,00' },
    ativ: { cheio: '2.500,00' }, email },
  'exemplo 3 só LineChat': { geral: { ...geral, numero: 'EXE.003', cliente: 'Loja Exemplo', razao: 'LOJA EXEMPLO LTDA' }, prod: { chat: true }, chat: { licencas: '5', canais: '3', cheio: '420,00' },
    ativ: { cheio: '1.500,00', final: '1.200,00', parcelas: '3' }, email },
  'exemplo 4 sem comodato': { geral: { ...geral, numero: 'EXE.004', cliente: 'Indústria Exemplo', razao: 'INDÚSTRIA EXEMPLO LTDA' }, prod: { pbx: true, vn: true }, pbx: { ramais: '60', agentes: '8', servidores: '1', comodato: false, cheio: '1.480,00' },
    vn: { canais: '10', cheio: '390,00' }, ativ: { cheio: '4.000,00', final: '4.000,00', parcelas: '1' }, email },
  'exemplo 5 VoiceNet com documentos': { geral: { ...geral, numero: 'EXE.005', cliente: 'Clínica Exemplo 5', razao: 'CLÍNICA EXEMPLO 5 LTDA' }, prod: { pbx: true, vn: true },
    pbx: { ramais: '40', agentes: '7', servidores: '1', cheio: '1.200,00' }, vn: { canais: '30', ddr: '100', cheio: '900,00', valor: '749,90', docs: true, numero: 'BA-EXE.005', operadora: 'Algar Telecom', ativ_cheio: '1.500,00', isento: true },
    ativ: { cheio: '3.000,00' }, email },
  'exemplo 6 ativação isenta': { geral: { ...geral, numero: 'EXE.006', cliente: 'Clínica Exemplo 6', razao: 'CLÍNICA EXEMPLO 6 LTDA' }, prod: { pbx: true, chat: true }, pbx: { ramais: '40', agentes: '7', servidores: '1', cheio: '1.200,00' },
    chat: { licencas: '10', canais: '1', cheio: '717,00' }, ativ: { cheio: '3.000,00', isento: true }, email },
  'exemplo 7 desconto na mensalidade': { geral: { ...geral, numero: 'EXE.007', cliente: 'Clínica Exemplo 7', razao: 'CLÍNICA EXEMPLO 7 LTDA' }, prod: { pbx: true, chat: true, vn: true },
    pbx: { ramais: '170', agentes: '12', servidores: '1', eq_tel: '150', eq_head: '20', eq_gw: '2', cheio: '3.100,00', valor: '2.690,00' },
    chat: { licencas: '12', canais: '1', cheio: '990,00', valor: '860,40' }, vn: { canais: '30', ddr: '100', cheio: '890,00' }, ativ: { cheio: '6.000,00', final: '5.000,00', parcelas: '2' }, email },
  // o que falta e os avisos
  'vazia': {},
  'só o SIP Trunk, sem os documentos': { geral, prod: { vn: true }, vn: { canais: '10', cheio: '390' } },
  'só o SIP Trunk, com os documentos e sem nada': { geral, prod: { vn: true }, vn: { docs: true } },
  'só a VoiceNet, com os documentos': { geral, prod: { vn: true }, vn: { canais: '30', ddr: '100', cheio: '900', valor: '749,90', docs: true, operadora: 'Claro', ativ_cheio: '1.500,00', ativ_final: '1.000', parcelas: '2' }, email },
  'sem CNPJ e sem nome curto': { geral: { ...geral, cnpj: '', cliente: '' }, prod: { chat: true }, chat: { licencas: '3', cheio: '300' }, ativ: { cheio: '1000' } },
  'CNPJ que não confere e e-mails incompletos': { geral: { ...geral, cnpj: '11.222.333/0001-00', email_com: 'contato@', email_fin: 'fin' }, prod: { chat: true }, chat: { licencas: '3', cheio: '300' }, ativ: { cheio: '1000' } },
  'CNPJ alfanumérico': { geral: { ...geral, cnpj: '12.ABC.345/01DE-35' }, prod: { chat: true }, chat: { licencas: '3', cheio: '300' }, ativ: { cheio: '1000' } },
  'sem e-mail de comunicações': { geral: { ...geral, email_com: '', email_fin: '' }, prod: { pbx: true }, pbx: { ramais: '10', cheio: '500' }, ativ: { cheio: '1000' } },
  'valor com milhar e valor não reconhecido': { geral, prod: { pbx: true, chat: true }, pbx: { ramais: '10', cheio: '1.673' }, chat: { licencas: '2', cheio: 'mil reais' }, ativ: { cheio: 'R$ 2.500,00' } },
  'desconto maior que o cheio e desconto zero': { geral, prod: { pbx: true, chat: true }, pbx: { ramais: '10', cheio: '500', valor: '600' }, chat: { licencas: '2', cheio: '300', valor: '0' }, ativ: { cheio: '1000', final: '0' } },
  'ativação com o desconto maior que o cheio': { geral, prod: { pbx: true }, pbx: { ramais: '10', cheio: '500' }, ativ: { cheio: '1000', final: '1500', parcelas: '3' } },
  'ativação ISENTO escrito no desconto': { geral, prod: { pbx: true }, pbx: { ramais: '10', cheio: '500', servidores: '0' }, ativ: { cheio: '1000', final: 'isento', parcelas: '4' } },
  'comodato marcado sem quantidades e licenças zeradas': { geral, prod: { pbx: true, chat: true }, pbx: { ramais: '0', agentes: '', servidores: '', comodato: true, cheio: '500' }, chat: { licencas: '', canais: '', cheio: '300' }, ativ: { cheio: '0' } },
  'VoiceNet com documentos e as duas ativações cobradas': { geral, prod: { pbx: true, vn: true }, pbx: { ramais: '10', cheio: '500' },
    vn: { canais: '10', ddr: '0', cheio: '400', docs: true, operadora: '', ativ_cheio: 'ISENTO', ativ_final: '200', parcelas: '2' }, ativ: { cheio: '1000' } },
  'VoiceNet com o valor cheio da ativação vazio': { geral, prod: { chat: true, vn: true }, chat: { licencas: '2', cheio: '300' }, vn: { canais: '10', ddr: '20', cheio: '400', docs: true, operadora: 'Oi' }, ativ: { cheio: '1000' } },
  // o e-mail: os tópicos
  'e-mail sem a visita, com o ERP e sem o desconto': { ...structuredClone({}), geral, prod: { pbx: true, chat: true }, pbx: { ramais: '1', agentes: '1', cheio: '500', valor: '450', eq_tel: '1', eq_head: '1', eq_gw: '1' },
    chat: { licencas: '1', canais: '1', cheio: '300' }, ativ: { cheio: '1000', isento: true }, email: { contato: '', saudacao: 'boa noite', erp: 'Tasy', topicos: { visita: false, erp: true, desconto: false } } },
  'e-mail com o ERP sem LineChat e sem nome do ERP': { geral: { ...geral, numero: '', cliente: '', razao: '' }, prod: { pbx: true }, pbx: { ramais: '30', cheio: '900', comodato: false },
    ativ: { cheio: '1000', final: '800' }, email: { contato: 'Ana', topicos: { erp: true, implantacao: false, suporte: false, multa: false, clientes: false } } },
  'e-mail com o desconto e a VoiceNet isenta': { geral, prod: { pbx: true, chat: true, vn: true }, pbx: { ramais: '10', cheio: '500', valor: '400' },
    chat: { licencas: '2', cheio: '300', valor: '250' }, vn: { canais: '10', ddr: '50', cheio: '400', valor: '350', docs: true, numero: 'BA-EXE.009', operadora: 'Vivo', ativ_cheio: '800', isento: true },
    ativ: { cheio: '2000', isento: true }, email: { contato: 'Carlos', saudacao: 'bom dia' } },
};

const saida = {};
for (const [nome, parte] of Object.entries(CASOS)) {
  const S = mesclar(base, parte);
  const f = ficha(S);
  const B = f.build();
  const e = f.montarEmail(B);
  saida[nome] = { ficha: S, dados: B.o, faltas: B.F, avisos: B.A, resumo: B.R, email: e };
}
saida['pedido das observações'] = { obs: 'dizer que a visita técnica fica para segunda', html: '<p style="margin:0 0 12px">Olá</p>', pedido: ficha(null).promptObs('dizer que a visita técnica fica para segunda', '<p style="margin:0 0 12px">Olá</p>') };
writeFileSync(join(raiz, 'packages/shared/src/propostas.ficha.json'), `${JSON.stringify(saida, null, 1)}\n`);
console.log(`${Object.keys(saida).length} casos`);
