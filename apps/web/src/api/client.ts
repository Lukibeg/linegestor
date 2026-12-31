/**
 * Como a interface fala com o servidor de verdade.
 * Todas as chamadas passam por `http()`: manda o cookie de sessão, converte a resposta, e transforma
 * qualquer erro numa `ApiError` com a mensagem em português que o servidor devolveu.
 */
import { ApiError } from './types.js';
import { API_BASE as BASE } from './base.js';
import type { Api } from './index.js';

/**
 * Quanto uma leitura (GET) espera a resposta antes de desistir (2.1.3). O Luan, 27/10: "do nada o gestão fica lento
 * mesmo com a internet boa, ele fica carregando e n vai" — no Edge dele, a conexão com o servidor ficava presa (o
 * "Flush socket pools" destravou na hora), e o fetch sem prazo deixava a tela em "Carregando…" para sempre, sem erro.
 * Com o prazo, a leitura presa vira um erro na tela (e o react-query tenta de novo uma vez). O servidor responde
 * em milissegundos (o Server-Timing): 30 s é folga de sobra. Gravar (POST, PUT…) e baixar arquivo não têm prazo — um
 * gravar que desiste no meio pode ter gravado do mesmo jeito. Com AbortController e setTimeout, e não com o
 * AbortSignal.timeout, que o Safari dos iPhones antes do iOS 16 não tem.
 */
const PRAZO_DA_LEITURA_MS = 30_000;

async function http<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
  const leitura = method === 'GET' && !raw;
  const parar = leitura ? new AbortController() : null;
  // o prazo vale até o corpo chegar inteiro (a resposta pode prender no meio, depois do cabeçalho)
  const prazo = parar ? setTimeout(() => parar.abort(), PRAZO_DA_LEITURA_MS) : undefined;
  try {
    const res = await fetch(BASE + path, {
      method, credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: parar?.signal,
    });
    if (!res.ok) {
      let msg = `Erro ${res.status}`; let details = null;
      try { const j = await res.json(); msg = j.error ?? msg; details = j.details ?? null; } catch { /* sem corpo */ }
      throw new ApiError(res.status, msg, details);
    }
    if (raw) return res as unknown as T;
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } catch (erro) {
    if (parar?.signal.aborted) throw new ApiError(0, 'O servidor não respondeu em 30 segundos. Confira a internet e tente de novo (no navegador, F5).');
    throw erro;
  } finally {
    clearTimeout(prazo);
  }
}

/**
 * Sobe um arquivo com a barra de progresso (o vídeo pode ter centenas de MB: o fetch não conta
 * quanto já foi). Mesmo jeito de erro do `http()`.
 */
function subirArquivo<T>(path: string, arquivo: File, progresso?: (p: number) => void): Promise<T> {
  return new Promise<T>((ok, falhou) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', BASE + path);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) progresso?.(e.loaded / e.total); };
    xhr.onload = () => {
      let corpo: any = null;
      try { corpo = JSON.parse(xhr.responseText); } catch { /* sem corpo */ }
      if (xhr.status >= 200 && xhr.status < 300) ok(corpo as T);
      else falhou(new ApiError(xhr.status, corpo?.error ?? `Erro ${xhr.status}`, corpo?.details ?? null));
    };
    xhr.onerror = () => falhou(new ApiError(0, 'A conexão caiu no meio do envio. Tente de novo.'));
    const form = new FormData();
    form.append('arquivo', arquivo, arquivo.name);
    xhr.send(form);
  });
}

const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    if (Array.isArray(v)) v.forEach((x) => p.append(k, String(x)));
    else p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const realApi: Api = {
  auth: {
    me: () => http('GET', '/auth/me'),
    login: (email, password, embutido) => http('POST', '/auth/login', embutido ? { email, password, embutido: true } : { email, password }),
    loginCode: (code) => http('POST', '/auth/login/code', { code }),
    logout: () => http('POST', '/auth/logout'),
    changePassword: (currentPassword, newPassword) => http('POST', '/auth/change-password', { currentPassword, newPassword }),
    twoFactorSetup: () => http('POST', '/auth/two-factor/setup'),
    twoFactorEnable: (code) => http('POST', '/auth/two-factor/enable', { code }),
    twoFactorDisable: (password) => http('POST', '/auth/two-factor/disable', { password }),
    updateMe: (d) => http('PATCH', '/auth/me', d),
  },
  dashboard: { summary: () => http('GET', '/dashboard'), search: (q) => http('GET', `/dashboard/search${qs({ q })}`) },
  clients: {
    list: (q) => http('GET', `/clients${qs(q)}`),
    options: (q) => http('GET', `/clients/options${qs(q ?? {})}`),
    get: (id) => http('GET', `/clients/${id}`),
    projetos: (id) => http('GET', `/clients/${id}/projetos`),
    create: (d) => http('POST', '/clients', d),
    update: (id, d) => http('PATCH', `/clients/${id}`, d),
    remove: (id) => http('DELETE', `/clients/${id}`),
    upsertSubscription: (id, d) => http('PUT', `/clients/${id}/subscriptions`, d),
    endSubscription: (id, code) => http('DELETE', `/clients/${id}/subscriptions/${code}`),
    upsertModule: (id, d) => http('PUT', `/clients/${id}/modules`, d),
    saveLogo: (id, dataUrl) => http('PUT', `/clients/${id}/logo`, { dataUrl }),
    removeLogo: (id) => http('DELETE', `/clients/${id}/logo`),
    endModule: (id, productCode, moduleCode) => http('DELETE', `/clients/${id}/modules/${productCode}/${moduleCode}`),
    dids: (id, incluirCancelados) => http('GET', `/clients/${id}/dids${incluirCancelados ? '?includeCancelled=true' : ''}`),
    devices: (id) => http('GET', `/clients/${id}/devices`),
    history: (id) => http('GET', `/clients/${id}/history`),
    units: (id) => http('GET', `/clients/${id}/units`),
    contatos: (id) => http('GET', `/clients/${id}/contatos`),
    cargos: () => http('GET', '/clients/cargos'),
    salvarContato: (id, contatoId, d) => (contatoId ? http('PUT', `/clients/${id}/contatos/${contatoId}`, d) : http('POST', `/clients/${id}/contatos`, d)),
    createUnit: (id, d) => http('POST', `/clients/${id}/units`, d),
    updateUnit: (id, unitId, d) => http('PATCH', `/clients/${id}/units/${unitId}`, d),
    removeUnit: (id, unitId) => http('DELETE', `/clients/${id}/units/${unitId}`),
    tornarPadrao: (id, unitId) => http('POST', `/clients/${id}/units/${unitId}/padrao`, {}),
    saveDeviceLogin: (id, d) => http('PUT', `/clients/${id}/device-logins`, d),
    removeDeviceLogin: (id, loginId) => http('DELETE', `/clients/${id}/device-logins/${loginId}`),
    saveNetwork: (id, d) => http('PUT', `/clients/${id}/network`, d),
  },
  secrets: { reveal: (id) => http('POST', `/secrets/${id}/reveal`, {}) },
  circuits: {
    list: (q) => http('GET', `/circuits${qs(q)}`),
    summary: (q) => http('GET', `/circuits/summary${qs(q ?? {})}`),
    options: (incluirCancelados) => http('GET', `/circuits/options${incluirCancelados ? '?includeCancelled=true' : ''}`),
    owners: (includeThirdParty, includeCancelled) => http('GET', `/circuits/owners${qs({ includeThirdParty: includeThirdParty ? 'true' : undefined, includeCancelled: includeCancelled ? 'true' : undefined })}`),
    get: (id) => http('GET', `/circuits/${id}`),
    create: (d) => http('POST', '/circuits', d),
    update: (id, d) => http('PATCH', `/circuits/${id}`, d),
    remove: (id) => http('DELETE', `/circuits/${id}`),
    createRange: (id, d) => http('POST', `/circuits/${id}/dids/range`, d),
    cancelar: (id, d) => http('POST', `/circuits/${id}/cancelar`, d),
    reativar: (id) => http('POST', `/circuits/${id}/reativar`, {}),
    movimentacoes: (q) => http('GET', `/circuits/movimentacoes${qs(q)}`),
  },
  dids: {
    list: (q) => http('GET', `/dids${qs(q)}`),
    ids: (q) => http('GET', `/dids/ids${qs(q)}`),
    createRange: (d) => http('POST', '/dids/range', d),
    update: (id, d) => http('PATCH', `/dids/${id}`, d),
    bulk: (ids, set) => http('POST', '/dids/bulk', { ids, set }),
    bulkDelete: (ids) => http('POST', '/dids/bulk-delete', { ids }),
  },
  inventory: {
    summary: (q) => http('GET', `/inventory/summary${qs(q ?? {})}`),
    models: (q) => http('GET', `/inventory/models${qs(q ?? {})}`),
    createModel: (d) => http('POST', '/inventory/models', d),
    updateModel: (id, d) => http('PATCH', `/inventory/models/${id}`, d),
    removeModel: (id) => http('DELETE', `/inventory/models/${id}`),
    saveModelImage: (id, dataUrl) => http('PUT', `/inventory/models/${id}/image`, { dataUrl }),
    removeModelImage: (id) => http('DELETE', `/inventory/models/${id}/image`),
    devices: (q) => http('GET', `/inventory/devices${qs(q)}`),
    device: (id) => http('GET', `/inventory/devices/${id}`),
    createDevice: (d) => http('POST', '/inventory/devices', d),
    createDevices: (d) => http('POST', '/inventory/devices/bulk', d),
    updateDevice: (id, d) => http('PATCH', `/inventory/devices/${id}`, d),
    removeDevice: (id) => http('DELETE', `/inventory/devices/${id}`),
    movements: (q) => http('GET', `/inventory/movements${qs(q)}`),
    move: (d) => http('POST', '/inventory/movements', d),
    anexarRecibo: (movementId, d) => http('POST', `/inventory/movements/${movementId}/recibos`, d),
    tirarRecibo: (id) => http('DELETE', `/inventory/recibos/${id}`),
    units: (clientId) => http('GET', `/inventory/units${qs({ clientId })}`),
    relatorios: () => http('GET', '/inventory/relatorios'),
  },
  settings: {
    backup: () => http('GET', '/settings/backup'),
    saveBackup: (d) => http('PUT', '/settings/backup', d),
    testBackup: () => http('POST', '/settings/backup/test'),
    alerts: () => http('GET', '/settings/alerts'),
    saveAlerts: (d) => http('PUT', '/settings/alerts', d),
    testAlerts: () => http('POST', '/settings/alerts/test'),
    linechat: () => http('GET', '/settings/linechat'),
    saveLinechat: (d) => http('PUT', '/settings/linechat', d),
    testLinechat: () => http('POST', '/settings/linechat/test'),
    paineisLinechat: () => http('GET', '/settings/linechat/paineis'),
    syncLinechat: (completa) => http('POST', '/settings/linechat/sync', { completa }),
  },
  data: {
    preview: (d) => http('POST', '/data/import/preview', d),
    apply: (d) => http('POST', '/data/import/apply', d),
    exportUrl: (entity) => `${BASE}/data/export/${entity}`,
    exportWithSecrets: async (entity, password) => {
      const res = await http<Response>('POST', `/data/export/${entity}/with-secrets`, { password }, true);
      return { blob: await res.blob(), zipPassword: res.headers.get('X-Zip-Password') ?? '', filename: (res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]) ?? `${entity}.zip` };
    },
  },
  novidades: {
    pendente: () => http('GET', '/release-notes/pending'),
    lista: () => http('GET', '/release-notes'),
    marcarLida: (id, assistiu) => http('POST', `/release-notes/${id}/read`, assistiu ? { assistiu: true } : undefined),
    leituras: (id) => http('GET', `/release-notes/${id}/reads`),
    subirVideo: (arquivo, progresso) => subirArquivo('/release-notes/videos', arquivo, progresso),
    criar: (d) => http('POST', '/release-notes', d),
    atualizar: (id, d) => http('PATCH', `/release-notes/${id}`, d),
    publicar: (id, publicar) => http('POST', `/release-notes/${id}/publish`, { publicar }),
    remover: (id) => http('DELETE', `/release-notes/${id}`),
  },
  chamados: {
    opcoes: () => http('GET', '/chamados/opcoes'),
    resumo: (q) => http('GET', `/chamados/resumo${qs(q)}`),
    lista: (q) => http('GET', `/chamados/lista${qs(q)}`),
    painel: () => http('GET', '/chamados/painel'),
    salvarPainel: (p) => http('PUT', '/chamados/painel', { versao: 2, ...p }),
    relatorios: (q) => http('GET', `/chamados/relatorios${qs(q)}`),
    pecaRelatorio: (q) => http('GET', `/chamados/relatorios/chamados${qs(q)}`),
    ajustesRelatorios: () => http('GET', '/chamados/relatorios/ajustes'),
    salvarAjustesRelatorios: (a) => http('PUT', '/chamados/relatorios/ajustes', a),
    raioX: (id, q) => http('GET', `/chamados/relatorios/cliente/${encodeURIComponent(id)}${qs(q)}`),
    arrumacaoRelatorios: () => http('GET', '/chamados/relatorios/arrumacao'),
    salvarArrumacaoRelatorios: (a) => http('PUT', '/chamados/relatorios/arrumacao', a),
  },
  envio: {
    ajustes: () => http('GET', '/envio/ajustes'),
    salvarAjustes: (a) => http('PUT', '/envio/ajustes', a),
    marcados: (origem) => http('GET', `/envio/marcados${qs({ origem })}`),
    salvarMarcados: (m, origem) => http('PUT', `/envio/marcados${qs({ origem })}`, m),
    pacote: (q) => http('GET', `/envio/pacote${qs(q)}`),
    enviar: (envio, destinatarioId) => http('POST', '/envio/enviar', { envio, destinatarioId }),
    testar: (envio, destinatarioId) => http('POST', '/envio/testar', { envio, destinatarioId }),
    pdfUrl: (envio) => `${BASE}/envio/pdf${qs({ envio })}`,
    historicoPdfUrl: (id) => `${BASE}/envio/historico/${encodeURIComponent(id)}/pdf`,
  },
  projetos: {
    lista: (q) => http('GET', `/projects${qs(q ?? {})}`),
    get: (id) => http('GET', `/projects/${id}`),
    pessoas: () => http('GET', '/projects/pessoas'),
    criar: (d) => http('POST', '/projects', d),
    atualizar: (id, d) => http('PATCH', `/projects/${id}`, d),
    remover: (id) => http('DELETE', `/projects/${id}`),
    addClientes: (id, clientIds, assigneeId) => http('POST', `/projects/${id}/clientes`, { clientIds, assigneeId: assigneeId ?? null }),
    removerCliente: (id, linhaId) => http('DELETE', `/projects/${id}/clientes/${linhaId}`),
    linha: (id, linhaId, d) => http('PATCH', `/projects/${id}/clientes/${linhaId}`, d),
    marcar: (id, linhaId, stepId, d) => http('POST', `/projects/${id}/clientes/${linhaId}/etapas/${stepId}`, d),
    duplicar: (id, name) => http('POST', `/projects/${id}/duplicar`, name ? { name } : {}),
    comentar: (id, body, projectClientId) => http('POST', `/projects/${id}/comentarios`, { body, projectClientId: projectClientId ?? null }),
    apagarComentario: (id, commentId) => http('DELETE', `/projects/${id}/comentarios/${commentId}`),
    anexar: (id, d) => http('POST', `/projects/${id}/anexos`, d),
    apagarAnexo: (id, anexoId) => http('DELETE', `/projects/${id}/anexos/${anexoId}`),
    anexoUrl: (anexoId) => `${BASE}/projects/anexos/${anexoId}`,
  },
  base: {
    lista: (q) => http('GET', `/base${qs(q)}`),
    opcoes: () => http('GET', '/base/opcoes'),
    get: (numero) => http('GET', `/base/${encodeURIComponent(String(numero))}`),
    criar: (d) => http('POST', '/base', d),
    atualizar: (numero, d) => http('PUT', `/base/${numero}`, d),
    remover: (numero) => http('DELETE', `/base/${numero}`),
    ligar: (numero, l) => http('POST', `/base/${numero}/ligacoes`, l),
    versoes: (numero) => http('GET', `/base/${numero}/versoes`),
    comparar: (numero, de, para) => http('GET', `/base/${numero}/comparar${qs({ de, para })}`),
    voltarVersao: (numero, versao) => http('POST', `/base/${numero}/versoes/${versao}/voltar`),
    obrigatoria: (numero, ligar) => http('POST', `/base/${numero}/obrigatoria`, { ligar }),
    marcarLida: (numero) => http('POST', `/base/${numero}/lida`),
    leituras: (numero) => http('GET', `/base/${numero}/leituras`),
    comentar: (numero, texto) => http('POST', `/base/${numero}/comentarios`, { texto }),
    apagarComentario: (numero, id) => http('DELETE', `/base/${numero}/comentarios/${id}`),
    pendentes: () => http('GET', '/base/obrigatorias'),
    ligados: (tipo, alvo) => http('GET', `/base/ligados${qs({ tipo, alvo })}`),
    paraChamados: (ids) => http('POST', '/base/para-chamados', { ids }),
    doChamado: (ref) => http('GET', `/base/do-chamado/${encodeURIComponent(ref)}`),
    ia: () => http('GET', '/base/ia'),
    perguntar: (pergunta) => http('POST', '/base/ia/perguntar', { pergunta }),
    rascunhoIa: (chamado) => http('POST', '/base/ia/rascunho', { chamado }),
    iaAjustes: () => http('GET', '/base/ia/ajustes'),
    salvarIaAjustes: (a) => http('PUT', '/base/ia/ajustes', a),
    testarIa: () => http('POST', '/base/ia/testar'),
    iaModelos: (p) => http('POST', '/base/ia/modelos', p),
  },
  portalAdmin: {
    opcoes: () => http('GET', '/portal-admin/opcoes'),
    tutoriais: (q) => http('GET', `/portal-admin/tutoriais${qs(q)}`),
    tutorial: (numero) => http('GET', `/portal-admin/tutoriais/${numero}`),
    criar: (d) => http('POST', '/portal-admin/tutoriais', d),
    atualizar: (numero, d) => http('PUT', `/portal-admin/tutoriais/${numero}`, d),
    remover: (numero) => http('DELETE', `/portal-admin/tutoriais/${numero}`),
    topicos: () => http('GET', '/portal-admin/topicos'),
    criarTopico: (d) => http('POST', '/portal-admin/topicos', d),
    renomearTopico: (id, nome) => http('PUT', `/portal-admin/topicos/${id}`, { nome }),
    ordenarTopicos: (d) => http('PUT', '/portal-admin/topicos/ordem', d),
    removerTopico: (id) => http('DELETE', `/portal-admin/topicos/${id}`),
    subir: (tipo, arquivo, progresso) => subirArquivo(`/portal-admin/arquivos?tipo=${tipo}`, arquivo, progresso),
    espaco: () => http('GET', '/portal-admin/espaco'),
    acessos: (q) => http('GET', `/portal-admin/acessos${qs(q ?? {})}`),
    acessosDoCliente: (id) => http('GET', `/portal-admin/clientes/${id}/acessos`),
    darAcesso: (id, d) => http('POST', `/portal-admin/clientes/${id}/acessos`, d),
    trocarSenhaDoAcesso: (id, senha) => http('POST', `/portal-admin/acessos/${id}/senha`, { senha }),
    verSenhaDoAcesso: (id) => http('POST', `/portal-admin/acessos/${id}/ver-senha`),
    bloquear: (id, bloquear) => http('POST', `/portal-admin/acessos/${id}/bloqueio`, { bloquear }),
    corrigirAcesso: (id, d) => http('PUT', `/portal-admin/acessos/${id}`, d),
    ajustes: () => http('GET', '/portal-admin/ajustes'),
    salvarAjustes: (d) => http('PUT', '/portal-admin/ajustes', d),
    icones: () => http('GET', '/portal-admin/icones'),
    guardarIcone: (produtoId, dataUrl) => http('PUT', `/portal-admin/produtos/${produtoId}/icone`, { dataUrl }),
    tirarIcone: (produtoId) => http('DELETE', `/portal-admin/produtos/${produtoId}/icone`),
    paineis: () => http('GET', '/portal-admin/paineis'),
    avisos: () => http('GET', '/portal-admin/avisos'),
    destinatariosDoAviso: (d) => http('POST', '/portal-admin/avisos/destinatarios', d),
    whatsappDoAviso: () => http('GET', '/portal-admin/avisos/whatsapp'),
    testarAviso: (d) => http('POST', '/portal-admin/avisos/testar', d),
    criarAviso: (d) => http('POST', '/portal-admin/avisos', d),
    atualizarAviso: (id, d) => http('PUT', `/portal-admin/avisos/${id}`, d),
    encerrarAviso: (id) => http('POST', `/portal-admin/avisos/${id}/encerrar`),
    removerAviso: (id) => http('DELETE', `/portal-admin/avisos/${id}`),
    uso: (dias) => http('GET', `/portal-admin/uso${qs({ dias })}`),
    quemNoTutorial: (numero, dias) => http('GET', `/portal-admin/uso/tutoriais/${numero}${qs({ dias })}`),
    quemViuOArtigo: (numero) => http('GET', `/portal-admin/tutoriais/${numero}/quem-viu`),
    quemViuOAviso: (id) => http('GET', `/portal-admin/avisos/${id}/quem-viu`),
    mandarAviso: (id, d) => http('POST', `/portal-admin/avisos/${id}/mandar`, d),
    email: () => http('GET', '/portal-admin/email'),
    salvarEmail: (d) => http('PUT', '/portal-admin/email', d),
    testarEmail: (para) => http('POST', '/portal-admin/email/testar', { para }),
  },
  portal: {
    sobre: () => http('GET', '/portal/sobre'),
    eu: () => http('GET', '/portal/eu'),
    entrar: (login, senha) => http('POST', '/portal/entrar', { login, senha }),
    entrarComCodigo: (login, senha, codigo) => http('POST', '/portal/entrar/codigo', { login, senha, codigo }),
    sair: () => http('POST', '/portal/sair'),
    trocarSenha: (atual, nova) => http('POST', '/portal/senha', { atual, nova }),
    inicio: () => http('GET', '/portal/inicio'),
    tutoriais: (q) => http('GET', `/portal/tutoriais${qs(q)}`),
    tutorial: (numero) => http('GET', `/portal/tutoriais/${encodeURIComponent(numero)}`),
    noticias: () => http('GET', '/portal/noticias'),
    noticia: (numero) => http('GET', `/portal/noticias/${encodeURIComponent(numero)}`),
    avaliar: (numero, resolveu) => http('POST', `/portal/tutoriais/${encodeURIComponent(numero)}/avaliacao`, { resolveu }),
    avisos: () => http('GET', '/portal/avisos'),
    todosOsAvisos: () => http('GET', '/portal/avisos/todos'),
    aviso: (codigo) => http('GET', `/portal/avisos/${encodeURIComponent(codigo)}`),
    vistoNoAviso: (codigo) => http('POST', `/portal/avisos/${encodeURIComponent(codigo)}/visto`),
    resumo: () => http('GET', '/portal/resumo'),
    chamados: () => http('GET', '/portal/chamados'),
    relatorioDosChamados: (dias) => http('GET', `/portal/chamados/relatorio?dias=${dias}`),
    chamado: (codigo) => http('GET', `/portal/chamados/${encodeURIComponent(codigo)}`),
    abrirChamado: (d) => http('POST', '/portal/chamados', d),
    comentar: (codigo, texto) => http('POST', `/portal/chamados/${encodeURIComponent(codigo)}/comentarios`, { texto }),
    implantacao: () => http('GET', '/portal/implantacao'),
    preencher: (codigo, campos, arquivos) => http('PUT', `/portal/implantacao/${encodeURIComponent(codigo)}/campos`, { campos, ...(arquivos?.length ? { arquivos } : {}) }),
    empresa: () => http('GET', '/portal/empresa'),
    equipamentos: () => http('GET', '/portal/equipamentos'),
  },
  atendimento: {
    opcoes: () => http('GET', '/atendimento/opcoes'),
    quadro: (q) => http('GET', `/atendimento/quadro${qs(q)}`),
    lista: (q) => http('GET', `/atendimento/chamados${qs(q)}`),
    sugestoesDeChamado: (q, pagina = 1) => http('GET', `/atendimento/sugestoes-de-chamado${qs({ q, pagina })}`),
    exportarUrl: (q) => `${BASE}/atendimento/chamados/exportar${qs(q)}`,
    meuDia: () => http('GET', '/atendimento/meu-dia'),
    resumoDosPaineis: () => http('GET', '/atendimento/paineis/resumo'),
    relatorioDeVendas: (q) => http('GET', `/atendimento/vendas${qs(q)}`),
    relatorios: (q) => http('GET', `/atendimento/relatorios${qs(q)}`),
    visao: (q) => http('GET', `/atendimento/relatorios/visao${qs(q)}`),
    arrumacaoDosRelatorios: (painel) => http('GET', `/atendimento/relatorios/arrumacao${qs({ painel })}`),
    salvarArrumacaoDosRelatorios: (painel, a) => http('PUT', `/atendimento/relatorios/arrumacao${qs({ painel })}`, a),
    avisos: () => http('GET', '/atendimento/avisos'),
    marcarAvisosLidos: (ids) => http('POST', '/atendimento/avisos/lidos', ids ? { ids } : {}),
    cadastroDoCliente: (id) => http('GET', `/atendimento/cadastro/${encodeURIComponent(id)}`),
    chamado: (ref) => http('GET', `/atendimento/chamados/${encodeURIComponent(ref)}`),
    anexoUrl: (id) => `${BASE}/atendimento/anexos/${encodeURIComponent(id)}`,
    anexoBytes: async (id) => (await http<Response>('GET', `/atendimento/anexos/${encodeURIComponent(id)}`, undefined, true)).arrayBuffer(),
    criar: (d) => http('POST', '/atendimento/chamados', d),
    alterar: (id, d) => http('PATCH', `/atendimento/chamados/${id}`, d),
    mover: (id, d) => http('POST', `/atendimento/chamados/${id}/mover`, d),
    aoMover: (id, d) => http('GET', `/atendimento/chamados/${id}/ao-mover${qs(d)}`),
    posicionar: (id, d) => http('POST', `/atendimento/chamados/${id}/posicao`, d),
    pedirANia: (id) => http('POST', `/atendimento/chamados/${id}/nia`, {}),
    niaAcoes: () => http('GET', '/atendimento/nia/acoes'),
    niaPropor: (id, d) => http('POST', `/atendimento/chamados/${id}/nia/propor`, d),
    niaAplicar: (id, d) => http('POST', `/atendimento/chamados/${id}/nia/aplicar`, d),
    assumir: (id) => http('POST', `/atendimento/chamados/${id}/assumir`, {}),
    esperar: (id, d) => http('POST', `/atendimento/chamados/${id}/esperar`, d),
    reabrir: (id, d) => http('POST', `/atendimento/chamados/${id}/reabrir`, d),
    trocarPainel: (id, d) => http('POST', `/atendimento/chamados/${id}/painel`, d),
    anotar: (id, d) => http('POST', `/atendimento/chamados/${id}/anotacoes`, d),
    anexarNoCampo: (id, campoId, d) => http('POST', `/atendimento/chamados/${id}/campos/${encodeURIComponent(campoId)}/anexos`, d),
    aprovarResposta: (id, respostaId, valor, em) => http('POST', `/atendimento/chamados/${id}/respostas-do-portal/${encodeURIComponent(respostaId)}/aprovar`, { ...(valor === undefined ? {} : { valor }), ...(em ? { em } : {}) }),
    descartarResposta: (id, respostaId, em) => http('POST', `/atendimento/chamados/${id}/respostas-do-portal/${encodeURIComponent(respostaId)}/descartar`, em ? { em } : {}),
    tirarAnexoDoCampo: (id, anexoId) => http('DELETE', `/atendimento/chamados/${id}/anexos/${encodeURIComponent(anexoId)}`),
    imagensNoTexto: (id, campo, d) => http('POST', `/atendimento/chamados/${id}/textos/${campo}/imagens`, d),
    apagarAnotacao: (id, notaId) => http('DELETE', `/atendimento/chamados/${id}/anotacoes/${notaId}`),
    responderNoPortal: (id, texto) => http('POST', `/atendimento/chamados/${id}/portal/comentarios`, { texto }),
    apagarDoPortal: (id, comentarioId) => http('DELETE', `/atendimento/chamados/${id}/portal/comentarios/${comentarioId}`),
    ligar: (id, d) => http('POST', `/atendimento/chamados/${id}/ligacoes`, d),
    desligar: (id, ligacaoId) => http('DELETE', `/atendimento/chamados/${id}/ligacoes/${ligacaoId}`),
    definirPai: (id, pai) => http('POST', `/atendimento/chamados/${id}/pai`, { pai }),
    definirProblema: (id, problema) => http('POST', `/atendimento/chamados/${id}/problema`, { problema }),
    checklist: (id, d) => http('POST', `/atendimento/chamados/${id}/checklist`, d),
    listaDoCampo: (id, campoId, d) => http('POST', `/atendimento/chamados/${id}/campos/${encodeURIComponent(campoId)}/lista`, d),
    registrarTempo: (id, d) => http('POST', `/atendimento/chamados/${id}/tempo`, d),
    apagarTempo: (id, itemId) => http('DELETE', `/atendimento/chamados/${id}/tempo/${itemId}`),
    abrirNaOperadora: (id, d) => http('POST', `/atendimento/chamados/${id}/operadora`, d),
    andamentoOperadora: (id, casoId, d) => http('POST', `/atendimento/chamados/${id}/operadora/${casoId}`, d),
    avisarCliente: (id, texto) => http('POST', `/atendimento/chamados/${id}/avisar-cliente`, { texto }),
    observar: (id, observar) => http('POST', `/atendimento/chamados/${id}/observar`, { observar }),
    preencherComIa: (id) => http('POST', `/atendimento/chamados/${id}/ia`, {}),
    remover: (id) => http('DELETE', `/atendimento/chamados/${id}`),
    restaurar: (id) => http('POST', `/atendimento/chamados/${id}/restaurar`, {}),
    salvarPainel: (id, d) => (id ? http('PUT', `/atendimento/paineis/${id}`, d) : http('POST', '/atendimento/paineis', d)),
    salvarEtapas: (id, d) => http('PUT', `/atendimento/paineis/${id}/etapas`, d),
    salvarAssunto: (painelId, id, d) => (id ? http('PUT', `/atendimento/assuntos/${id}`, d) : http('POST', `/atendimento/paineis/${painelId}/assuntos`, d)),
    colarAssuntos: (painelId, texto) => http('POST', `/atendimento/paineis/${painelId}/assuntos/colar`, { texto }),
    salvarCamposDoSistema: (painelId, d) => http('PUT', `/atendimento/paineis/${painelId}/campos-do-sistema`, d),
    salvarCampo: (painelId, id, d) => (id ? http('PUT', `/atendimento/campos/${id}`, d) : http('POST', `/atendimento/paineis/${painelId}/campos`, d)),
    salvarCaixinhas: (campoId, d) => http('PUT', `/atendimento/campos/${campoId}/caixinhas`, d),
    ordenarCampos: (painelId, ids) => http('PUT', `/atendimento/paineis/${painelId}/campos/ordem`, { ids }),
    excluirCampo: (campoId) => http('DELETE', `/atendimento/campos/${campoId}`),
    camposExcluidos: (painelId) => http('GET', `/atendimento/paineis/${painelId}/campos/excluidos`),
    restaurarCampo: (campoId) => http('POST', `/atendimento/campos/${campoId}/restaurar`),
    checklistNaImplantacao: (campoId, d) => http('POST', `/atendimento/campos/${campoId}/checklist-na-implantacao`, d),
    salvarGrupos: (painelId, d) => http('PUT', `/atendimento/paineis/${painelId}/grupos`, d),
    incluirOpcaoDoCampo: (campoId, d) => http('POST', `/atendimento/campos/${campoId}/opcoes`, d),
    etiquetas: () => http('GET', '/atendimento/etiquetas'),
    criarEtiqueta: (d) => http('POST', '/atendimento/etiquetas', d),
    editarEtiqueta: (id, d) => http('PUT', `/atendimento/etiquetas/${id}`, d),
    editarEtiquetaPeloNome: (d) => http('PUT', '/atendimento/etiquetas', d),
    removerEtiqueta: (id) => http('DELETE', `/atendimento/etiquetas/${id}`),
    ajustesPrazos: () => http('GET', '/atendimento/ajustes/prazos'),
    salvarPrazos: (a) => http('PUT', '/atendimento/ajustes/prazos', a),
    ajustesAvisos: () => http('GET', '/atendimento/ajustes/avisos'),
    salvarAvisos: (a) => http('PUT', '/atendimento/ajustes/avisos', a),
    modelosDoLineChat: () => http('GET', '/atendimento/ajustes/avisos/modelos'),
    testarAvisos: (d) => http('POST', '/atendimento/ajustes/avisos/testar', d),
    agendados: () => http('GET', '/atendimento/agendados'),
    salvarAgendado: (id, d) => (id ? http('PUT', `/atendimento/agendados/${id}`, d) : http('POST', '/atendimento/agendados', d)),
    removerAgendado: (id) => http('DELETE', `/atendimento/agendados/${id}`),
    rodarAgendado: (id) => http('POST', `/atendimento/agendados/${id}/agora`, {}),
    integracoes: () => http('GET', '/atendimento/integracoes'),
    salvarWebhook: (id, d) => (id ? http('PUT', `/atendimento/integracoes/webhooks/${id}`, d) : http('POST', '/atendimento/integracoes/webhooks', d)),
    removerWebhook: (id) => http('DELETE', `/atendimento/integracoes/webhooks/${id}`),
    testarWebhook: (id) => http('POST', `/atendimento/integracoes/webhooks/${id}/testar`, {}),
    criarChave: (nome) => http('POST', '/atendimento/integracoes/chaves', { nome }),
    revogarChave: (id) => http('DELETE', `/atendimento/integracoes/chaves/${id}`),
    salvarSites: (sites) => http('PUT', '/atendimento/integracoes/sites', { sites }),
    salvarLinkConversa: (linkConversa) => http('PUT', '/atendimento/integracoes/link-conversa', { linkConversa }),
    niaAjustes: () => http('GET', '/atendimento/integracoes/nia'),
    salvarNia: (d) => http('PUT', '/atendimento/integracoes/nia', d),
    niaAcoesAjustes: () => http('GET', '/atendimento/integracoes/nia-acoes'),
    salvarNiaAcoes: (d) => http('PUT', '/atendimento/integracoes/nia-acoes', d),
    testarNiaAcoes: () => http('POST', '/atendimento/integracoes/nia-acoes/testar', {}),
    robo: () => http('GET', '/atendimento/integracoes/robo'),
    salvarMapaDoRobo: (mapa) => http('PUT', '/atendimento/integracoes/robo', mapa),
    experimentarRobo: (mapa, corpo, endereco = {}) => http('POST', '/atendimento/integracoes/robo/experimentar', { mapa, corpo, endereco }),
  },
  calendario: {
    opcoes: () => http('GET', '/calendario/opcoes'),
    eventos: (de, ate) => http('GET', `/calendario/eventos${qs({ de, ate })}`),
    doChamado: (chamadoId) => http('GET', `/calendario/do-chamado/${encodeURIComponent(chamadoId)}`),
    prazos: (de, ate, paineis) => http('GET', `/calendario/prazos${qs({ de, ate, paineis: paineis.join(',') })}`),
    criar: (d) => http('POST', '/calendario/eventos', d),
    alterar: (id, d) => http('PUT', `/calendario/eventos/${encodeURIComponent(id)}`, d),
    situacao: (id, situacao) => http('POST', `/calendario/eventos/${encodeURIComponent(id)}/situacao`, { situacao }),
    remover: (id, escopo) => http('DELETE', `/calendario/eventos/${encodeURIComponent(id)}${escopo === 'proximos' ? '?escopo=proximos' : ''}`),
    salvarTipos: (tipos) => http('PUT', '/calendario/tipos', { tipos }),
  },
  propostas: {
    listar: () => http('GET', '/comercial/propostas'),
    negociacoes: (busca = '') => http('GET', `/comercial/propostas/negociacoes?busca=${encodeURIComponent(busca)}`),
    clienteDaNegociacao: (negociacaoId) => http('GET', `/comercial/propostas/cliente-da-negociacao/${encodeURIComponent(negociacaoId)}`),
    clientes: (busca) => http('GET', `/comercial/propostas/clientes?busca=${encodeURIComponent(busca)}`),
    criar: (ficha, negociacaoId = null) => http('POST', '/comercial/propostas', { ficha, negociacaoId }),
    daNegociacao: (negociacaoId) => http('GET', `/comercial/propostas/da-negociacao/${encodeURIComponent(negociacaoId)}`),
    anexar: (d) => http('POST', '/comercial/propostas/anexar', d),
    anexarVersao: (id, d) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/anexar`, d),
    substituirArquivo: (id, versaoId, arquivoId, d) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/versoes/${encodeURIComponent(versaoId)}/arquivos/${encodeURIComponent(arquivoId)}/substituir`, d),
    voltarAoOriginal: (id, versaoId, arquivoId) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/versoes/${encodeURIComponent(versaoId)}/arquivos/${encodeURIComponent(arquivoId)}/voltar`, {}),
    ler: (id) => http('GET', `/comercial/propostas/${encodeURIComponent(id)}`),
    gravar: (id, ficha) => http('PUT', `/comercial/propostas/${encodeURIComponent(id)}`, { ficha }),
    gerar: (id) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/gerar`, {}),
    ligar: (id, d) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/ligar`, d),
    desligar: (id) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/desligar`, {}),
    apagar: (id) => http('DELETE', `/comercial/propostas/${encodeURIComponent(id)}`),
    conversa: (id) => http('GET', `/comercial/propostas/${encodeURIComponent(id)}/conversa`),
    pedirIa: (id, pedido) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/conversa`, pedido),
    pararIa: (id, pedidoId) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/conversa/${encodeURIComponent(pedidoId)}/parar`, {}),
    aplicarIa: (id, pedidoId) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/conversa/${encodeURIComponent(pedidoId)}/aplicar`, {}),
    descartarIa: (id, pedidoId) => http('POST', `/comercial/propostas/${encodeURIComponent(id)}/conversa/${encodeURIComponent(pedidoId)}/descartar`, {}),
    emailIa: (d) => http('POST', '/comercial/propostas/email-ia', d),
    preencher: (texto) => http('POST', '/comercial/propostas/preencher', { texto }),
  },
  simulador: {
    opcoes: () => http('GET', '/comercial/simulador/opcoes'),
    listar: () => http('GET', '/comercial/simulador/simulacoes'),
    ler: (id) => http('GET', `/comercial/simulador/simulacoes/${encodeURIComponent(id)}`),
    daNegociacao: (negociacaoId) => http('GET', `/comercial/simulador/da-negociacao/${encodeURIComponent(negociacaoId)}`),
    criar: (d) => http('POST', '/comercial/simulador/simulacoes', d),
    alterar: (id, d) => http('PUT', `/comercial/simulador/simulacoes/${encodeURIComponent(id)}`, d),
    duplicar: (id) => http('POST', `/comercial/simulador/simulacoes/${encodeURIComponent(id)}/duplicar`),
    tornarPrincipal: (id) => http('POST', `/comercial/simulador/simulacoes/${encodeURIComponent(id)}/principal`),
    remover: (id) => http('DELETE', `/comercial/simulador/simulacoes/${encodeURIComponent(id)}`),
    planilha: async (id) => {
      const r = await http<Response>('GET', `/comercial/simulador/simulacoes/${encodeURIComponent(id)}/planilha`, undefined, true);
      const nome = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? 'simulacao.xlsx';
      return { bytes: new Uint8Array(await r.arrayBuffer()), nome };
    },
    salvarAjustes: (a) => http('PUT', '/comercial/simulador/ajustes', a),
  },
  helena: {
    opcoes: () => http('GET', '/comercial/helena/opcoes'),
    ler: (painelId) => http('POST', '/comercial/helena/leituras', { painelId }),
    leitura: (id) => http('GET', `/comercial/helena/leituras/${encodeURIComponent(id)}`),
    planilha: (id, entrada) => http('POST', `/comercial/helena/leituras/${encodeURIComponent(id)}/planilha`, entrada),
    previa: (id, destino) => http('GET', `/comercial/helena/leituras/${encodeURIComponent(id)}/previa${destino ? `?destino=${encodeURIComponent(destino)}` : ''}`),
    trazer: (id, destino) => http('POST', `/comercial/helena/leituras/${encodeURIComponent(id)}/trazer`, { destino }),
  },
  admin: {
    users: () => http('GET', '/admin/users'),
    createUser: (d) => http('POST', '/admin/users', d),
    updateUser: (id, d) => http('PATCH', `/admin/users/${id}`, d),
    roles: () => http('GET', '/admin/roles'),
    permissions: () => http('GET', '/admin/permissions'),
    createRole: (d) => http('POST', '/admin/roles', d),
    updateRole: (id, d) => http('PATCH', `/admin/roles/${id}`, d),
    removeRole: (id) => http('DELETE', `/admin/roles/${id}`),
    catalog: (type) => http('GET', `/admin/catalogs/${type}`),
    createCatalogItem: (type, name) => http('POST', `/admin/catalogs/${type}`, { name }),
    updateCatalogItem: (type, id, d) => http('PATCH', `/admin/catalogs/${type}/${id}`, d),
    products: () => http('GET', '/admin/products'),
    createProduct: (d) => http('POST', '/admin/products', d),
    updateProduct: (id, d) => http('PATCH', `/admin/products/${id}`, d),
    removeProduct: (id) => http('DELETE', `/admin/products/${id}`),
    upsertModule: (productId, d) => http('PUT', `/admin/products/${productId}/modules`, d),
    removeModule: (productId, moduleId) => http('DELETE', `/admin/products/${productId}/modules/${moduleId}`),
    audit: (q) => http('GET', `/admin/audit${qs(q)}`),
    trash: () => http('GET', '/admin/trash'),
    restore: (type, id) => http('POST', `/admin/trash/${type}/${id}/restore`),
  },
};
