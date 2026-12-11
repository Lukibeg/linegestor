#!/usr/bin/env python3
"""
Gerador de Proposta + Contrato - Ingline Systems (proposta nova, nov/2026)
Uso: python gerar_proposta.py dados.json [pasta_saida]

Arquivos necessários (procurados automaticamente nas pastas de BUSCA):
  proposta_base.pdf               (páginas fixas da proposta nova + layout, fontes e ícones anexados dentro dele)
  contrato_linepbx_linechat.docx
  contrato_linepbx.docx
  contrato_linechat.docx
  proposta_voicenet.docx, contrato_voicenet.docx   (só quando o JSON pede os documentos da VoiceNet)

Proposta: layout novo do projeto de Marketing (capa, resumo, soluções, investimento, aceite).
Contrato: preenchimento no corpo, nos cabeçalhos e nos rodapés (inclui {{NUMERO_PROPOSTA}}) e ajuste
de paginação, iguais à versão de out/2026 do projeto Luan - Propostas.
Aceite (20/11/2026): a proposta não tem mais assinatura. O aceite da proposta e a assinatura do contrato ficam
no "Termo Único de Aprovação e Celebração Contratual", que fecha o contrato (no padrão do da Line Móvel: só a
Ingline e o cliente assinam, sem testemunhas). A página "Condições e aceite" mostra como assinar e o resumo.
Contrato no tema da proposta (20/11/2026): o PDF do contrato é desenhado a partir do .docx preenchido (HTML + CSS
no Chrome, via Playwright), com as cores, as fontes e os elementos da proposta, e conferido palavra por palavra
com o .docx. O .docx sai junto, com o mesmo texto, para ajustes no Word. Sem Chrome/Playwright, o contrato sai
no layout do Word e o resumo avisa.
VoiceNet: o SIP Trunk entra como solução na proposta Ingline. Se o bloco "voicenet" trouxer
"operadora_doadora", o script também gera a proposta e o contrato próprios da VoiceNet, em outro PDF.
"""
import json, os, re, sys, glob, shutil, subprocess, tempfile, zipfile, io
from datetime import datetime, timedelta
from xml.sax.saxutils import escape

from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader

# ------------------------------------------------------------------ arquivos
BUSCA = [os.path.dirname(os.path.abspath(__file__)), "/mnt/project", "/mnt/user-data/uploads",
         "/mnt/data", os.getcwd()]
MODELOS = {
    "base": "proposta_base.pdf",
    "ambos": "contrato_linepbx_linechat.docx",
    "pbx": "contrato_linepbx.docx",
    "chat": "contrato_linechat.docx",
    "vn_proposta": "proposta_voicenet.docx",
    "vn_contrato": "contrato_voicenet.docx",
}

def achar(nome):
    for d in BUSCA:
        p = os.path.join(d, nome)
        if os.path.exists(p):
            return p
    for d in BUSCA:
        hits = glob.glob(os.path.join(d, "**", nome), recursive=True)
        if hits:
            return hits[0]
    raise FileNotFoundError(f"Arquivo de modelo não encontrado: {nome}")

# ------------------------------------------------------------------ números (iguais à versão anterior)
def num(v):
    if v is None or v == "":
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).replace("R$", "").strip()
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    return float(s)

def brl(v):
    s = f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {s}"

UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze",
      "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"]
DZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"]
CT = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos",
      "oitocentos", "novecentos"]

def _ate999(n):
    if n == 0: return ""
    if n == 100: return "cem"
    c, r = divmod(n, 100)
    p = []
    if c: p.append(CT[c])
    if r:
        if r < 20: p.append(UN[r])
        else:
            d, u = divmod(r, 10)
            p.append(DZ[d] + (f" e {UN[u]}" if u else ""))
    return " e ".join(p)

def extenso_int(n):
    if n == 0: return "zero"
    mi, resto = divmod(n, 1_000_000)
    mil, cen = divmod(resto, 1000)
    partes = []
    if mi: partes.append("um milhão" if mi == 1 else _ate999(mi) + " milhões")
    if mil: partes.append("mil" if mil == 1 else _ate999(mil) + " mil")
    if cen: partes.append(_ate999(cen))
    if len(partes) > 1 and cen and (cen < 100 or cen % 100 == 0):
        return " ".join(partes[:-1]) + " e " + partes[-1]
    return " ".join(partes)

def extenso_fem(n):
    t = extenso_int(n)
    return re.sub(r"\bum\b", "uma", re.sub(r"\bdois\b", "duas", t))

def extenso_reais(v):
    cent = round(v * 100)
    r, c = divmod(cent, 100)
    txt = ""
    if r:
        txt = extenso_int(r)
        if r % 1_000_000 == 0: txt += " de"
        txt += " real" if r == 1 else " reais"
    if c:
        txt += (" e " if r else "") + extenso_int(c) + (" centavo" if c == 1 else " centavos")
    return txt[0].upper() + txt[1:] if txt else "Zero reais"

MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro",
         "Outubro", "Novembro", "Dezembro"]

def data_extenso(d):
    return f"{d.day:02d} de {MESES[d.month-1]} de {d.year}"

def data_curta(d):
    return f"{d.day} de {MESES[d.month-1].lower()} de {d.year}"

def parse_data(s):
    if not s: return datetime.now()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try: return datetime.strptime(str(s), fmt)
        except ValueError: pass
    raise ValueError(f"Data inválida: {s} (use DD/MM/AAAA)")

def plural(n, sing, plur):
    return f"{n} {sing if n == 1 else plur}"

def rotulo(b, sing, plur, n, minusc=False):
    """Nome do item de licença: o padrão, ou o rótulo pedido no JSON (rotulo_ramais / rotulo_licencas)."""
    r = b.get("rotulo")
    t = r if r else (sing if n == 1 else plur)
    return (t[0].lower() + t[1:]) if minusc else t

def so_nome(n, sing, plur):
    return sing if n == 1 else plur

# canais do LineChat (texto do resumo e das mensalidades)
CANAIS_CHAT = "pode ser WhatsApp oficial, WhatsApp não oficial, WebChat, Instagram ou Messenger"

# equipamentos em comodato (vão junto com o LinePBX; quantidades opcionais)
EQUIP = [("telefones_ip", "Telefone IP", "Telefones IP"), ("headsets", "Headset", "Headsets"), ("gateways", "Gateway", "Gateways")]

def lista_e(itens):
    return itens[0] if len(itens) == 1 else ", ".join(itens[:-1]) + " e " + itens[-1]

def equip_qtds(p):
    cm = p.get("comodato") or {}
    return [(cm[k], so_nome(cm[k], s, pl)) for k, s, pl in EQUIP if cm.get(k)]

# ------------------------------------------------------------------ modelo (anexos dentro do proposta_base.pdf)
NAVY, SLATE, BLUE, PURPLE, LILAC = map(HexColor, ["#191F52", "#4A506A", "#2444FF", "#7134F2", "#9A42FF"])
SOFT, LINE, MUTED, WHITE = map(HexColor, ["#F6F8FF", "#E4E7F2", "#8A90A8", "#FFFFFF"])
F = {}       # nome lógico -> nome registrado no reportlab
MODELO_PASTA = {}   # "fontes": pasta com os .ttf anexados ao PDF base (o contrato no tema da proposta usa as mesmas)
ICONES = {}  # nome -> ImageReader

def anexos(reader):
    """Lê os arquivos anexados ao PDF (funciona em versões antigas e novas do pypdf)."""
    try:
        at = reader.attachments
        return {k: (v[0] if isinstance(v, list) else v) for k, v in at.items()}
    except Exception:
        pass
    out = {}
    root = reader.trailer["/Root"]
    ef = root.get("/Names", {}).get("/EmbeddedFiles", {})
    nomes = ef.get("/Names", [])
    for i in range(0, len(nomes), 2):
        spec = nomes[i + 1].get_object()
        out[str(nomes[i])] = spec["/EF"]["/F"].get_object().get_data()
    return out

def carregar_modelo(base_path):
    reader = PdfReader(base_path)
    at = anexos(reader)
    if "layout.json" not in at:
        raise RuntimeError("proposta_base.pdf sem os anexos da proposta nova (layout.json): é o PDF base antigo. "
                           "Use o da Ficha de Proposta (arquivo modelos/proposta_base_nova.pdf do artefato).")
    layout = json.loads(at["layout.json"].decode("utf8"))
    pasta = tempfile.mkdtemp(prefix="ingline_modelo_")
    MODELO_PASTA["fontes"] = pasta
    for nome, dados in at.items():
        if nome.startswith("fonte_"):
            arq = os.path.join(pasta, nome[6:]); open(arq, "wb").write(dados)
            logico = nome[6:-4]  # ex.: Inter-400
            pdfmetrics.registerFont(TTFont(logico, arq)); F[logico] = logico
        elif nome.startswith("icone_"):
            ICONES[nome[6:-4]] = ImageReader(io.BytesIO(dados))
    return reader, layout

# ------------------------------------------------------------------ desenho
W, H = 595.28, 841.89

def tw(t, fonte, size, cs=0):
    return pdfmetrics.stringWidth(t, F[fonte], size) + cs * max(0, len(t) - 1)

def texto(c, x, top, t, fonte, size, cor, cs=0, alinhamento="esq"):
    """top = topo da linha (de cima pra baixo), como no layout.json."""
    c.setFillColor(cor); c.setFont(F[fonte], size)
    base = H - top - size * 0.80
    if alinhamento == "dir": x -= tw(t, fonte, size, cs)
    elif alinhamento == "centro": x -= tw(t, fonte, size, cs) / 2
    if cs:
        c.saveState()  # o espaçamento entre letras não pode vazar pros próximos textos
        o = c.beginText(x, base); o.setFont(F[fonte], size); o.setCharSpace(cs); o.textOut(t); c.drawText(o)
        c.restoreState()
    else:
        c.drawString(x, base, t)

def quebrar(t, fonte, size, largura):
    linhas, atual = [], ""
    for p in t.split():
        tt = (atual + " " + p).strip()
        if tw(tt, fonte, size) <= largura: atual = tt
        else:
            if atual: linhas.append(atual)
            atual = p
    if atual: linhas.append(atual)
    return linhas

def paragrafo(c, x, top, t, fonte, size, cor, largura, lead):
    ls = quebrar(t, fonte, size, largura)
    for i, l in enumerate(ls):
        texto(c, x, top + i * lead, l, fonte, size, cor)
    return len(ls) * lead

def degrade_texto(c, x, top, t, fonte, size, largura=None):
    """Texto preenchido com o degradê azul -> roxo da marca."""
    c.saveState()
    base = H - top - size * 0.80
    o = c.beginText(x, base); o.setFont(F[fonte], size); o.setTextRenderMode(7); o.textOut(t); c.drawText(o)
    larg = largura or tw(t, fonte, size)
    c.linearGradient(x, 0, x + larg, 0, (BLUE, PURPLE), extend=True)
    c.restoreState()

def degrade_paragrafo(c, x, top, t, fonte, size, largura, lead):
    ls = quebrar(t, fonte, size, largura)
    larg = max(tw(l, fonte, size) for l in ls)
    for i, l in enumerate(ls):
        degrade_texto(c, x, top + i * lead, l, fonte, size, larg)
    return len(ls) * lead

def caixa(c, x, top, w, h, r, fill=None, stroke=None, lw=0.75):
    c.saveState()
    if fill is not None: c.setFillColor(fill)
    if stroke is not None: c.setStrokeColor(stroke); c.setLineWidth(lw)
    c.roundRect(x, H - top - h, w, h, r, stroke=1 if stroke is not None else 0, fill=1 if fill is not None else 0)
    c.restoreState()

def caixa_degrade(c, x, top, w, h, r):
    c.saveState()
    p = c.beginPath(); p.roundRect(x, H - top - h, w, h, r)
    c.clipPath(p, stroke=0, fill=0)
    c.linearGradient(x, H - top - h, x + w, H - top, (BLUE, PURPLE), extend=True)
    c.restoreState()

def icone(c, nome, x, top, size):
    if nome in ICONES:
        c.drawImage(ICONES[nome], x, H - top - size, size, size, mask="auto")

def rodape(c, d, n_pag):
    texto(c, 45, H - 31 - 8, f"Proposta {d['numero_proposta']}  ·  {d['cliente']}", "Inter-400", 7.6, MUTED)
    texto(c, W - 45, H - 31 - 8, f"{n_pag:02d}", "Inter-600", 7.6, MUTED, alinhamento="dir")

def nova(d):
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(W, H)); return buf, c

# ------------------------------------------------------------------ páginas variáveis
def capa(d, L):
    buf, c = nova(d)
    x, top, w, h = L["bloco"]
    size = 21
    linhas = quebrar(d["cliente"], "Nunito-800", size, w)
    while len(linhas) > 2 and size > 15:
        size -= 1; linhas = quebrar(d["cliente"], "Nunito-800", size, w)
    t = top
    for l in linhas[:3]:
        texto(c, x, t, l, "Nunito-800", size, NAVY); t += size * 1.15
    t += 6
    degrade_texto(c, x, t, d["produtos_txt"], "Inter-600", 11.5)
    t += 20
    texto(c, x, t, f"Proposta {d['numero_proposta']}", "Inter-500", 9.6, SLATE)
    x, top, _, _ = L["data"]
    texto(c, x, top, f"Salvador, {d['data_curta']}", "Inter-400", 9.2, SLATE)
    c.save(); return buf

def itens_resumo(d):
    it = []
    p = d["linepbx"]
    if p:
        it.append(("phone", "LinePBX", "Central telefônica em nuvem, com " +
                   f"{p['ramais']} " + rotulo(p, "licença de ramal", "licenças de ramal", p["ramais"], True) + "."))
        if p["agentes_voz"]:
            it.append(("headset", "LinePBX Web", "Módulo de call center, com " + plural(p["agentes_voz"], "licença de agente", "licenças de agente") + "."))
        if p["servidores"]:
            s = p["servidores"]
            it.append(("server", "Servidor em nuvem", (f"{s} servidor dedicado" if s == 1 else f"{s} servidores dedicados") +
                       ", no data center da Vultr em São Paulo."))
        if p["comodato"] is not None:
            eq = equip_qtds(p)
            if eq:
                txt = lista_e([f"{n} {nome[0].lower()}{nome[1:]}" for n, nome in eq])
                um = len(eq) == 1 and eq[0][0] == 1
                txt += (" cedido" if um else " cedidos") + " pela Ingline: sua empresa não precisa comprar os aparelhos."
            else:
                txt = "Telefones IP, headsets e gateways cedidos pela Ingline: sua empresa não precisa comprar os aparelhos."
            it.append(("package-check", "Equipamentos em comodato", txt))
    v = d["voicenet"]
    if v:
        ddr = f" e {v['ddrs']} DDRs" if v.get("ddrs") else ""
        it.append(("network", "SIP Trunk", plural(v["canais"], "canal", "canais") + ddr + ", com portabilidade e minutagem ilimitada."))
    ch = d["linechat"]
    if ch:
        it.append(("messages-square", "LineChat", f"{ch['licencas']} " + rotulo(ch, "licença de atendente", "licenças de atendente", ch["licencas"], True) + " e " +
                   plural(ch["canais"], "canal de atendimento", "canais de atendimento") + f": {CANAIS_CHAT}."))
    return it

ROXO_CLARO = HexColor("#EFEBFE")
LINHA_ITEM = HexColor("#EDEFF6")   # divisória entre itens da mesma solução (mais clara que a LINE)

def etapas(d):
    pbx, chat = bool(d["linepbx"]), bool(d["linechat"])
    o_que = "o bot e a URA" if pbx and chat else ("a URA" if pbx else "o bot")
    return [
        ("Curadoria", "Equipe de curadoria",
         f"A equipe de curadoria da Ingline levanta todas as informações da sua operação e ajuda a construir {o_que}."),
        ("Construção do servidor", "Equipe técnica",
         "A equipe técnica da Ingline monta o servidor e faz todos os testes, pra tudo funcionar perfeitamente na virada."),
        ("Treinamento", "Presencial", "A equipe da Ingline treina a sua equipe, presencialmente."),
        ("Virada", "Presencial",
         "A equipe da Ingline vai até a sua empresa pra fazer a virada, configurar os equipamentos necessários e orientar os colaboradores."),
        ("Acompanhamento", "1 a 3 dias",
         "Depois da virada, a equipe da Ingline fica na sua empresa até todos se sentirem seguros com a plataforma: 1, 2 ou 3 dias, se for preciso."),
        ("Suporte", "24/7", "Suporte 24/7, presencial ou remoto, ilimitado, durante todo o contrato."),
    ]

def circulo_degrade(c, cx, cy_top, r):
    c.saveState()
    p = c.beginPath(); p.circle(cx, H - cy_top, r)
    c.clipPath(p, stroke=0, fill=0)
    c.linearGradient(cx - r, H - cy_top - r, cx + r, H - cy_top + r, (BLUE, PURPLE), extend=True)
    c.restoreState()

def pilula(c, x, top, t, fundo, cor):
    larg = tw(t, "Inter-600", 7.6) + 12
    caixa(c, x, top, larg, 13.5, 6.75, fill=fundo)
    texto(c, x + 6, top + 3.4, t, "Inter-600", 7.6, cor)
    return larg

def resumo(d, L):
    # ajusta os espaços pra caber tudo acima do rodapé (propostas com muitos itens)
    for esp in [(6, 20, 13, True), (5, 16, 10, True), (4, 14, 8, True), (4, 12, 6, True), (3, 10, 5, False)]:
        buf, fim = _resumo(d, L, *esp)
        if fim <= H - 58:
            break
    return buf

def _resumo(d, L, gap, sec, gap_passo, nota):
    buf, c = nova(d)
    x, top, w, _ = L["chamada"]
    degrade_paragrafo(c, x, top, d["chamada_resumo"], "Nunito-800", 15.75, w, 19.7)
    x, top, w, h = L["itens"]
    # ---- o que está incluso (linhas compactas)
    pad, ic = 9, 22
    t = top
    for ico, tit, desc in itens_resumo(d):
        ls = quebrar(desc, "Inter-400", 9.2, w - pad * 3 - ic)
        alt = max(ic + pad * 2, pad * 2 + 13 + len(ls) * 12.4)
        caixa(c, x, t, w, alt, 8, fill=SOFT)
        icone(c, ico, x + pad, t + (alt - ic) / 2, ic)
        texto(c, x + pad * 2 + ic, t + pad - 0.5, tit, "Inter-600", 10.2, NAVY)
        for k, l in enumerate(ls):
            texto(c, x + pad * 2 + ic, t + pad + 13 + k * 12.4, l, "Inter-400", 9.2, SLATE)
        t += alt + gap
    # ---- como funciona a implantação (6 etapas)
    t += sec
    texto(c, x, t, "COMO FUNCIONA A IMPLANTAÇÃO", "Inter-600", 8.6, PURPLE, cs=1.0)
    selo = "Implantação em até 15 dias úteis"
    pilula(c, x + w - (tw(selo, "Inter-600", 7.6) + 12), t - 3, selo, ROXO_CLARO, PURPLE)
    t += 22
    r = 11.5; tx = x + 2 * r + 12; larg = w - (tx - x)
    passos = etapas(d)
    pos = []
    for n, (tit, tag, desc) in enumerate(passos, start=1):
        ls = quebrar(desc, "Inter-400", 9.4, larg)
        alt = 18 + len(ls) * 12.8
        pos.append((t, alt))
        circulo_degrade(c, x + r, t + r, r)
        texto(c, x + r, t + r - 4.2, f"{n:02d}", "Inter-700", 8.4, WHITE, alinhamento="centro")
        texto(c, tx, t + 1.5, tit, "Inter-600", 11, NAVY)
        pilula(c, tx + tw(tit, "Inter-600", 11) + 8, t + 0.5, tag, ROXO_CLARO, PURPLE)
        for k, l in enumerate(ls):
            texto(c, tx, t + 18 + k * 12.8, l, "Inter-400", 9.4, SLATE)
        t += max(alt, 2 * r) + gap_passo
    # linha que liga as etapas
    c.setStrokeColor(HexColor("#C9CEF0")); c.setLineWidth(1.2)
    for (t1, a1), (t2, _) in zip(pos, pos[1:]):
        c.line(x + r, H - (t1 + 2 * r + 3), x + r, H - (t2 - 3))
    # ---- nota
    t += 4
    if not nota:
        c.save(); return buf, t
    base = H - t - 9.4 * 0.8
    a1 = "Os valores estão na página "; a2 = "Investimento"; a3 = ", no final desta proposta."
    c.setFillColor(SLATE); c.setFont(F["Inter-400"], 9.4); c.drawString(x, base, a1)
    c.setFont(F["Inter-600"], 9.4); c.setFillColor(NAVY); c.drawString(x + tw(a1, "Inter-400", 9.4), base, a2)
    c.setFont(F["Inter-400"], 9.4); c.setFillColor(SLATE)
    c.drawString(x + tw(a1, "Inter-400", 9.4) + tw(a2, "Inter-600", 9.4), base, a3)
    c.save(); return buf, t + 12

def rotulo_solucao(n, L):
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(W, H))
    x, top, _, _ = L["rotulo"]
    texto(c, x, top + 0.5, f"SOLUÇÃO {n:02d}", "Inter-600", 9.4, PURPLE, cs=1.2)
    c.save(); return buf

def investimento(d, L):
    # ajusta os espaços pra caber tudo acima do rodapé (propostas com muitos itens)
    for e in [(22, 13, 15, 13, 66, 16), (18, 11, 12, 11, 62, 14), (16, 9, 10, 9, 58, 12), (14, 8, 8, 8, 56, 10), (10, 6, 6, 6, 52, 8)]:
        buf, total, fim = _investimento(d, L, *e)
        if fim <= H - 66:
            break
    return buf, total

def _investimento(d, L, gap_cond, pad_cima, pad_baixo, gap_item, th, gap_total):
    buf, c = nova(d)
    x, top, _, _ = L["sub"]
    texto(c, x, top + 2, f"Valores da proposta {d['numero_proposta']}, para {d['cliente']}.", "Inter-500", 10.5, SLATE)
    x, top, w, h = L["conteudo"]
    t = top
    # ---- ativação
    texto(c, x, t, "ATIVAÇÃO  ·  ISENTA" if d["ativacao"].get("isento") else "ATIVAÇÃO  ·  COBRADA UMA VEZ",
          "Inter-600", 8.6, PURPLE, cs=1.0); t += 18
    at = d["ativacao"]; cheio, final, parc = at["cheio"], at["final"], at["parcelas"]
    desconto = final < cheio
    # o que vem junto com a ativação (treinamento sempre; instalação de equipamentos só com LinePBX)
    extras = [("graduation-cap", "Treinamento ilimitado", "Antes e depois da implantação, pra toda a sua equipe.")]
    if d["linepbx"]:
        extras.append(("wrench", "Instalação de todos os equipamentos", "Telefones IP, softphones e gateways, instalados pelo time da Ingline."))
    larg_ex = (w - 32 - 18 * (len(extras) - 1)) / len(extras)
    alt_ex = max(15 + len(quebrar(desc_, "Inter-400", 9, larg_ex - 26)) * 12 for _, _, desc_ in extras)
    topo = 74 if (desconto and parc > 1) else 62 if (desconto or parc > 1) else 60   # altura do bloco do preço
    ch = topo + 14 + alt_ex + 14
    caixa(c, x, t, w, ch, 10, fill=WHITE, stroke=LINE)
    texto(c, x + 16, t + 17, "Montagem, configuração e ativação", "Inter-600", 11, NAVY)
    desc = ("Dos sistemas" if d["linepbx"] and d["linechat"] else "Do sistema") + (" e do tronco SIP" if d["voicenet"] else "") + ", feitas pelo time da Ingline."
    paragrafo(c, x + 16, t + 35, desc, "Inter-400", 9.4, SLATE, w * 0.55, 13)
    ty_ex = t + topo
    c.setStrokeColor(LINE); c.setLineWidth(0.8); c.line(x + 16, H - ty_ex, x + w - 16, H - ty_ex)
    ty_ex += 14
    for i, (ico, tit, desc_) in enumerate(extras):
        xe = x + 16 + i * (larg_ex + 18)
        icone(c, ico, xe, ty_ex - 1, 18)
        texto(c, xe + 26, ty_ex + 1, tit, "Inter-600", 9.8, NAVY)
        paragrafo(c, xe + 26, ty_ex + 15, desc_, "Inter-400", 9, SLATE, larg_ex - 26, 12)
    xr = x + w - 16
    ty = t + 13
    if desconto:
        de = f"De {brl(cheio)}"
        texto(c, xr, ty, de, "Inter-400", 9, MUTED, alinhamento="dir")
        c.setStrokeColor(MUTED); c.setLineWidth(0.7)
        lx = xr - tw(de, "Inter-400", 9) + tw("De ", "Inter-400", 9)
        c.line(lx, H - ty - 4.2, xr, H - ty - 4.2)
        ty += 14
    texto(c, xr, ty, "Isenta" if at.get("isento") else brl(final), "Nunito-800", 19, NAVY, alinhamento="dir"); ty += 24
    if parc > 1:
        texto(c, xr, ty, f"em {parc}x de {brl(final / parc)}", "Inter-500", 9.2, BLUE, alinhamento="dir")
    t += ch + 10
    if at.get("isento"):
        cond = f"Condição especial: ativação isenta, sem nenhum custo (valor cheio de {brl(cheio)})."
    else:
        cond = ("Condição especial: " if desconto else "Valor da ativação: ") + f"{brl(final)} ({extenso_reais(final).lower()})"
        cond += (f", em {parc} ({extenso_fem(parc)}) parcelas de {brl(final / parc)}." if parc > 1 else ", em parcela única.")
    t += paragrafo(c, x, t, cond, "Inter-400", 9.4, SLATE, w, 13.2) + gap_cond
    # ---- mensalidades
    texto(c, x, t, "MENSALIDADES", "Inter-600", 8.6, PURPLE, cs=1.0); t += 18
    # colunas: Solução | Item | Qtd. | O que está incluso | Valor mensal (o valor vale pra solução inteira)
    c1, c3 = 128, 92
    xi, xq, xd = x + c1, x + c1 + 54, x + c1 + 64     # item (esq.), qtd. (dir.), descrição (esq.)
    larg_desc = (x + w - c3) - xd - 8
    texto(c, x, t, "Solução", "Inter-600", 8.4, MUTED)
    texto(c, xi, t, "Item", "Inter-600", 8.4, MUTED)
    texto(c, xq, t, "Qtd.", "Inter-600", 8.4, MUTED, alinhamento="dir")
    texto(c, xd, t, "O que está incluso", "Inter-600", 8.4, MUTED)
    texto(c, x + w, t, "Valor mensal", "Inter-600", 8.4, MUTED, alinhamento="dir")
    t += 16
    c.setStrokeColor(LINE); c.setLineWidth(0.8); c.line(x, H - t, x + w, H - t)
    linhas = []
    p = d["linepbx"]
    if p:
        inc = [(p["ramais"], rotulo(p, "Licença de ramal", "Licenças de ramal", p["ramais"]), "Para telefones IP e softphones")]
        if p["agentes_voz"]: inc.append((p["agentes_voz"], so_nome(p["agentes_voz"], "Licença de agente", "Licenças de agente"), "Call center no LinePBX Web"))
        if p["servidores"]: inc.append((p["servidores"], so_nome(p["servidores"], "Servidor em nuvem", "Servidores em nuvem"), "Dedicado, para hospedar o sistema"))
        linhas.append(("phone", "LinePBX", None, inc, (p["valor"], p["cheio"])))
        if p["comodato"] is not None:
            eq = equip_qtds(p)
            inc_eq = [(n, nome, None) for n, nome in eq] if eq else \
                     [("—", "Telefones IP, headsets e gateways", "Sem custo de compra para a sua empresa")]
            linhas.append(("package-check", "Equipamentos", "Em comodato", inc_eq, None))
    ch_ = d["linechat"]
    if ch_:
        linhas.append(("messages-square", "LineChat", None, [
            (ch_["licencas"], rotulo(ch_, "Licença de atendente", "Licenças de atendente", ch_["licencas"]), "Para a equipe que atende os canais"),
            (ch_["canais"], so_nome(ch_["canais"], "Canal de atendimento", "Canais de atendimento"), CANAIS_CHAT[0].upper() + CANAIS_CHAT[1:])], (ch_["valor"], ch_["cheio"])))
    v = d["voicenet"]
    if v:
        inc = [(v["canais"], so_nome(v["canais"], "Canal simultâneo", "Canais simultâneos"), "Tronco SIP com minutagem ilimitada")]
        if v.get("ddrs"): inc.append((v["ddrs"], so_nome(v["ddrs"], "DDR", "DDRs"), "Para a portabilidade dos seus números"))
        linhas.append(("network", "SIP Trunk", "Operadora VoiceNet", inc, (v["valor"], v["cheio"])))
    n_item = 0
    for ico, nome, sub, inc, val in linhas:
        t += pad_cima
        # altura de cada item (nome + observação), pra centralizar a solução e o valor no bloco todo
        alts = [14 + (len(quebrar(obs, "Inter-400", 8.8, larg_desc)) * 12 if obs else 0) for _, _, obs in inc]
        bloco = sum(alts) + gap_item * (len(inc) - 1) - 3          # altura visível do bloco
        yy = t
        for k, (qtd, nome_i, obs) in enumerate(inc):
            n_item += 1
            texto(c, xi, yy + 0.5, f"{n_item:02d}", "Inter-500", 9.6, MUTED)
            texto(c, xq, yy, f"{qtd}", "Inter-700", 10.5, MUTED if qtd == "—" else BLUE, alinhamento="dir")
            texto(c, xd, yy + 0.5, nome_i, "Inter-600", 9.8, NAVY)
            if obs: paragrafo(c, xd, yy + 14, obs, "Inter-400", 8.8, SLATE, larg_desc, 12)
            yy += alts[k]
            if k < len(inc) - 1:   # linha fina entre os itens; não passa pela coluna do valor
                c.setStrokeColor(LINHA_ITEM); c.setLineWidth(0.7)
                c.line(xi, H - (yy + (gap_item - 7) / 2), x + w - c3, H - (yy + (gap_item - 7) / 2))
                yy += gap_item
        meio = t + bloco / 2
        alt_sol = 25 if sub else 19.5
        ts = meio - alt_sol / 2
        icone(c, ico, x, ts, 19.5)
        texto(c, x + 27, ts + (2.5 if not sub else 0), nome, "Inter-600", 10.5, NAVY)
        if sub: texto(c, x + 27, ts + 14.5, sub, "Inter-400", 8.4, MUTED)
        if val is None:   # equipamentos em comodato: já estão no valor do LinePBX
            texto(c, x + w, meio - 11, "Incluso", "Inter-600", 10.5, BLUE, alinhamento="dir")
            texto(c, x + w, meio + 3, "no valor do LinePBX", "Inter-400", 8.4, MUTED, alinhamento="dir")
        elif val[1] > val[0]:   # desconto na mensalidade: "De R$ cheio" riscado em cima, valor final embaixo
            de = f"De {brl(val[1])}"
            texto(c, x + w, meio - 13, de, "Inter-400", 8.6, MUTED, alinhamento="dir")
            c.setStrokeColor(MUTED); c.setLineWidth(0.7)
            lx = x + w - tw(de, "Inter-400", 8.6) + tw("De ", "Inter-400", 8.6)
            c.line(lx, H - (meio - 13) - 4.0, x + w, H - (meio - 13) - 4.0)
            texto(c, x + w, meio + 1, brl(val[0]), "Inter-600", 10.5, NAVY, alinhamento="dir")
        else:
            texto(c, x + w, meio - 5.5, brl(val[0]), "Inter-600", 10.5, NAVY, alinhamento="dir")
        t += max(bloco, 26) + pad_baixo
        c.setStrokeColor(LINE); c.setLineWidth(0.8); c.line(x, H - t, x + w, H - t)
    t += gap_total
    # ---- total
    total = sum(z["valor"] for z in [d["linepbx"], d["linechat"], d["voicenet"]] if z)
    total_cheio = sum(z["cheio"] for z in [d["linepbx"], d["linechat"], d["voicenet"]] if z)
    desc_m = total_cheio > total
    caixa_degrade(c, x, t, w, th, 12)
    dy = (th - 66) / 2
    texto(c, x + 18, t + 17 + dy, "Total mensal", "Inter-600", 11, WHITE)
    paragrafo(c, x + 18, t + 35 + dy, f"{extenso_reais(total)}.", "Inter-400", 9, HexColor("#E3E6FF"), w * 0.58, 12)
    if desc_m:
        de = f"De {brl(total_cheio)}"
        yd = t + max(7, 9 + dy)          # na página apertada (caixa mais baixa), o "De" não encosta na borda
        texto(c, x + w - 18, yd, de, "Inter-500", 9, HexColor("#E3E6FF"), alinhamento="dir")
        c.setStrokeColor(HexColor("#E3E6FF")); c.setLineWidth(0.7)
        lx = x + w - 18 - tw(de, "Inter-500", 9) + tw("De ", "Inter-500", 9)
        c.line(lx, H - yd - 4.2, x + w - 18, H - yd - 4.2)
        texto(c, x + w - 18, yd + 14, brl(total), "Nunito-800", 24, WHITE, alinhamento="dir")
    else:
        texto(c, x + w - 18, t + 19 + dy, brl(total), "Nunito-800", 24, WHITE, alinhamento="dir")
    t += th + 12
    if desc_m:
        texto(c, x, t, f"Condição especial: desconto de {brl(total_cheio - total)} por mês na mensalidade "
              f"(de {brl(total_cheio)} por {brl(total)}).", "Inter-400", 8.6, MUTED)
    else:
        texto(c, x, t, "Valores mensais com desconto aplicado.", "Inter-400", 8.6, MUTED)
    c.save(); return buf, total, t + 9

def paragrafo_rico(c, x, top, partes, size, largura, lead):
    """Parágrafo com trechos em fontes e cores diferentes: partes = [(texto, fonte, cor), ...].
    Devolve a altura usada."""
    unidades, atual = [], []          # palavra = lista de pedaços (um pedaço por estilo, sem espaço entre eles)
    for t, f, cor in partes:
        for k, p in enumerate(t.split(" ")):
            if k > 0 and atual:
                unidades.append(atual); atual = []
            if p: atual.append((p, f, cor))
    if atual: unidades.append(atual)
    esp = lambda f: tw(" ", f, size)
    linhas, linha, larg = [], [], 0
    for u in unidades:
        lu = sum(tw(s, f, size) for s, f, _ in u)
        extra = (esp(u[0][1]) if linha else 0) + lu
        if linha and larg + extra > largura:
            linhas.append(linha); linha, larg = [u], lu
        else:
            linha.append(u); larg += extra
    if linha: linhas.append(linha)
    for i, ln in enumerate(linhas):
        cx = x
        for j, u in enumerate(ln):
            if j: cx += esp(u[0][1])
            for s, f, cor in u:
                texto(c, cx, top + i * lead, s, f, size, cor); cx += tw(s, f, size)
    return len(linhas) * lead

def quebrar_espaco(t, fonte, size, largura):
    """Como quebrar(), mas só quebra em espaço comum: o espaço fixo segura o "R$" junto do valor."""
    ls, a = [], ""
    for p in t.split(" "):
        tt = (a + " " + p).strip(" ")
        if tw(tt, fonte, size) <= largura: a = tt
        else:
            if a: ls.append(a)
            a = p
    if a: ls.append(a)
    return ls

def aceite(d, L):
    """Condições e aceite. O PDF base traz o título e os cards Suporte e Validade; o script desenha embaixo o
    "Como assinar" (proposta, contrato, Termo Único) e o "Resumo do que é assinado" (soluções, ativação, validade e
    total mensal). Desde 20/11/2026 a proposta não tem assinatura: tudo é assinado no Termo Único, no fim do contrato."""
    buf, c = nova(d)
    x, w, gap = 45.0, 505.5, 7.5
    claro = HexColor("#E3E6FF")
    pbx, chat = bool(d["linepbx"]), bool(d["linechat"])
    # ---- como assinar: 3 passos (o 3º em destaque)
    t = 319.3
    texto(c, x, t, "COMO ASSINAR", "Inter-600", 8.6, PURPLE, cs=1.0)
    t += 17
    passos = [("Proposta", "Esta parte: soluções, valores e condições comerciais.", False),
              ("Contrato e Anexo" if pbx and chat else "Contrato",
               "As cláusulas e a tabela de SLA, logo depois desta página." if pbx and chat
               else "As cláusulas do serviço, logo depois desta página.", False),
              ("Termo Único", "No fim do contrato. Uma assinatura aprova a proposta e celebra o contrato.", True)]
    cw, pad, r = (w - 2 * gap) / 3, 13, 10
    descs = [quebrar(desc, "Inter-400", 9.2, cw - 2 * pad) for _, desc, _ in passos]
    ch = pad + 2 * r + 24 + max(len(ls) for ls in descs) * 12.4 + pad - 3
    for i, ((tit, _, destaque), ls) in enumerate(zip(passos, descs)):
        cx = x + i * (cw + gap)
        if destaque:
            caixa_degrade(c, cx, t, cw, ch, 10)
            caixa(c, cx + pad, t + pad, 2 * r, 2 * r, r, fill=WHITE)
        else:
            caixa(c, cx, t, cw, ch, 10, fill=SOFT)
            circulo_degrade(c, cx + pad + r, t + pad + r, r)
        texto(c, cx + pad + r, t + pad + r - 3.9, f"{i + 1:02d}", "Inter-700", 8.2, PURPLE if destaque else WHITE,
              alinhamento="centro")
        texto(c, cx + pad, t + pad + 2 * r + 8, tit, "Inter-600", 11, WHITE if destaque else NAVY)
        for k, l in enumerate(ls):
            texto(c, cx + pad, t + pad + 2 * r + 24 + k * 12.4, l, "Inter-400", 9.2, claro if destaque else SLATE)
    t += ch + 22
    # ---- texto
    t += paragrafo_rico(c, x, t, [
        ("O aceite desta proposta e a assinatura do contrato são feitos juntos, no ", "Inter-400", SLATE),
        ("Termo Único de Aprovação e Celebração Contratual", "Inter-600", NAVY),
        (f", no fim deste documento: Ingline e {d['cliente']} assinam uma vez só, e a assinatura "
         "vale para a proposta e para o contrato.", "Inter-400", SLATE)], 10.5, w, 16.5)
    # ---- resumo do que é assinado: 4 números (o total em destaque)
    t += 26
    texto(c, x, t, "RESUMO DO QUE É ASSINADO", "Inter-600", 8.6, PURPLE, cs=1.0)
    t += 17
    prods = (["LinePBX"] if pbx else []) + (["SIP Trunk"] if d["voicenet"] else []) + (["LineChat"] if chat else [])
    total = sum(z["valor"] for z in [d["linepbx"], d["linechat"], d["voicenet"]] if z)
    total_cheio = sum(z["cheio"] for z in [d["linepbx"], d["linechat"], d["voicenet"]] if z)
    a = d["ativacao"]
    if a.get("isento"):
        ativ, ativ_sub = "Isenta", f"valor cheio de {brl(a['cheio'])}"
    elif a["parcelas"] > 1:
        ativ, ativ_sub = brl(a["final"]), f"em {a['parcelas']}x de {brl(a['final'] / a['parcelas'])}"
    else:
        ativ, ativ_sub = brl(a["final"]), "em parcela única"
    validade = (d["data_dt"] + timedelta(days=10)).strftime("%d/%m/%Y")   # a proposta vale por 10 dias
    numeros = [("SOLUÇÕES", str(len(prods)), lista_e(prods), False),
               ("ATIVAÇÃO", ativ, ativ_sub, False),
               ("VALIDADE", "10 dias", f"até {validade}", False),
               ("TOTAL MENSAL", brl(total), (f"com desconto (de {brl(total_cheio)})" if total_cheio > total
                                              else "soma das mensalidades"), True)]
    kw, pk = (w - 3 * gap) / 4, 12
    subs = [quebrar_espaco(s.replace("R$ ", "R$\u00a0"), "Inter-400", 8.4, kw - 2 * pk) for _, _, s, _ in numeros]
    kh = pk + 40 + max(len(s) for s in subs) * 11 + pk - 2
    for i, ((rot, val, _, destaque), ls) in enumerate(zip(numeros, subs)):
        kx = x + i * (kw + gap)
        if destaque: caixa_degrade(c, kx, t, kw, kh, 10)
        else: caixa(c, kx, t, kw, kh, 10, fill=SOFT)
        texto(c, kx + pk, t + pk, rot, "Inter-600", 7.4, claro if destaque else MUTED, cs=0.8)
        size = 17.0
        while tw(val, "Nunito-800", size) > kw - 2 * pk and size > 10: size -= 0.5
        texto(c, kx + pk, t + pk + 14 + (17 - size) / 2, val, "Nunito-800", size, WHITE if destaque else NAVY)
        for k, l in enumerate(ls):
            texto(c, kx + pk, t + pk + 40 + k * 11, l, "Inter-400", 8.4, claro if destaque else SLATE)
    c.save(); return buf

# ------------------------------------------------------------------ contrato
def _parte_editavel(nome):
    return nome == "word/document.xml" or nome.startswith(("word/header", "word/footer"))

# Ajustes de texto aplicados aos modelos .docx na hora de preencher, enquanto o modelo do projeto
# (modelos_docx.txt) não traz o texto novo. Se o modelo já tiver o texto novo, nada muda.
# (rótulo, texto antigo, texto novo); o texto antigo precisa estar inteiro num trecho só do Word.
_SEM_TESTEMUNHAS_DO = [   # 20/11/2026: sem testemunhas, como no contrato da Line Móvel (Termo Único só com as Partes)
    ("testemunhas (cópia digitalizada)", "assinada pelas Partes e testemunhas do Contrato", "assinada pelas Partes do Contrato"),
    ("testemunhas (assinatura)", "poderá ser assinado, inclusive pelas testemunhas, de forma manuscrita",
     "poderá ser assinado de forma manuscrita"),
]
AJUSTES_MODELO = {
    "contrato_linepbx_linechat.docx": [
        ("gravação, cláusula 17.13",
         "pelo prazo de 6 (seis) meses, contado da respectiva data de registro, findo o qual poderão ser "
         "eliminados automaticamente. Prazo de retenção superior poderá ser contratado mediante Proposta específica.",
         "pelo prazo de 364 (trezentos e sessenta e quatro) dias, contado da respectiva data de registro, observado "
         "o limite de 100 GB (cem gigabytes) de armazenamento. Atingido o prazo ou o limite de armazenamento, o que "
         "ocorrer primeiro, os registros mais antigos poderão ser eliminados automaticamente. Prazo de retenção ou "
         "espaço de armazenamento superior poderá ser contratado mediante Proposta específica."),
        ("testemunhas, cláusula 23.13", "assinada pelas Partes e testemunhas deste Contrato", "assinada pelas Partes deste Contrato"),
        ("testemunhas, cláusula 23.14", "poderá ser assinado, inclusive pelas testemunhas, de forma manuscrita",
         "poderá ser assinado de forma manuscrita"),
    ],
    "contrato_linepbx.docx": _SEM_TESTEMUNHAS_DO,
    "contrato_linechat.docx": _SEM_TESTEMUNHAS_DO,
}

def aplicar_ajustes(modelo, xml):
    nome = os.path.basename(modelo)
    for rotulo, velho, novo in AJUSTES_MODELO.get(nome, []):
        if velho in xml:
            xml = xml.replace(velho, novo)
        elif novo not in xml:
            raise ValueError(f"{nome}: o texto mudou no modelo ({rotulo}); confira o contrato e o AJUSTES_MODELO do script")
    return xml

# ------------------------------------------------------------------ Termo Único (aceite + assinatura), 20/11/2026
# A proposta não tem assinatura. Os 3 contratos Ingline do modelos_docx.txt ainda terminam com "E por estarem...",
# a data, as assinaturas e as testemunhas: na hora de preencher, o script tira esse fecho e põe no fim do documento
# (no contrato unificado, depois do anexo de SLA) o quadro "Termo Único de Aprovação e Celebração Contratual", no
# padrão do da Line Móvel: aceite da proposta e assinatura do contrato num só ato, com {{NUMERO_PROPOSTA}},
# {{DATA_EXTENSO}}, {{RAZAO_SOCIAL}} e {{CNPJ}}, assinaturas da Ingline e do cliente e sem testemunhas (as menções a
# testemunhas saem das cláusulas pelo AJUSTES_MODELO). Se o modelo já tiver o termo, nada muda.
TERMO_PILULA = "ACEITE DA PROPOSTA E ASSINATURA DO CONTRATO"
TERMO_TITULO = "TERMO ÚNICO DE APROVAÇÃO E CELEBRAÇÃO CONTRATUAL"
TERMO_MODELOS = {   # fonte e tamanho (meios-pontos) do corpo, largura e recuo do texto (twips), anexo depois do fecho, pílula
    "contrato_linepbx_linechat.docx": dict(fonte="Arial", texto=20, largura=9638, recuo=0, fim="ANEXO", pilula=4797),
    "contrato_linepbx.docx": dict(fonte="Montserrat", texto=18, largura=10006, recuo=454, fim=None, pilula=4957),
    "contrato_linechat.docx": dict(fonte="Montserrat", texto=18, largura=10006, recuo=454, fim=None, pilula=4957),
}
T_NAVY, T_PURPLE, T_SLATE, T_MUTED, T_BORDA = "191F52", "7134F2", "4A506A", "8A90A8", "DCDFF3"
T_INGLINE, T_INGLINE_CNPJ = "INGLINE SISTEMAS E TECNOLOGIA LTDA", "48.088.001/0001-66"

def _t_el(tag, attrs=None, filhos=()):
    e = etree.Element(q(tag))
    for k, v in (attrs or {}).items(): e.set(q(k), str(v))
    for f in filhos: e.append(f)
    return e

def _t_rpr(fonte, sz, cor, negrito=False, esp=None):
    # ordem do CT_RPr: rFonts, b, bCs, color, spacing, sz, szCs
    r = _t_el("rPr", None, [_t_el("rFonts", {"ascii": fonte, "hAnsi": fonte, "cs": fonte, "eastAsia": fonte})])
    if negrito: r.append(_t_el("b")); r.append(_t_el("bCs"))
    r.append(_t_el("color", {"val": cor}))
    if esp: r.append(_t_el("spacing", {"val": esp}))
    r.append(_t_el("sz", {"val": sz})); r.append(_t_el("szCs", {"val": sz}))
    return r

def _t_run(t, fonte, sz, cor, **kw):
    r = _t_el("r", None, [_t_rpr(fonte, sz, cor, **kw)])
    if t == "\t": r.append(_t_el("tab"))
    else:
        tt = _t_el("t"); tt.text = t; tt.set("{http://www.w3.org/XML/1998/namespace}space", "preserve"); r.append(tt)
    return r

def _t_par(runs, fonte, sz, jc="center", antes=0, depois=0, linha=None, borda=None, tab_ate=None):
    """borda = (lado, estilo, tamanho, cor); tab_ate = tabulação à direita com linha (para "Nome: ____")."""
    ppr = _t_el("pPr", None, [_t_el("keepNext"), _t_el("keepLines")])   # ordem do CT_PPr
    if borda:
        lado, estilo, tam, cor = borda
        ppr.append(_t_el("pBdr", None, [_t_el(lado, {"val": estilo, "sz": tam, "space": 3, "color": cor})]))
    if tab_ate:
        ppr.append(_t_el("tabs", None, [_t_el("tab", {"val": "right", "leader": "underscore", "pos": tab_ate})]))
    sp = {"before": antes, "after": depois}
    if linha: sp.update({"line": linha, "lineRule": "auto"})
    ppr.append(_t_el("spacing", sp))
    ppr.append(_t_el("ind", {"left": 0, "right": 0, "firstLine": 0}))
    ppr.append(_t_el("jc", {"val": jc}))
    ppr.append(_t_rpr(fonte, sz, T_SLATE))   # marca de parágrafo: o estilo Normal dos modelos é azul/Times
    return _t_el("p", None, [ppr] + list(runs))

def _t_tabela(larguras, linhas, bordas=None, margens=(0, 0, 0, 0), recuo=0, fundo=None, centro=False):
    """linhas = [[conteúdo da 1ª célula, da 2ª, ...], ...]; cada linha não se parte entre páginas."""
    tblpr = _t_el("tblPr", None, [_t_el("tblW", {"w": sum(larguras), "type": "dxa"})])   # ordem do CT_TblPr
    if centro: tblpr.append(_t_el("jc", {"val": "center"}))
    tblpr.append(_t_el("tblInd", {"w": recuo, "type": "dxa"}))
    tblpr.append(bordas if bordas is not None else _t_el("tblBorders", None, [
        _t_el(l, {"val": "nil"}) for l in ("top", "left", "bottom", "right", "insideH", "insideV")]))
    tblpr.append(_t_el("tblLayout", {"type": "fixed"}))
    tblpr.append(_t_el("tblCellMar", None, [_t_el(l, {"w": m, "type": "dxa"})
                                            for l, m in zip(("top", "left", "bottom", "right"), margens)]))
    trs = []
    for cels in linhas:
        tr = _t_el("tr", None, [_t_el("trPr", None, [_t_el("cantSplit")])])
        for w, conteudo in zip(larguras, cels):
            tcpr = _t_el("tcPr", None, [_t_el("tcW", {"w": w, "type": "dxa"})])
            if fundo: tcpr.append(_t_el("shd", {"val": "clear", "color": "auto", "fill": fundo}))
            tr.append(_t_el("tc", None, [tcpr] + list(conteudo)))
        trs.append(tr)
    return _t_el("tbl", None, [tblpr, _t_el("tblGrid", None, [_t_el("gridCol", {"w": w}) for w in larguras])] + trs)

def _t_quadro(cfg):
    f, tx, MAR = cfg["fonte"], cfg["texto"], 400
    det, gap = 14, 640                                       # 7 pt: CNPJ e papel
    col = (cfg["largura"] - 2 * MAR - gap) // 2
    objeto = ("o Contrato de Prestação de Serviços de Licenciamento e Cessão de Uso de Software" +
              (", com o seu Anexo Único," if cfg["fim"] else ""))
    c = [_t_tabela([cfg["pilula"]], [[[_t_par([_t_run(TERMO_PILULA, f, 14, "FFFFFF", negrito=True, esp=16)], f, 14)]]],
                   margens=(45, 0, 45, 0), fundo=T_PURPLE, centro=True),
         _t_par([_t_run(TERMO_TITULO, f, 26, T_NAVY, negrito=True)], f, 26, antes=140, depois=120),
         _t_par([_t_run("Por este termo único, as Partes declaram estar de acordo com a ", f, tx, T_SLATE),
                 _t_run("Proposta Comercial nº {{NUMERO_PROPOSTA}}", f, tx, T_NAVY, negrito=True),   # marcador num run só
                 _t_run(f" e celebram {objeto} nos termos e condições neles previstos. Esta assinatura vale, ao mesmo "
                        "tempo, como aceite da proposta e como assinatura do contrato.", f, tx, T_SLATE)],
                f, tx, jc="both", linha=290, depois=200),
         _t_par([_t_run("Salvador — BA, {{DATA_EXTENSO}}.", f, tx, T_NAVY, negrito=True)], f, tx, antes=40,
                borda=("top", "single", 4, "E4E7F2")),
         _t_par([], f, tx, depois=900)]                      # espaço para assinar
    def parte(nome, cnpj, papel):
        return [_t_par([_t_run(nome, f, 17, T_NAVY, negrito=True)], f, 17, borda=("top", "single", 8, T_NAVY), depois=20),
                _t_par([_t_run(cnpj, f, det, T_MUTED)], f, det, depois=20),
                _t_par([_t_run(papel, f, 12, T_PURPLE, negrito=True, esp=24)], f, 12)]
    c.append(_t_tabela([col, gap, col], [[parte(T_INGLINE, f"CNPJ {T_INGLINE_CNPJ}", "CONTRATADA"), [_t_par([], f, det)],
                                          parte("{{RAZAO_SOCIAL}}", "CNPJ {{CNPJ}}", "CONTRATANTE")]]))
    c.append(_t_par([], f, 8))                               # a célula precisa terminar com parágrafo
    bordas = _t_el("tblBorders", None,                       # faixa roxa em cima, como o degradê do PDF
                   [_t_el("top", {"val": "single", "sz": 24, "space": 0, "color": T_PURPLE})] +
                   [_t_el(l, {"val": "single", "sz": 6, "space": 0, "color": T_BORDA}) for l in ("left", "bottom", "right")] +
                   [_t_el(l, {"val": "nil"}) for l in ("insideH", "insideV")])
    return _t_tabela([cfg["largura"]], [[c]], bordas, (300, MAR, 280, MAR), recuo=cfg["recuo"])

def _t_texto(e):
    return "".join(t.text or "" for t in e.iter(q("t")))

def aplicar_termo(modelo, xml):
    nome = os.path.basename(modelo)
    cfg = TERMO_MODELOS.get(nome)
    if not cfg or TERMO_TITULO in xml or "Termo Único de Aprovação" in xml: return xml
    if etree is None: raise RuntimeError("lxml indisponível: não dá para montar o Termo Único do contrato")
    raiz = etree.fromstring(xml.encode("utf8"))
    body = raiz.find(q("body")); filhos = list(body)
    ini = [i for i, e in enumerate(filhos) if e.tag == q("p") and "por estarem" in _t_texto(e)]
    if len(ini) != 1:
        raise ValueError(f"{nome}: não achei o fecho 'E por estarem...' para trocar pelo Termo Único; confira o modelo")
    ini = ini[0]
    if cfg["fim"]:
        fim = [i for i, e in enumerate(filhos) if i > ini and e.tag == q("p") and _t_texto(e).strip().startswith(cfg["fim"])]
        if not fim: raise ValueError(f"{nome}: anexo não encontrado depois do fecho; confira o modelo")
        fim = fim[0]
    else:
        fim = len(filhos) - 1
        if filhos[fim].tag != q("sectPr"): raise ValueError(f"{nome}: fim do documento inesperado; confira o modelo")
    if any(e.find(f"{q('pPr')}/{q('sectPr')}") is not None for e in filhos[ini:fim]):
        raise ValueError(f"{nome}: quebra de seção no fecho do contrato; confira o modelo")
    for e in filhos[ini:fim]:   # sai o fecho (texto, data, assinaturas, testemunhas); a quebra de página do anexo fica
        if e.tag == q("p") and not _t_texto(e).strip() and any(b.get(q("type")) == "page" for b in e.iter(q("br"))):
            continue
        body.remove(e)
    sect = body.find(q("sectPr"))
    pos = list(body).index(sect) if sect is not None else len(body)
    body.insert(pos, _t_quadro(cfg))                    # o termo fecha o documento (depois do anexo, se houver)
    body.insert(pos + 1, _t_par([], cfg["fonte"], 4))   # parágrafo pequeno depois do quadro (o Word exige antes do sectPr)
    return etree.tostring(raiz, xml_declaration=True, encoding="UTF-8", standalone=True).decode("utf8")

# ------------------------------------------------------------------ partes em quadros (20/11/2026)
# Como no contrato da Line Móvel: o preâmbulo fica curto (nomes, representação e como cada parte passa a ser
# chamada) e os dados de cada parte (empresa, CNPJ e endereço) vão para dois quadros logo abaixo, que o PDF mostra
# lado a lado: "CONTRATADA – PRESTADORA DE SERVIÇOS" e o da contratante ("DADOS DA EMPRESA CONTRATANTE"; no contrato
# unificado, "QUADRO DE IDENTIFICAÇÃO DA CONTRATANTE", com os e-mails, porque as cláusulas 21.2 e 23.1 citam esse
# quadro). Se o modelo já vier assim, nada muda.
PARTES_CONTRATADA = "CONTRATADA – PRESTADORA DE SERVIÇOS"
INGLINE_ENDERECO = "Av. Luís Viana Filho, 6462, torre B, sala 507 — Paralela, Salvador — BA, CEP 41.730-101"
PREAMBULO = {
    "contrato_linepbx_linechat.docx": (
        'Pelo presente instrumento particular de direito, de um lado INGLINE SISTEMAS E TECNOLOGIA LTDA, sociedade '
        'limitada, qualificada no quadro abaixo, neste ato representada por seus procuradores legais, doravante '
        'denominada simplesmente "CONTRATADA" ou "INGLINE", e, de outro lado, a pessoa jurídica qualificada no Quadro '
        'de Identificação abaixo, neste ato representada por seus procuradores legais, doravante denominada '
        'simplesmente "CONTRATANTE":'),
    "contrato_linepbx.docx": (
        "Pelo presente instrumento particular de direito, INGLINE SISTEMAS E TECNOLOGIA LTDA, sociedade limitada, neste "
        "ato representada por seus procuradores legais, doravante denominada simplesmente como \u201cCONTRATADA\u201d ou "
        "\u201cINGLINE\u201d; e {{RAZAO_SOCIAL}}, neste ato representada por seus procuradores legais, doravante denominada "
        "simplesmente como \u201cCONTRATANTE\u201d; ambas qualificadas nos quadros abaixo:"),
}
PREAMBULO["contrato_linechat.docx"] = PREAMBULO["contrato_linepbx.docx"]

def _p_quadro(cfg, titulo, campos):
    """Quadro de uma parte no Word: título numa faixa lilás e pares rótulo | valor."""
    f, tx, larg = cfg["fonte"], cfg["texto"], cfg["largura"] + cfg["recuo"]   # da margem esquerda, como o preâmbulo
    c1 = 2600; c2 = larg - c1
    bordas = _t_el("tblBorders", None, [_t_el(l, {"val": "single", "sz": 4, "space": 0, "color": "C9CEE0"})
                                        for l in ("top", "left", "bottom", "right", "insideH", "insideV")])
    tblpr = _t_el("tblPr", None, [_t_el("tblW", {"w": larg, "type": "dxa"}), _t_el("tblInd", {"w": 0, "type": "dxa"}),
                                  bordas, _t_el("tblLayout", {"type": "fixed"}),
                                  _t_el("tblCellMar", None, [_t_el(l, {"w": m, "type": "dxa"}) for l, m in
                                                             zip(("top", "left", "bottom", "right"), (50, 110, 50, 110))])])
    def cel(w, par, fundo=None, span=1):
        tcpr = _t_el("tcPr", None, [_t_el("tcW", {"w": w, "type": "dxa"})])   # ordem do CT_TcPr: tcW, gridSpan, shd
        if span > 1: tcpr.append(_t_el("gridSpan", {"val": span}))
        if fundo: tcpr.append(_t_el("shd", {"val": "clear", "color": "auto", "fill": fundo}))
        return _t_el("tc", None, [tcpr, par])
    def linha(*cels):
        return _t_el("tr", None, [_t_el("trPr", None, [_t_el("cantSplit")])] + list(cels))
    trs = [linha(cel(larg, _t_par([_t_run(titulo, f, tx - 2, T_PURPLE, negrito=True, esp=12)], f, tx - 2, jc="left"),
                     "EFEBFE", 2))]
    for rot, val in campos:
        trs.append(linha(cel(c1, _t_par([_t_run(rot, f, tx, T_SLATE)], f, tx, jc="left"), "F6F8FF"),
                         cel(c2, _t_par([_t_run(val, f, tx, T_NAVY, negrito=True)], f, tx, jc="left"))))
    return _t_el("tbl", None, [tblpr, _t_el("tblGrid", None, [_t_el("gridCol", {"w": c1}), _t_el("gridCol", {"w": c2})])] + trs)

def aplicar_partes(modelo, xml):
    import copy
    nome = os.path.basename(modelo)
    cfg = TERMO_MODELOS.get(nome)
    if not cfg or nome not in PREAMBULO or PARTES_CONTRATADA in xml: return xml
    if etree is None: raise RuntimeError("lxml indisponível: não dá para montar os quadros das partes do contrato")
    raiz = etree.fromstring(xml.encode("utf8"))
    body = raiz.find(q("body")); filhos = list(body)
    txt = lambda e: _t_texto(e).strip()
    pre = [i for i, e in enumerate(filhos) if e.tag == q("p") and txt(e).startswith("Pelo presente instrumento particular de direito")]
    if len(pre) != 1:
        raise ValueError(f"{nome}: não achei o preâmbulo 'Pelo presente instrumento...' para montar os quadros das partes; confira o modelo")
    i = pre[0]
    # parágrafo novo com a formatação do preâmbulo antigo (um trecho só, para o {{RAZAO_SOCIAL}} ser preenchido)
    novo = copy.deepcopy(filhos[i])
    rpr = next((r.find(q("rPr")) for r in filhos[i].iter(q("r")) if r.find(q("rPr")) is not None), None)
    for x in list(novo):
        if x.tag != q("pPr"): novo.remove(x)
    run = _t_el("r", None, [copy.deepcopy(rpr)] if rpr is not None else [])
    t = _t_el("t"); t.text = PREAMBULO[nome]; t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve"); run.append(t)
    novo.append(run)
    contratada = _p_quadro(cfg, PARTES_CONTRATADA, [("Empresa", T_INGLINE), ("CNPJ", T_INGLINE_CNPJ), ("Endereço", INGLINE_ENDERECO)])
    campos = [("Empresa", "{{RAZAO_SOCIAL}}"), ("CNPJ", "{{CNPJ}}"), ("Endereço", "{{ENDERECO}}")]
    espaco = lambda: _t_par([], cfg["fonte"], cfg["texto"], depois=80)   # o Word junta duas tabelas seguidas
    if cfg["fim"]:   # unificado: o "Quadro de Identificação da Contratante" (citado nas cláusulas 21.2 e 23.1) vira o 2º quadro
        ini = [k for k, e in enumerate(filhos) if e.tag == q("p") and txt(e) == "QUADRO DE IDENTIFICAÇÃO DA CONTRATANTE"]
        if len(ini) != 1 or ini[0] > i:
            raise ValueError(f"{nome}: não achei o 'QUADRO DE IDENTIFICAÇÃO DA CONTRATANTE' antes do preâmbulo; confira o modelo")
        ini = ini[0]
        conf = [e for e in filhos[ini:i] if e.tag == q("p") and txt(e).startswith("A configuração técnica contratada")]
        quadro = [e for e in filhos[ini:i] if e.tag == q("tbl") and "IDENTIFICAÇÃO DA CONTRATANTE" in txt(e)]
        outro = filhos[i + 1] if i + 1 < len(filhos) else None
        if len(conf) != 1 or len(quadro) != 1 or outro is None or "pessoa jurídica qualificada no Quadro de Identificação" not in txt(outro):
            raise ValueError(f"{nome}: o quadro de identificação ou o preâmbulo mudou no modelo; confira o contrato")
        for e in filhos[ini:i + 2]:
            body.remove(e)
        contratante = _p_quadro(cfg, "QUADRO DE IDENTIFICAÇÃO DA CONTRATANTE", campos + [
            ("E-mail para comunicações", "{{EMAIL_COMUNICACOES}}"), ("E-mail do setor financeiro", "{{EMAIL_FINANCEIRO}}")])
        novos = [novo, contratada, espaco(), contratante, espaco(), conf[0]]
        pos = ini
    else:
        body.remove(filhos[i])
        novos = [novo, contratada, espaco(), _p_quadro(cfg, "DADOS DA EMPRESA CONTRATANTE", campos), espaco()]
        pos = i
    for k, e in enumerate(novos):
        body.insert(pos + k, e)
    return etree.tostring(raiz, xml_declaration=True, encoding="UTF-8", standalone=True).decode("utf8")

def preencher_contrato(modelo, valores, destino_docx):
    faltando = set()
    with zipfile.ZipFile(modelo) as zin, zipfile.ZipFile(destino_docx, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if item.filename.endswith("/"): continue   # pastas no zip atrapalham o OneDrive/SharePoint
            dados = zin.read(item.filename)
            if _parte_editavel(item.filename):
                xml = dados.decode("utf8")
                if item.filename == "word/document.xml":
                    xml = aplicar_ajustes(modelo, xml)
                    xml = aplicar_termo(modelo, xml)
                    xml = aplicar_partes(modelo, xml)
                for k, v in valores.items():
                    xml = xml.replace("{{" + k + "}}", escape(v))
                faltando.update(re.findall(r"\{\{\w+\}\}", xml))
                dados = xml.encode("utf8")
            zout.writestr(item, dados)
    if faltando: raise ValueError(f"Marcadores não preenchidos no contrato: {sorted(faltando)}")


# ------------------------------------------------------------------ paginação do contrato
# Evita frases partidas entre páginas, títulos órfãos e buracos por "enter" manual.
# Aplicado ao contrato já preenchido, então vale mesmo se o modelo for editado no Word depois.
try:
    from lxml import etree
except ImportError:  # sem lxml o contrato sai sem o ajuste, mas sai
    etree = None

WNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
def q(t): return f"{{{WNS}}}{t}"

# ordem do CT_PPrBase (o Word exige a sequência)
ORDEM = ["pStyle","keepNext","keepLines","pageBreakBefore","framePr","widowControl","numPr",
 "suppressLineNumbers","pBdr","shd","tabs","suppressAutoHyphens","kinsoku","wordWrap","overflowPunct",
 "topLinePunct","autoSpaceDE","autoSpaceDN","bidi","adjustRightInd","snapToGrid","spacing","ind",
 "contextualSpacing","mirrorIndents","suppressOverlap","jc","textDirection","textAlignment",
 "textboxTightWrap","outlineLvl","divId","cnfStyle","rPr","sectPr","pPrChange"]
POS = {n: i for i, n in enumerate(ORDEM)}

RE_TITULO = re.compile(r"^(\d+[.\s]*)?(CLÁUSULA|CLAUSULA|ANEXO)\b", re.I)

def texto_par(p):
    # só o texto do próprio parágrafo (sem parágrafos aninhados de caixas de texto)
    out = []
    for t in p.iter(q("t")):
        anc = t.getparent()
        while anc is not None and anc.tag != q("p"): anc = anc.getparent()
        if anc is p: out.append(t.text or "")
    return "".join(out).strip()

def inserir(ppr, nome):
    if ppr.find(q(nome)) is not None: return
    novo = etree.Element(q(nome))
    alvo = POS[nome]
    for i, filho in enumerate(ppr):
        local = etree.QName(filho).localname
        if POS.get(local, 999) > alvo:
            ppr.insert(i, novo); return
    ppr.append(novo)


def limpar_quebras(body, cont):
    """Remove <w:br/> no início/fim de parágrafo (usados como 'enter' para empurrar texto).
    Mantém as quebras no meio do texto, que são intencionais (ex.: título em 2 linhas)."""
    for p in body.iter(q("p")):
        itens = []
        for el in p.iter(q("t"), q("br")):
            anc = el.getparent()
            while anc is not None and anc.tag != q("p"): anc = anc.getparent()
            if anc is not p: continue
            if el.tag == q("br") and el.get(q("type")) not in (None, "textWrapping"): continue
            if el.tag == q("t") and not (el.text or "").strip(): continue
            itens.append(el)
        for i, el in enumerate(itens):
            if el.tag != q("br"): continue
            antes = any(x.tag == q("t") for x in itens[:i])
            depois = any(x.tag == q("t") for x in itens[i+1:])
            if not antes or not depois:
                el.getparent().remove(el); cont["br"] += 1

def ajustar(xml_bytes, cont):
    raiz = etree.fromstring(xml_bytes)
    body = raiz.find(q("body"))
    limpar_quebras(body, cont)
    for p in body.iter(q("p")):
        ppr = p.find(q("pPr"))
        if ppr is None:
            ppr = etree.SubElement(p, q("pPr")); p.remove(ppr); p.insert(0, ppr)
        wc = ppr.find(q("widowControl"))
        if wc is not None and wc.get(q("val")) in ("0", "false", "off"):
            ppr.remove(wc); cont["widow"] += 1
        inserir(ppr, "keepLines"); cont["keepLines"] += 1
        t = texto_par(p)
        curto_maiusculo = len(t) <= 60 and t == t.upper() and re.search(r"[A-ZÀ-Ú]", t)
        if t and (RE_TITULO.match(t) or t.endswith(":") or re.match(r"^(Para a|Endereço)\b", t)
                  or curto_maiusculo):
            inserir(ppr, "keepNext"); cont["keepNext"] += 1
    # --- espaçamento padronizado (mesma convenção do contrato unificado) -------------
    def vazio(e):
        return (e.tag == q("p") and not texto_par(e) and not list(e.iter(q("drawing")))
                and not list(e.iter(q("pict"))) and not list(e.iter(q("sectPr")))
                and not any(b.get(q("type")) == "page" for b in e.iter(q("br"))))
    # 1) remove linhas vazias logo antes e logo depois de títulos de cláusula
    filhos = list(body)
    for i, p in enumerate(filhos):
        if p.tag != q("p") or not RE_TITULO.match(texto_par(p)): continue
        for j in list(range(i - 1, -1, -1)):
            if vazio(filhos[j]) and filhos[j].getparent() is body:
                body.remove(filhos[j]); cont["vazios"] += 1
            else: break
        for j in range(i + 1, len(filhos)):
            if vazio(filhos[j]) and filhos[j].getparent() is body:
                body.remove(filhos[j]); cont["vazios"] += 1
            else: break
        # título: 16 pt antes, 7 pt depois; ignora o "espaçamento contextual" do estilo
        ppr = p.find(q("pPr"))
        inserir(ppr, "spacing"); sp = ppr.find(q("spacing"))
        sp.set(q("before"), "320"); sp.set(q("after"), "140")
        inserir(ppr, "contextualSpacing"); ppr.find(q("contextualSpacing")).set(q("val"), "0")
    # 2) sequências de linhas vazias viram uma só
    anterior_vazio = False
    for e in list(body):
        if vazio(e):
            if anterior_vazio:
                body.remove(e); cont["vazios"] += 1
            anterior_vazio = True
        else:
            anterior_vazio = False
    # propaga keepNext por linhas vazias restantes após parágrafos keepNext (ex.: "Para a ...:")
    irmaos = [e for e in body if e.tag == q("p")]
    for i, p in enumerate(irmaos):
        ppr = p.find(q("pPr"))
        if ppr is None or ppr.find(q("keepNext")) is None: continue
        j = i + 1
        while j < len(irmaos) and not texto_par(irmaos[j]) and not list(irmaos[j].iter(q("drawing"))):
            inserir(irmaos[j].find(q("pPr")), "keepNext"); cont["keepNext"] += 1; j += 1
    for tr in body.iter(q("tr")):
        trpr = tr.find(q("trPr"))
        if trpr is None:
            trpr = etree.Element(q("trPr"))
            idx = 1 if len(tr) and tr[0].tag == q("tblPrEx") else 0
            tr.insert(idx, trpr)
        if trpr.find(q("cantSplit")) is None:
            etree.SubElement(trpr, q("cantSplit")); cont["cantSplit"] += 1
    # tabelas curtas (até 10 linhas) ficam inteiras numa página: keepNext em todas as linhas menos a última
    for tbl in body.iter(q("tbl")):
        linhas = [tr for tr in tbl if tr.tag == q("tr")]
        if len(linhas) > 10: continue
        for tr in linhas[:-1]:
            for p in tr.iter(q("p")):
                ppr = p.find(q("pPr"))
                if ppr is None:
                    ppr = etree.Element(q("pPr")); p.insert(0, ppr)
                inserir(ppr, "keepNext")
        cont["tabelas_inteiras"] += 1
    return etree.tostring(raiz, xml_declaration=True, encoding="UTF-8", standalone=True)


def ajustar_paginacao(caminho_docx):
    if etree is None:
        print("[aviso] lxml indisponível; contrato sem ajuste de paginação"); return
    cont = dict(tabelas_inteiras=0, vazios=0, br=0, widow=0, keepLines=0, keepNext=0, cantSplit=0)
    tmp = caminho_docx + ".tmp"
    with zipfile.ZipFile(caminho_docx) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            dados = zin.read(item.filename)
            if item.filename == "word/document.xml":
                dados = ajustar(dados, cont)
            zout.writestr(item, dados)
    shutil.move(tmp, caminho_docx)

def docx_para_pdf(docx, pasta):
    skill = "/mnt/skills/public/docx/scripts/office/soffice.py"
    if os.path.exists(skill):
        cmd = [sys.executable, skill, "--headless", "--convert-to", "pdf", "--outdir", pasta, docx]
    else:
        exe = shutil.which("soffice") or shutil.which("libreoffice")
        if not exe: raise RuntimeError("LibreOffice não encontrado para converter o contrato em PDF")
        cmd = [exe, "--headless", "--convert-to", "pdf", "--outdir", pasta, docx]
    subprocess.run(cmd, check=True, capture_output=True, timeout=180)
    pdf = os.path.join(pasta, os.path.splitext(os.path.basename(docx))[0] + ".pdf")
    if not os.path.exists(pdf): raise RuntimeError("Falha ao converter contrato para PDF")
    return pdf

def sem_risco(modelo, marcadores, pasta):
    """Cópia do .docx sem tachado nos runs que contêm os marcadores (usado quando não há desconto)."""
    destino = os.path.join(pasta, "sem_risco_" + os.path.basename(modelo))
    with zipfile.ZipFile(modelo) as zin, zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            dados = zin.read(item.filename)
            if item.filename == "word/document.xml" and etree is not None:
                raiz = etree.fromstring(dados)
                for r in raiz.iter(q("r")):
                    txt = "".join(t.text or "" for t in r.iter(q("t")))
                    if any(m in txt for m in marcadores):
                        rpr = r.find(q("rPr"))
                        if rpr is not None:
                            for tag in ("strike", "dstrike"):
                                for e in rpr.findall(q(tag)): rpr.remove(e)
                dados = etree.tostring(raiz, xml_declaration=True, encoding="UTF-8", standalone=True)
            zout.writestr(item, dados)
    return destino

# ------------------------------------------------------------------ contrato no tema da proposta (20/11/2026)
# O PDF do contrato sai do .docx já preenchido, parágrafo por parágrafo, no visual da proposta (HTML + CSS impressos
# pelo Chrome, como o contrato da Line Móvel): abertura escura com a logo, cláusulas com o número num círculo em
# degradê, itens e alíneas com a numeração em azul e roxo, tabelas no padrão da proposta, Termo Único no fim e
# cabeçalho e rodapé com "Página X de Y". O .docx continua sendo entregue, com o mesmo texto, para ajustes no Word.
# O script confere palavra por palavra (numeração automática do Word incluída): se faltar ou sobrar texto no PDF,
# para com o erro "O texto do contrato no PDF não bate com o .docx". Sem Chrome/Playwright, o contrato sai no
# layout do Word (LibreOffice) e o resumo avisa.
ROTULO_CONTRATO = {"ambos": "Contrato LinePBX e LineChat", "pbx": "Contrato LinePBX", "chat": "Contrato LineChat"}
ORD_UN = {"PRIMEIRA": 1, "SEGUNDA": 2, "TERCEIRA": 3, "QUARTA": 4, "QUINTA": 5, "SEXTA": 6, "SÉTIMA": 7,
          "OITAVA": 8, "NONA": 9}
ORD_DZ = {"DÉCIMA": 10, "VIGÉSIMA": 20, "TRIGÉSIMA": 30}
RE_C_CLAUSULA = re.compile(r"^(CLÁUSULA\s+([A-ZÀ-Ú]+(?:\s+[A-ZÀ-Ú]+)?|\d+))\s+[–—-]\s+(.+)$", re.S)
RE_C_ANEXO = re.compile(r"^(ANEXO\s+[A-ZÀ-Ú]+)\s*[–—-]\s*(.+)$")
RE_C_ITEM = re.compile(r"^(\d+(?:\.\d+)+\.?)\s+")
RE_C_ALINEA = re.compile(r"^([a-z]\))\s+")
RE_C_NAO_QUEBRA = re.compile(r"(?<![\w./-])([\w.]+(?:[-/][\w.]+)+)(?![\w-])")
RE_C_MAIUSCULA = re.compile(r"(?<![\w&;])([A-ZÀ-Ú]{4,})(?![\w;])")   # nomes em caixa alta (INGLINE, CONTRATANTE)

# ---- numeração automática do Word (numbering.xml), na ordem do documento
def _n_val(el, tag):
    x = el.find(q(tag)) if el is not None else None
    return x.get(q("val")) if x is not None else None

def _n_fmt(n, fmt):
    if fmt in ("decimal", None): return str(n)
    if fmt == "decimalZero": return f"{n:02d}"
    if fmt in ("lowerLetter", "upperLetter"):
        s = chr(ord("a") + (n - 1) % 26) * ((n - 1) // 26 + 1)
        return s if fmt == "lowerLetter" else s.upper()
    if fmt in ("lowerRoman", "upperRoman"):
        s, v = "", n
        for k, r in ((1000, "m"), (900, "cm"), (500, "d"), (400, "cd"), (100, "c"), (90, "xc"), (50, "l"),
                     (40, "xl"), (10, "x"), (9, "ix"), (5, "v"), (4, "iv"), (1, "i")):
            while v >= k: s += r; v -= k
        return s if fmt == "lowerRoman" else s.upper()
    return None

def numeracao_word(z, doc):
    """Rótulos que o Word mostra na frente dos parágrafos numerados ("2.1", "a.", "•"): {elemento w:p: rótulo}.
    Conferido com o LibreOffice nos 3 contratos (nov/2026)."""
    avisos = []
    if "word/numbering.xml" not in z.namelist(): return {}, avisos
    nb = etree.fromstring(z.read("word/numbering.xml"))
    st = etree.fromstring(z.read("word/styles.xml")) if "word/styles.xml" in z.namelist() else None
    absn = {a.get(q("abstractNumId")): a for a in nb.findall(q("abstractNum"))}
    nums = {n.get(q("numId")): n for n in nb.findall(q("num"))}
    estilos = {s.get(q("styleId")): s for s in st.findall(q("style"))} if st is not None else {}
    def num_estilo(sid, vistos=()):
        s = estilos.get(sid)
        if s is None or sid in vistos: return None, None
        npr = s.find(f"{q('pPr')}/{q('numPr')}")
        if npr is not None: return _n_val(npr, "numId"), _n_val(npr, "ilvl")
        b = _n_val(s, "basedOn")
        return num_estilo(b, vistos + (sid,)) if b else (None, None)
    def nivel(num_id, k):
        n = nums[num_id]
        for o in n.findall(q("lvlOverride")):
            if o.get(q("ilvl")) == str(k) and o.find(q("lvl")) is not None: return o.find(q("lvl"))
        a = absn.get(_n_val(n, "abstractNumId"))
        for l in (a.findall(q("lvl")) if a is not None else []):
            if l.get(q("ilvl")) == str(k): return l
        return None
    cont, usados, rot = {}, set(), {}
    for p in doc.iter(q("p")):
        ppr = p.find(q("pPr"))
        npr = ppr.find(q("numPr")) if ppr is not None else None
        num_id, ilvl = (_n_val(npr, "numId"), _n_val(npr, "ilvl")) if npr is not None else (None, None)
        if num_id is None and ppr is not None and _n_val(ppr, "pStyle"):
            s_num, s_ilvl = num_estilo(_n_val(ppr, "pStyle"))
            num_id = s_num; ilvl = ilvl if ilvl is not None else s_ilvl
        if not num_id or num_id == "0" or num_id not in nums: continue
        ilvl = int(ilvl or 0)
        c = cont.setdefault(_n_val(nums[num_id], "abstractNumId"), {})
        if num_id not in usados:
            usados.add(num_id)
            for o in nums[num_id].findall(q("lvlOverride")):
                so = o.find(q("startOverride"))
                if so is not None:
                    k = int(o.get(q("ilvl"))); c.pop(k, None); c[("ini", k)] = int(so.get(q("val")))
        def ini(k):
            l = nivel(num_id, k); s = _n_val(l, "start") if l is not None else None
            return c.get(("ini", k), int(s) if s is not None else 0)
        c[ilvl] = c[ilvl] + 1 if ilvl in c else ini(ilvl)
        for k in [k for k in c if isinstance(k, int) and k > ilvl]:
            l = nivel(num_id, k); r = _n_val(l, "lvlRestart") if l is not None else None
            if r is None or int(r) > ilvl: del c[k]
        l = nivel(num_id, ilvl)
        if l is None: continue
        fmt, txt = _n_val(l, "numFmt") or "decimal", _n_val(l, "lvlText") or ""
        if fmt == "bullet": rot[p] = "•"; continue
        legal = l.find(q("isLgl")) is not None
        def troca(m):
            k = int(m.group(1)) - 1
            lk = nivel(num_id, k)
            f = "decimal" if legal else (_n_val(lk, "numFmt") if lk is not None else "decimal")
            r = _n_fmt(c.get(k, ini(k)), f)
            if r is None:
                avisos.append(f"contrato: numeração '{f}' mostrada como número"); r = str(c.get(k, ini(k)))
            return r
        rot[p] = "" if fmt == "none" else re.sub(r"%(\d)", troca, txt)
    return rot, avisos

# ---- leitura do .docx
def _c_dono(x):
    a = x.getparent()
    while a is not None and a.tag != q("p"): a = a.getparent()
    return a

def _c_seg(p):
    """Trechos do próprio parágrafo (sem caixas de texto): [texto, negrito, itálico, sublinhado]."""
    segs = []
    for r in p.iter(q("r")):
        if _c_dono(r) is not p: continue
        rpr = r.find(q("rPr"))
        def liga(tag):
            x = rpr.find(q(tag)) if rpr is not None else None
            return x is not None and (x.get(q("val")) or "1").lower() not in ("0", "false", "none", "off")
        partes = []
        for ch in r:
            if ch.tag == q("t"): partes.append(ch.text or "")
            elif ch.tag == q("tab"): partes.append("\t")
            elif ch.tag in (q("br"), q("cr")) and ch.get(q("type")) not in ("page", "column"): partes.append("\n")
            elif ch.tag == q("noBreakHyphen"): partes.append("-")
        t = "".join(partes)
        if t: segs.append([t, liga("b"), liga("i"), liga("u")])
    return segs

def _c_txt(segs): return "".join(s[0] for s in segs)

def _c_aparar(segs):
    segs = [list(s) for s in segs]
    while segs and not segs[0][0].strip(): segs.pop(0)
    while segs and not segs[-1][0].strip(): segs.pop()
    if segs:
        segs[0][0] = segs[0][0].lstrip(); segs[-1][0] = segs[-1][0].rstrip()
    return segs

def _c_cortar(segs, n):
    a, b, k = [], [], 0
    for s in segs:
        t = s[0]
        if k + len(t) <= n: a.append(s)
        elif k >= n: b.append(s)
        else: a.append([t[:n - k]] + s[1:]); b.append([t[n - k:]] + s[1:])
        k += len(t)
    return a, b

def _c_linhas(segs):
    """Divide os trechos nas quebras de linha manuais."""
    out, atual = [], []
    for t, *f in segs:
        partes = t.split("\n")
        for i, pt in enumerate(partes):
            if i: out.append(atual); atual = []
            if pt: atual.append([pt] + f)
    out.append(atual)
    return out

def _c_sem_negrito(segs): return [[s[0], False] + s[2:] for s in segs]

def _c_todo_negrito(segs):
    vis = [s for s in segs if s[0].strip()]
    return bool(vis) and all(s[1] for s in vis)

def _c_html(segs):
    out = []
    for t, b, i, u in segs:
        h = escape(re.sub(r"[ \t]+", " ", t))
        h = RE_C_NAO_QUEBRA.sub(lambda m: f'<span class="nw">{m.group(1)}</span>' if re.search(r"\d", m.group(1))
                                else m.group(1), h)   # CNPJ, CEP, telefone, nº da proposta: sem quebra no meio
        h = RE_C_MAIUSCULA.sub(r'<span class="nh">\1</span>', h)   # palavra em caixa alta não leva hífen
        for a in ("R$", "nº", "n°", "§", "art."):
            h = h.replace(a + " ", a + "&nbsp;")
        h = h.replace("\n", "<br>\n")
        if b: h = f"<b>{h}</b>"
        if i: h = f"<i>{h}</i>"
        if u: h = f"<u>{h}</u>"
        out.append(h)
    return "".join(out)

def _c_centro(p):
    ppr = p.find(q("pPr"))
    return _n_val(ppr, "jc") == "center" if ppr is not None else False

def _c_corpo(raiz):
    """Filhos do corpo (parágrafos e tabelas), abrindo os controles de conteúdo."""
    out = []
    for el in raiz.find(q("body")):
        if el.tag == q("sdt"):
            sc = el.find(q("sdtContent"))
            out += [x for x in (sc if sc is not None else []) if x.tag in (q("p"), q("tbl"))]
        elif el.tag in (q("p"), q("tbl")):
            out.append(el)
    return out

def _c_celulas(tr):
    out = []
    for tc in tr.findall(q("tc")):
        gs = tc.find(f"{q('tcPr')}/{q('gridSpan')}")
        out.append(([_c_seg(p) for p in tc.findall(q("p"))], int(gs.get(q("val")) or 1) if gs is not None else 1))
    return out

def _c_cel_html(paras):
    return "<br>\n".join(h for h in (_c_html(_c_aparar(p)) for p in paras) if h)

def _c_texto_tabela(tbl):
    return " ".join(_c_txt(_c_seg(p)) for p in tbl.iter(q("p")))

def _c_tabela_html(tbl):
    rows = [_c_celulas(tr) for tr in tbl.findall(q("tr"))]
    rows = [r for r in rows if any(_c_txt(s).strip() for ps, _ in r for s in ps)]
    if not rows: return ""
    ncol = max(sum(sp for _, sp in r) for r in rows)
    cap = ""
    if len(rows[0]) == 1 and ncol > 1 and len(rows) > 1:     # 1ª linha numa célula só: título da tabela
        cap = f'<div class="cap">{_c_cel_html(rows[0][0][0])}</div>\n'
        rows = rows[1:]
    cab, corpo = rows[0], rows[1:]
    def linha(r, tag):
        cel = []
        for paras, sp in r:
            cs = f' colspan="{sp}"' if sp > 1 else ""
            cel.append(f"<{tag}{cs}>{_c_cel_html(paras)}</{tag}>")
        return f"<tr>{chr(10).join(cel)}</tr>"
    return (f'{cap}<div class="tbw"><table class="ctb"><thead>{linha(cab, "th")}</thead>\n'
            f'<tbody>{chr(10).join(linha(r, "td") for r in corpo)}</tbody></table></div>')

def _c_parte_card(tbl):
    """Quadro de uma parte (título | rótulo e valor), como card; os quadros seguidos ficam lado a lado."""
    rows = [_c_celulas(tr) for tr in tbl.findall(q("tr"))]
    h, campos = "", []
    for r in rows:
        if len(r) == 1:
            h = f'<div class="h">{_c_cel_html([_c_sem_negrito(x) for x in r[0][0]])}</div>'
        else:
            campos.append(f"<div><dt>{_c_cel_html([_c_sem_negrito(x) for x in r[0][0]])}</dt>\n"
                          f"<dd>{_c_cel_html([_c_sem_negrito(x) for x in r[1][0]])}</dd></div>")
    return f'<div class="pc">{h}\n<dl>{chr(10).join(campos)}</dl></div>'

def _c_eh_quadro_id(tbl):
    rows = [_c_celulas(tr) for tr in tbl.findall(q("tr"))]
    return len(rows) >= 3 and len(rows[0]) == 1 and all(len(r) == 2 for r in rows[1:])

def _c_termo_html(tbl):
    """Quadro do Termo Único (montado pelo aplicar_termo): pílula, título, texto, data e assinaturas."""
    cel = tbl.find(q("tr")).find(q("tc"))
    h = []
    for el in cel:
        if el.tag == q("tbl"):
            txt = _c_texto_tabela(el).strip()
            if txt == TERMO_PILULA:
                h.append(f'<div class="pl">{escape(txt)}</div>'); continue
            blocos = []
            for tr in el.findall(q("tr")):
                for paras, _ in _c_celulas(tr):
                    ps = [p for p in (_c_aparar(x) for x in paras) if _c_txt(p).strip()]
                    if not ps: continue
                    linhas = []
                    for k, p in enumerate(ps):
                        t = _c_txt(p).strip()
                        if t in ("CONTRATADA", "CONTRATANTE"): linhas.append(f'<span class="role">{_c_html(_c_sem_negrito(p))}</span>')
                        elif k == 0: linhas.append(f"<b>{_c_html(_c_sem_negrito(p))}</b>")
                        else: linhas.append(f"<span>{_c_html(p)}</span>")
                    blocos.append(f'<div class="sg">{chr(10).join(linhas)}</div>')
            h.append(f'<div class="assin">{chr(10).join(blocos)}</div>')
        elif el.tag == q("p"):
            segs = _c_aparar(_c_seg(el)); t = _c_txt(segs).strip()
            if not t: continue
            if t == TERMO_TITULO: h.append(f"<h2>{_c_html(_c_sem_negrito(segs))}</h2>")
            elif t.startswith("Salvador"): h.append(f'<p class="dt">{_c_html(_c_sem_negrito(segs))}</p>')
            else: h.append(f'<p class="tt">{_c_html(segs)}</p>')
    return f'<section class="termo">{chr(10).join(h)}</section>'

def _c_numero_clausula(m):
    w = m.group(2).split()
    if w[0].isdigit(): return int(w[0])
    if all(x in ORD_UN or x in ORD_DZ for x in w):
        return sum(ORD_UN.get(x, 0) + ORD_DZ.get(x, 0) for x in w)
    return None

def contrato_html(docx_path, d, chave, assets):
    """HTML do contrato no tema da proposta, lido do .docx preenchido. Devolve (html, avisos)."""
    z = zipfile.ZipFile(docx_path)
    raiz = etree.fromstring(z.read("word/document.xml"))
    rot, avisos = numeracao_word(z, raiz)
    els = _c_corpo(raiz)
    saida, segura, partes, cards = [], [], [], []
    estado = {"aberto": False, "clausula": False, "anexo": False, "ultimo": "", "num": None}
    titulo = []

    def emite(h, titulo_=False):
        """Títulos esperam o bloco seguinte (não ficam sozinhos no pé da página). Bloco longo pode quebrar
        entre páginas (com 2 linhas de cada lado), para não abrir buraco no fim da página."""
        if titulo_: segura.append(h); return
        longo = bool(re.match(r'^<(div|p) class="(it|al|pp|alc)\b', h)) and len(re.sub(r"<[^>]+>", "", h)) > 520
        if longo: h = re.sub(r'^<(div|p) class="', r'<\1 class="longo ', h, count=1)
        if segura and not longo:
            saida.append('<div class="kp">' + "\n".join(segura) + "\n" + h + "</div>"); segura.clear()
        else:
            solta(); saida.append(h)

    def solta():
        if segura: saida.append("\n".join(segura)); segura.clear()

    def fecha_partes():
        if partes:
            emite('<div class="partes">' + "".join(
                f'<div class="parte"><div class="h">{c[0]}</div>\n' + "\n".join(f"<p>{x}</p>" for x in c[1]) + "</div>\n"
                for c in partes) + "</div>")
            partes.clear()

    def fecha_cards():
        if cards:
            emite('<div class="qid">' + "\n".join(cards) + "</div>"); cards.clear()

    def abre():
        if estado["aberto"]: return
        t = " ".join(titulo)
        m = re.match(r"^(.*?)\s+([–—-])\s+([^–—-]+)$", t)
        h1 = f'{m.group(1)} <span class="pr">{m.group(2)} {m.group(3)}</span>' if m else t
        logo = f'<img class="lg deco" src="{assets["logo_branco"]}" alt="">' if assets.get("logo_branco") else ""
        emite(f'<header class="abre">{logo}<div class="ey deco">Ingline Systems · Contrato</div>\n'
              f'<h1>{h1}</h1>\n<div class="nr deco">Proposta {escape(d["numero_proposta"])} · {escape(d["cliente"])}</div></header>')
        estado["aberto"] = True

    for el in els:
        if el.tag == q("tbl"):
            txt = _c_texto_tabela(el)
            if TERMO_PILULA in txt and TERMO_TITULO in txt:
                fecha_cards(); fecha_partes(); solta(); saida.append(_c_termo_html(el)); estado["ultimo"] = "termo"; continue
            abre(); fecha_partes()
            if not estado["clausula"] and _c_eh_quadro_id(el):
                cards.append(_c_parte_card(el)); estado["ultimo"] = "quadro"; continue
            fecha_cards()
            classe = "tw" if estado["clausula"] and not estado["anexo"] else "tw top"
            emite(f'<div class="{classe}">{_c_tabela_html(el)}</div>')
            estado["ultimo"] = "tabela"; continue
        segs = _c_aparar(_c_seg(el))
        t = _c_txt(segs).strip()
        r = rot.get(el)
        if not t: continue
        fecha_cards()
        # antes da 1ª cláusula: título (centralizado e em negrito), quadro de identificação e preâmbulo
        if not estado["clausula"] and not RE_C_CLAUSULA.match(t):
            if not estado["aberto"] and _c_centro(el) and _c_todo_negrito(segs) and not r:
                titulo.append(" ".join(_c_html(_c_sem_negrito(l)) for l in _c_linhas(segs) if l)); continue
            abre()
            if _c_todo_negrito(segs) and t.upper() == t:
                emite(f'<h3 class="lbl">{_c_html(_c_sem_negrito(segs))}</h3>', titulo_=True)
            else:
                emite(f'<p class="intro">{_c_html(segs)}</p>')
            continue
        m = RE_C_ANEXO.match(t)
        if m and not r:
            fecha_partes(); solta(); estado["anexo"] = True
            saida.append(f'<header class="axh"><div class="ey">{escape(m.group(1))}</div>\n<h1>{escape(m.group(2))}</h1>'
                         f'\n<div class="nr deco">Proposta {escape(d["numero_proposta"])} · {escape(d["cliente"])}</div></header>')
            estado["ultimo"] = "anexo"; continue
        linhas = _c_linhas(segs)
        m = RE_C_CLAUSULA.match(_c_txt(linhas[0]).strip())
        if m:
            abre(); fecha_partes()
            estado["clausula"] = True
            n = _c_numero_clausula(m)
            if r:   # numeração automática ("1.", "2."...): tem de bater com o ordinal do título
                nr = re.sub(r"\D", "", r)
                if n is not None and nr and int(nr) != n:
                    avisos.append(f"contrato: a {m.group(1).title()} está numerada como {r} no Word")
                if n is None and nr: n = int(nr)
            estado["num"] = n
            bdg = f"{n:02d}" if n is not None else "•"
            emite(f'<div class="cl"><span class="bdg deco">{bdg}</span>\n<div><span class="k">{escape(m.group(1))}</span>\n'
                  f'<h2>{escape(m.group(3).strip())}</h2></div></div>', titulo_=True)
            resto = [s for l in linhas[1:] for s in (l + [["\n", False, False, False]])][:-1] if len(linhas) > 1 else []
            resto = _c_aparar(resto)
            if _c_txt(resto).strip():
                emite(f'<p class="pp">{_c_html(resto)}</p>'); estado["ultimo"] = "pp"
            else:
                estado["ultimo"] = "titulo"
            continue
        if r is not None and r != "":
            fecha_partes()
            if r == "•" or re.fullmatch(r"[a-zA-Z]+[.)]", r) or re.fullmatch(r"[ivxlcdm]+[.)]", r):
                cls = "al bul" if r == "•" else "al"
                emite(f'<div class="{cls}"><span class="n">{escape(r)}</span>\n<div class="tx">{_c_html(segs)}</div></div>')
                estado["ultimo"] = "alinea"
            else:
                emite(f'<div class="it"><span class="n">{escape(r)}</span>\n<div class="tx">{_c_html(segs)}</div></div>')
                estado["ultimo"] = "item"
            continue
        raw = _c_txt(segs)
        m = RE_C_ITEM.match(raw)
        if m:
            fecha_partes()
            _, corpo = _c_cortar(segs, len(m.group(0)))
            emite(f'<div class="it"><span class="n">{escape(m.group(1))}</span>\n<div class="tx">{_c_html(_c_aparar(corpo))}</div></div>')
            estado["ultimo"] = "item"; continue
        m = RE_C_ALINEA.match(raw)
        if m:
            fecha_partes()
            _, corpo = _c_cortar(segs, len(m.group(0)))
            emite(f'<div class="al"><span class="n">{escape(m.group(1))}</span>\n<div class="tx">{_c_html(_c_aparar(corpo))}</div></div>')
            estado["ultimo"] = "alinea"; continue
        # "Para a INGLINE...", "Para a CONTRATANTE": cards lado a lado
        if t.startswith("Para a ") or (partes and estado["ultimo"] == "parte"):
            ls = [l for l in (_c_aparar(x) for x in linhas) if _c_txt(l).strip()]
            if t.startswith("Para a "):
                partes.append([_c_html(_c_sem_negrito(ls[0])), [_c_html(l) for l in ls[1:]]])
            else:
                partes[-1][1].extend(_c_html(l) for l in ls)
            estado["ultimo"] = "parte"; continue
        fecha_partes()
        cls = "alc" if estado["ultimo"] in ("alinea", "alc") else "pp"
        emite(f'<p class="{cls}">{_c_html(segs)}</p>')
        estado["ultimo"] = cls
    fecha_cards(); fecha_partes(); solta()
    if not estado["aberto"]: raise RuntimeError("contrato: não achei o título nem o preâmbulo no .docx")
    css = CSS_CONTRATO.replace("{FONTES}", assets["fontes_css"])
    html = (f'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Contrato · Proposta '
            f'{escape(d["numero_proposta"])} · {escape(d["cliente"])}</title><style>{css}</style></head>'
            f'<body><main id="contrato">\n{chr(10).join(saida)}\n</main></body></html>')
    return html, avisos

def _c_textos_docx(docx_path):
    """Todo o texto do corpo do .docx, com a numeração automática (menos a dos títulos de cláusula, que vira o
    círculo em degradê)."""
    z = zipfile.ZipFile(docx_path)
    raiz = etree.fromstring(z.read("word/document.xml"))
    rot, _ = numeracao_word(z, raiz)
    out = []
    for el in _c_corpo(raiz):
        ps = [el] if el.tag == q("p") else list(el.iter(q("p")))
        for p in ps:
            t = _c_txt(_c_seg(p))
            r = rot.get(p, "")
            if r and RE_C_CLAUSULA.match(t.strip().split("\n")[0].strip()): r = ""
            out.append(f"{r} {t}")
    return out

def conferir_texto_contrato(docx_path, html):
    """Todas as palavras do .docx precisam estar no HTML, e nenhuma a mais (fora os enfeites, classe "deco")."""
    from collections import Counter
    import lxml.html
    raiz = lxml.html.fromstring(html)
    for el in raiz.xpath('//*[contains(concat(" ", normalize-space(@class), " "), " deco ")]'):
        el.drop_tree()
    blocos = {"div", "p", "dt", "dd", "th", "td", "tr", "h1", "h2", "h3", "section", "header", "table", "dl", "br"}
    partes = []
    def anda(e):
        if e.text: partes.append(e.text)
        for f in e:
            if not isinstance(f.tag, str): continue
            anda(f)
            if f.tag in blocos: partes.append(" ")
            if f.tail: partes.append(f.tail)
    anda(raiz.xpath('//main[@id="contrato"]')[0])
    palavras = lambda s: re.findall(r"[^\W_]+", s)
    a, b = Counter(palavras(" ".join(_c_textos_docx(docx_path)))), Counter(palavras("".join(partes)))
    if a != b:
        raise RuntimeError("O texto do contrato no PDF não bate com o .docx. "
                           f"Faltam: {dict((a - b).most_common(15))}. Sobram: {dict((b - a).most_common(15))}.")
    return sum(a.values())

def _c_assets(pasta):
    """Fontes (anexos do PDF base) e logos (cabeçalho do contrato_linepbx.docx) para o HTML."""
    fontes = []
    for nome in sorted(os.listdir(MODELO_PASTA["fontes"])):
        m = re.match(r"^(Inter|Nunito)-(\d00)\.ttf$", nome)
        if m:
            shutil.copy(os.path.join(MODELO_PASTA["fontes"], nome), os.path.join(pasta, nome))
            fontes.append(f"@font-face{{font-family:'{m.group(1)}';src:url('{nome}');font-weight:{m.group(2)}}}")
    if not any("Inter" in f for f in fontes) or not any("Nunito" in f for f in fontes):
        raise RuntimeError("contrato: as fontes Inter e Nunito não vieram no proposta_base.pdf")
    out = {"fontes_css": "\n".join(fontes)}
    try:   # a logo da Ingline é a do cabeçalho dos contratos LinePBX/LineChat do modelos_docx.txt
        from PIL import Image
        for chave in ("pbx", "chat"):
            try: zz = zipfile.ZipFile(achar(MODELOS[chave]))
            except FileNotFoundError: continue
            imgs = sorted((n for n in zz.namelist() if n.startswith("word/media/") and n.lower().endswith(".png")),
                          key=lambda n: -zz.getinfo(n).file_size)
            if not imgs: continue
            im = Image.open(io.BytesIO(zz.read(imgs[0]))).convert("RGBA")
            if im.width > 900: im = im.resize((900, round(im.height * 900 / im.width)), Image.LANCZOS)
            im.save(os.path.join(pasta, "logo_ingline.png"))
            branco = Image.new("RGBA", im.size, (255, 255, 255, 0)); branco.putalpha(im.getchannel("A"))
            branco.save(os.path.join(pasta, "logo_ingline_branco.png"))
            out.update(logo="logo_ingline.png", logo_branco="logo_ingline_branco.png")
            break
    except Exception:
        pass
    return out

def _c_molduras_html(d, chave, total, assets):
    """Uma página A4 transparente por página do contrato, só com cabeçalho e rodapé; vai por cima do corpo."""
    logo = (f'<img src="{assets["logo"]}" alt="">' if assets.get("logo")
            else '<b class="tx">INGLINE</b>')
    ident = escape(f"Proposta {d['numero_proposta']}  ·  {d['cliente']}")
    rodape_e = escape(f"{T_INGLINE.title().replace(' E ', ' e ')}  ·  CNPJ {T_INGLINE_CNPJ}")
    pags = "".join(
        f'<section class="m"><div class="h">{logo}<span>{ident}</span></div>'
        f'<div class="f"><span>{rodape_e}</span><b>Página {i} de {total} – {escape(ROTULO_CONTRATO[chave])}</b></div></section>'
        for i in range(1, total + 1))
    return ('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>' + assets["fontes_css"] +
            "@page{size:210mm 297mm;margin:0}html,body{margin:0;padding:0;background:transparent}"
            ".m{width:210mm;height:297mm;position:relative;break-after:page;overflow:hidden}.m:last-child{break-after:auto}"
            ".h{position:absolute;left:16mm;right:16mm;top:8.6mm;display:flex;justify-content:space-between;align-items:center;"
            "font-family:'Inter';font-weight:500;font-size:6.8pt;color:#8A90A8}"
            ".h img{height:5.2mm}.h .tx{font-family:'Nunito';font-weight:800;font-size:10pt;color:#191F52;letter-spacing:.08em}"
            ".f{position:absolute;left:16mm;right:16mm;bottom:8.4mm;display:flex;justify-content:space-between;align-items:center;"
            "border-top:.3mm solid #E4E7F2;padding-top:2.4mm;font-family:'Inter';font-weight:400;font-size:6.6pt;color:#8A90A8}"
            ".f b{font-weight:600;color:#4A506A}"
            f"</style></head><body>{pags}</body></html>")

def contrato_pdf_tema(docx_path, d, chave, pasta):
    """PDF do contrato no tema da proposta. Devolve (pdf, palavras conferidas, avisos)."""
    from pathlib import Path
    from playwright.sync_api import sync_playwright
    trab = tempfile.mkdtemp(prefix="contrato_", dir=pasta)
    assets = _c_assets(trab)
    html, avisos = contrato_html(docx_path, d, chave, assets)
    palavras = conferir_texto_contrato(docx_path, html)
    corpo_html, mold_html = os.path.join(trab, "contrato.html"), os.path.join(trab, "molduras.html")
    corpo_pdf, mold_pdf = os.path.join(trab, "corpo.pdf"), os.path.join(trab, "molduras.pdf")
    open(corpo_html, "w", encoding="utf8").write(html)
    exe = next((p for p in ("/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
                            "/usr/bin/chromium-browser") if os.path.exists(p)), None)
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
        try:
            pg = nav.new_page()
            pg.goto(Path(corpo_html).as_uri())
            pg.evaluate("document.fonts.ready.then(() => true)"); pg.wait_for_timeout(250)
            pg.pdf(path=corpo_pdf, format="A4", print_background=True,
                   margin={"top": "22mm", "bottom": "21mm", "left": "16mm", "right": "16mm"})
            total = len(PdfReader(corpo_pdf).pages)
            open(mold_html, "w", encoding="utf8").write(_c_molduras_html(d, chave, total, assets))
            pg.goto(Path(mold_html).as_uri())
            pg.evaluate("document.fonts.ready.then(() => true)"); pg.wait_for_timeout(150)
            pg.pdf(path=mold_pdf, width="210mm", height="297mm", print_background=True, prefer_css_page_size=True,
                   margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
        finally:
            nav.close()
    corpo, mold = PdfReader(corpo_pdf), PdfReader(mold_pdf)
    if len(mold.pages) != total:
        raise RuntimeError(f"Cabeçalhos do contrato: {len(mold.pages)} páginas para {total}.")
    w = PdfWriter()
    for a, b in zip(corpo.pages, mold.pages):
        a.merge_page(b); w.add_page(a)
    for a in w.pages: a.compress_content_streams(level=9)
    saida = os.path.join(trab, "contrato.pdf")
    with open(saida, "wb") as fo: w.write(fo)
    return saida, palavras, avisos

def contrato_pdf(docx_path, d, chave, pasta):
    """Contrato no tema da proposta; sem Chrome/Playwright, no layout do Word (com aviso no resumo)."""
    try:
        import playwright.sync_api  # noqa: F401
    except ImportError:
        return docx_para_pdf(docx_path, pasta), None, ["contrato no layout do Word: Playwright não instalado"]
    try:
        return contrato_pdf_tema(docx_path, d, chave, pasta)
    except Exception as err:
        if "não bate com o .docx" in str(err) or "contrato:" in str(err):
            raise
        if "Executable doesn't exist" in str(err) or "Failed to launch" in str(err) or "BrowserType.launch" in str(err):
            return docx_para_pdf(docx_path, pasta), None, [f"contrato no layout do Word: Chrome indisponível ({str(err)[:120]})"]
        raise

CSS_CONTRATO = r"""
{FONTES}
@page{size:210mm 297mm}
:root{--navy:#191F52;--slate:#4A506A;--blue:#2444FF;--purple:#7134F2;--soft:#F6F8FF;--line:#E4E7F2;--muted:#8A90A8;
  --lilac:#EFEBFE;--night:#15184A;--grad:linear-gradient(135deg,#2444FF 0%,#7134F2 100%);
  --sweep:linear-gradient(90deg,#2444FF 0%,#7134F2 100%)}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:'Inter',sans-serif;color:var(--slate);
  font-size:8.8pt;line-height:1.58}
main{hyphens:auto;-webkit-hyphens:auto;overflow-wrap:break-word}
b{font-weight:600;color:var(--navy)}
p{margin:0}
.nw{white-space:nowrap}
.nh{hyphens:manual;-webkit-hyphens:manual}

/* abertura */
.abre,.axh{position:relative;border-radius:3.6mm;padding:7.6mm 8.6mm 7.2mm;color:#fff;overflow:hidden;
  background:radial-gradient(78% 150% at 100% 0%,rgba(36,68,255,.58) 0%,rgba(36,68,255,0) 64%),
             radial-gradient(62% 140% at 0% 100%,rgba(113,52,242,.5) 0%,rgba(113,52,242,0) 70%),var(--night)}
.abre::after,.axh::after{content:'';position:absolute;left:8.6mm;bottom:0;width:30mm;height:1.1mm;
  border-radius:1mm 1mm 0 0;background:var(--sweep)}
.abre .lg{position:absolute;top:7.4mm;right:8.6mm;height:5.4mm}
.abre .ey,.axh .ey{font-weight:600;font-size:6.6pt;letter-spacing:.2em;text-transform:uppercase;color:#B4A3FF}
.abre h1,.axh h1{font-family:'Nunito';font-weight:800;font-size:15.6pt;line-height:1.17;letter-spacing:.004em;
  margin:3mm 0 0;max-width:138mm}
.abre h1 .pr{color:#A9B6FF}
.abre .nr,.axh .nr{display:inline-block;margin-top:4mm;font-weight:500;font-size:7.4pt;letter-spacing:.02em;
  background:rgba(255,255,255,.12);border-radius:10mm;padding:1.1mm 3.4mm;color:#E3E6FF}
.intro{margin:4.6mm 0 0;text-align:justify;font-size:9pt;line-height:1.6}
.intro+.intro{margin-top:2.4mm}
h3.lbl{font-weight:600;font-size:6.6pt;letter-spacing:.18em;text-transform:uppercase;color:var(--purple);
  margin:6mm 0 2.2mm;break-after:avoid}
h3.lbl+.intro{margin-top:0}

/* partes: contratada e contratante, lado a lado */
.qid{display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin:4.2mm 0 1.6mm;break-inside:avoid}
.qid .pc{background:var(--soft);border-radius:2.8mm;padding:3.9mm 4.4mm 4.3mm}
.qid .h{font-weight:600;font-size:6.3pt;letter-spacing:.15em;text-transform:uppercase;color:var(--purple)}
.qid dl{margin:2.8mm 0 0;display:grid;gap:2.2mm}
.qid dt{font-size:6.8pt;line-height:1.3;color:var(--muted)}
.qid dd{margin:.3mm 0 0;font-size:8.3pt;line-height:1.4;font-weight:600;color:var(--navy)}
.qid+.intro{margin-top:4.2mm}

/* cláusulas */
.cl{display:flex;align-items:center;gap:3.4mm;margin:7.2mm 0 3.2mm;padding-bottom:2.6mm;
  border-bottom:.3mm solid var(--line);break-after:avoid;break-inside:avoid}
.cl .bdg{width:8.4mm;height:8.4mm;flex:none;border-radius:50%;background:var(--grad);color:#fff;font-family:'Nunito';
  font-weight:800;font-size:8.4pt;display:flex;align-items:center;justify-content:center;letter-spacing:.02em}
.cl .k{display:block;font-weight:600;font-size:6.3pt;letter-spacing:.18em;text-transform:uppercase;color:var(--purple)}
.cl h2{font-family:'Nunito';font-weight:800;font-size:11pt;line-height:1.22;letter-spacing:.004em;color:var(--navy);
  margin:.6mm 0 0}
.it{display:grid;grid-template-columns:12.5mm 1fr;margin:0 0 2.1mm;break-inside:avoid}
.it .n{font-weight:700;font-size:7.6pt;line-height:2.04;color:var(--blue);font-variant-numeric:tabular-nums}
.it .tx,.al .tx{text-align:justify}
.al{display:grid;grid-template-columns:6.4mm 1fr;margin:0 0 1.6mm 12.5mm;break-inside:avoid}
.al .n{font-weight:700;font-size:7.6pt;line-height:2.04;color:var(--purple)}
.al.bul .n{font-size:8.8pt;line-height:1.58}
.pp{margin:0 0 2.1mm 12.5mm;text-align:justify}
.alc{margin:-.4mm 0 1.9mm 18.9mm;text-align:justify}
.partes{display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin:.6mm 0 2.6mm 12.5mm;break-inside:avoid}
.parte{background:var(--soft);border-radius:2.6mm;padding:3.4mm 4mm 3.6mm}
.parte .h{font-weight:600;font-size:7.9pt;line-height:1.35;color:var(--navy);margin-bottom:1.2mm}
.parte p{font-size:8.2pt;line-height:1.5}

/* tabelas */
.tw{margin:1.4mm 0 3.6mm 12.5mm}
.tw.top{margin-left:0}
.cap{font-weight:600;font-size:6.6pt;letter-spacing:.16em;text-transform:uppercase;color:var(--purple);margin:0 0 2.2mm;
  break-after:avoid}
table.ctb{width:100%;border-collapse:separate;border-spacing:0;font-size:7.9pt;line-height:1.42}
.ctb thead{display:table-header-group}
.ctb tr{break-inside:avoid}
.ctb th{background:var(--navy);color:#fff;font-weight:600;font-size:7.2pt;text-align:left;padding:2.2mm 2.6mm;
  vertical-align:bottom;box-shadow:.5px 0 0 0 var(--navy)}
.tbw{border-radius:2mm 2mm 0 0;overflow:hidden}
.ctb td{padding:2mm 2.6mm;border-bottom:.3mm solid var(--line);vertical-align:top;color:var(--slate)}
.ctb tbody tr:nth-child(even) td{background:var(--soft);box-shadow:.5px 0 0 0 var(--soft)}
.ctb td b{font-weight:inherit;color:inherit}
.ctb td:first-child{font-weight:600;color:var(--navy)}

/* anexo */
.axh{break-before:page;margin-bottom:5mm}

/* termo único */
.termo{margin-top:10mm;border:.35mm solid #DCDFF3;border-radius:3.6mm;padding:7.6mm 9mm 7.2mm;break-inside:avoid;
  position:relative}
.termo::before{content:'';position:absolute;left:9mm;right:9mm;top:-.2mm;height:1mm;border-radius:0 0 1mm 1mm;
  background:var(--sweep)}
.termo .pl{display:table;margin:0 auto;background:var(--grad);color:#fff;font-weight:700;font-size:6.5pt;
  letter-spacing:.15em;text-transform:uppercase;border-radius:10mm;padding:1.4mm 4.4mm}
.termo h2{font-family:'Nunito';font-weight:800;font-size:14.4pt;line-height:1.2;letter-spacing:.004em;color:var(--navy);
  text-align:center;margin:3.6mm 0 4.2mm}
.termo .tt{text-align:justify;font-size:9pt;line-height:1.62}
.termo .dt{text-align:center;font-weight:600;color:var(--navy);margin:5.4mm 0 0;padding-top:4.4mm;
  border-top:.3mm solid var(--line)}
.assin{display:grid;grid-template-columns:1fr 1fr;gap:13mm 14mm;margin-top:18mm}
.sg{border-top:.4mm solid var(--navy);padding-top:2.4mm;text-align:center;font-size:7.4pt;line-height:1.45;color:var(--muted)}
.sg b{display:block;font-size:8.2pt;line-height:1.35;color:var(--navy)}
.sg>span{display:block}
.sg .role{font-weight:600;font-size:6.3pt;letter-spacing:.16em;color:var(--purple);margin-top:.7mm}

/* ajustes */
.kp{break-inside:avoid}
.it.longo,.al.longo{break-inside:auto}
.tx,.pp,.alc,.intro,.parte p{orphans:2;widows:2}
.ctb th b,.abre b,.axh b,.termo .pl b,.termo h2 b,.qid .h b,.cap b,.parte .h b,.cl b{color:inherit}
.abre h1,.axh h1,.cl h2,h3,.termo h2,.termo .tt,.termo .dt,.sg,.qid,.ctb,.parte{hyphens:manual;-webkit-hyphens:manual}
"""

# ------------------------------------------------------------------ principal
def valor_ou_isento(x):
    """Aceita número, "1.500,00", ou "ISENTO" (vale 0)."""
    if str(x).strip().upper() in ("ISENTO", "ISENTA"):
        return 0.0
    return num(x)

def normalizar_vn_docs(v, numero_padrao):
    if not v:
        return None
    faltando = [k for k in ("canais", "ddrs", "operadora_doadora", "valor_mensal")
                if not str(v.get(k, "")).strip()]
    a = v.get("ativacao") or {}
    if not str(a.get("valor_cheio", "")).strip():
        faltando.append("ativacao.valor_cheio")
    if faltando:
        raise ValueError(f"voicenet (proposta e contrato próprios): campo(s) obrigatório(s) faltando: {', '.join(faltando)}")
    out = {
        "numero": str(v.get("numero_proposta") or numero_padrao).strip(),
        "canais": int(num(v["canais"])),
        "ddr": int(num(v["ddrs"])),
        "operadora": str(v["operadora_doadora"]).strip(),
        "mens_final": num(v["valor_mensal"]),
    }
    if out["mens_final"] <= 0:
        raise ValueError("voicenet: valor_mensal obrigatório")
    out["mens_cheio"] = num(v.get("valor_mensal_cheio")) or out["mens_final"]
    out["ativ_cheio"] = valor_ou_isento(a["valor_cheio"])
    out["ativ_final"] = valor_ou_isento(a["valor_final"]) if str(a.get("valor_final", "")).strip() else out["ativ_cheio"]
    out["ativ_parcelas"] = max(1, int(num(a.get("parcelas", 1))))
    return out

def normalizar(j):
    d = {}
    for k in ["numero_proposta", "cliente", "razao_social", "cnpj", "endereco"]:
        if not str(j.get(k, "")).strip(): raise ValueError(f"Campo obrigatório vazio: {k}")
        d[k] = str(j[k]).strip()
    d["email_comunicacoes"] = str(j.get("email_comunicacoes", "")).strip()
    d["email_financeiro"] = str(j.get("email_financeiro", "")).strip() or d["email_comunicacoes"]
    dt = parse_data(j.get("data_emissao")); d["data_txt"] = data_extenso(dt); d["data_curta"] = data_curta(dt)
    d["data_dt"] = dt
    def bloco(nome, campos, opcionais=()):
        b = j.get(nome)
        if not b: return None
        out = {k: int(num(b.get(k, 0))) for k in campos}
        for k in opcionais:
            out[k] = int(num(b.get(k, 0)))
        out["valor"] = num(b.get("valor_mensal"))
        if out["valor"] <= 0: raise ValueError(f"{nome}: valor_mensal obrigatório")
        out["cheio"] = max(num(b.get("valor_mensal_cheio")), out["valor"])   # valor cheio > valor = desconto na mensalidade
        return out
    for nome in ("linepbx", "linechat"):
        if (j.get(nome) or {}).get("itens"):
            raise ValueError(f"{nome}: o campo \"itens\" é da proposta antiga. Na nova, use " +
                             ("ramais, agentes_voz e servidores" if nome == "linepbx" else "licencas e canais") + ".")
    if j.get("condicao_especial"):
        raise ValueError("condicao_especial é da proposta antiga e não existe no layout novo. "
                         "Peça ao projeto de Marketing um bloco para isso antes de usar.")
    d["linepbx"] = bloco("linepbx", ["ramais", "agentes_voz", "servidores"])
    if d["linepbx"] and d["linepbx"]["ramais"] <= 0:
        raise ValueError("linepbx: ramais obrigatório (maior que zero)")
    if d["linepbx"]:
        d["linepbx"]["rotulo"] = str((j.get("linepbx") or {}).get("rotulo_ramais") or "").strip() or None
    if d["linepbx"]:
        cm = (j.get("linepbx") or {}).get("comodato", True)
        if cm is False:
            d["linepbx"]["comodato"] = None
        else:
            q = cm if isinstance(cm, dict) else {}
            d["linepbx"]["comodato"] = {k: int(num(q.get(k, 0))) for k, _, _ in EQUIP}
    d["linechat"] = bloco("linechat", ["licencas"], ["canais"])
    if d["linechat"] and d["linechat"]["licencas"] <= 0:
        raise ValueError("linechat: licencas obrigatório (maior que zero)")
    if d["linechat"]:
        d["linechat"]["rotulo"] = str((j.get("linechat") or {}).get("rotulo_licencas") or "").strip() or None
    if d["linechat"] and d["linechat"]["canais"] <= 0:
        d["linechat"]["canais"] = 1          # padrão: 1 canal de atendimento
    vj = dict(j.get("voicenet") or {})
    if vj and not vj.get("ddrs") and vj.get("numeros_ddr"):
        vj["ddrs"] = vj["numeros_ddr"]          # nome antigo do campo
    d["voicenet"] = None
    if vj:
        b = vj
        d["voicenet"] = {"canais": int(num(b.get("canais", 0))), "ddrs": int(num(b.get("ddrs", 0))),
                         "valor": num(b.get("valor_mensal"))}
        d["voicenet"]["cheio"] = max(num(b.get("valor_mensal_cheio")), d["voicenet"]["valor"])
        if d["voicenet"]["canais"] <= 0: raise ValueError("voicenet: canais obrigatório (maior que zero)")
        if d["voicenet"]["valor"] <= 0: raise ValueError("voicenet: valor_mensal obrigatório")
    # documentos próprios da VoiceNet (proposta + contrato), só se o pedido trouxer a operadora doadora
    d["vn_docs"] = normalizar_vn_docs(vj, d["numero_proposta"]) if vj and str(vj.get("operadora_doadora", "")).strip() else None
    if not d["linepbx"] and not d["linechat"]:
        if d["vn_docs"]:
            d["so_voicenet"] = True
        else:
            raise ValueError("É preciso ter LinePBX e/ou LineChat (ou, só VoiceNet, informar operadora_doadora "
                             "e a ativação da VoiceNet para gerar a proposta e o contrato próprios dela)")
    a = j.get("ativacao") or {}
    isento = str(a.get("valor_final", "")).strip().upper() in ("ISENTO", "ISENTA")   # ativação Ingline isenta
    cheio = num(a.get("valor_cheio")); final = 0.0 if isento else (num(a.get("valor_final")) or cheio)
    if (d["linepbx"] or d["linechat"]) and (cheio or final) <= 0:
        raise ValueError("ativacao: valor_cheio obrigatório")
    d["ativacao"] = {"cheio": cheio or final, "final": final, "isento": isento,
                     "parcelas": 1 if isento else max(1, int(num(a.get("parcelas", 1))))}
    prods = []
    if d["linepbx"]:
        prods.append("LinePBX")   # o LinePBX Web é módulo do LinePBX: não entra na lista da capa
    if d["voicenet"]: prods.append("SIP Trunk")
    if d["linechat"]: prods.append("LineChat")
    d["produtos_txt"] = "  ·  ".join(prods)
    pbx, chat = bool(d["linepbx"]), bool(d["linechat"])
    agentes = bool(d["linepbx"] and d["linepbx"]["agentes_voz"])
    if pbx and chat: d["chamada_resumo"] = "Telefonia em nuvem e atendimento omnichannel, com implantação em até 15 dias úteis."
    elif pbx and agentes: d["chamada_resumo"] = "Central telefônica em nuvem e call center, com implantação em até 15 dias úteis."
    elif pbx: d["chamada_resumo"] = "Central telefônica em nuvem, com implantação em até 15 dias úteis."
    else: d["chamada_resumo"] = "Atendimento omnichannel no LineChat, com implantação em até 15 dias úteis."
    return d

def montar_proposta(d):
    reader, layout = carregar_modelo(achar(MODELOS["base"]))
    idx, slots = layout["indice"], layout["slots"]
    pbx, chat = bool(d["linepbx"]), bool(d["linechat"])
    seq = [("capa", "capa"), ("resumo", "resumo"), ("quem_somos", None)]
    sols = []
    if pbx: sols.append("sol_linepbx")
    if pbx and d["linepbx"]["agentes_voz"]: sols.append("sol_linepbxweb")
    if d["voicenet"]: sols.append("sol_siptrunk")
    if chat: sols.append("sol_linechat")
    seq += [(s, "solucao") for s in sols]
    if pbx: seq.append(("infra_pbx", None))
    seq += [("investimento", "investimento"), ("aceite", "aceite")]

    w = PdfWriter()
    n_sol, total = 0, 0.0
    for n_pag, (nome, tipo) in enumerate(seq, start=1):
        pg = reader.pages[idx[nome]]
        L = slots.get(nome, {})
        camadas = []
        if tipo == "capa": camadas.append(capa(d, L))
        elif tipo == "resumo": camadas.append(resumo(d, L))
        elif tipo == "solucao":
            n_sol += 1; camadas.append(rotulo_solucao(n_sol, L))
        elif tipo == "investimento":
            b, total = investimento(d, L); camadas.append(b)
        elif tipo == "aceite": camadas.append(aceite(d, L))
        if n_pag > 1:
            buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(W, H)); rodape(c, d, n_pag); c.save(); camadas.append(buf)
        for cam in camadas:
            pg.merge_page(PdfReader(cam).pages[0])
        w.add_page(pg)
    return w, total, seq

# ------------------------------------------------------------------ VoiceNet (proposta e contrato próprios)
def gerar_voicenet(d, saida):
    v = d["vn_docs"]
    tmp = tempfile.mkdtemp()
    desconto = v["mens_cheio"] > v["mens_final"]
    isento = v["ativ_final"] == 0
    if isento:
        clausula = ("A VOICENET se compromete a isentar a CONTRATANTE da cobrança de Taxa de Instalação "
                    "para a ativação do serviço objeto deste Contrato.")
    else:
        f, p = v["ativ_final"], v["ativ_parcelas"]
        clausula = (f"Pela ativação do serviço objeto deste Contrato, a CONTRATANTE pagará à VOICENET a Taxa de "
                    f"Instalação de {brl(f)} ({extenso_reais(f).lower()})"
                    + (f", podendo ser dividida em {p} ({extenso_fem(p)}) parcelas de {brl(f / p)}" if p > 1
                       else ", em parcela única") + ".")
    valores = {
        "CLIENTE": d["cliente"], "RAZAO_SOCIAL": d["razao_social"], "CNPJ": d["cnpj"], "ENDERECO": d["endereco"],
        "DATA_EXTENSO": d["data_txt"], "NUMERO_PROPOSTA": v["numero"],
        "VN_SERVICO_TEXTO": f"com {v['canais']} Canais + Portabilidade da Faixa DDR {v['ddr']} Números.",
        "VN_SERVICO_ITEM": f"SIP Trunking com {v['canais']} Canais + Portabilidade de Faixa DDR",
        "VN_ATIV_UNIT": brl(v["ativ_cheio"]),
        "VN_ATIV_FINAL": "ISENTO" if isento else brl(v["ativ_final"]),
        "VN_MENS_CHEIO": brl(v["mens_cheio"]),
        "VN_MENS_FINAL": brl(v["mens_final"]),
        "VN_MENS_FINAL_EXTENSO": extenso_reais(v["mens_final"]).lower(),
        "VN_MENS_ROTULO": ("Valor total referente a Assinatura C/Desconto negociado:" if desconto
                           else "Valor total referente a Assinatura:"),
        "VN_OPERADORA_DOADORA": f"({v['operadora']})",
        "VN_CLAUSULA_ATIVACAO": clausula,
    }
    modelo_prop = achar(MODELOS["vn_proposta"])
    if not desconto:  # sem desconto, o valor cheio não aparece riscado
        modelo_prop = sem_risco(modelo_prop, ["{{VN_MENS_CHEIO}}"], tmp)
    prop = os.path.join(tmp, "proposta_voicenet.docx")
    ctr = os.path.join(tmp, "contrato_voicenet.docx")
    preencher_contrato(modelo_prop, valores, prop)
    preencher_contrato(achar(MODELOS["vn_contrato"]), valores, ctr)
    ajustar_paginacao(ctr)
    w = PdfWriter()
    for dx in (prop, ctr):
        for pg in PdfReader(docx_para_pdf(dx, tmp)).pages:
            w.add_page(pg)

    nome_base = nome_arquivo("VoiceNet", v["numero"])
    final = os.path.join(saida, nome_base + ".pdf")
    docx_saida = os.path.join(saida, nome_base + ".docx")
    with open(final, "wb") as fo: w.write(fo)
    shutil.copy(ctr, docx_saida)
    return {"pdf": final, "contrato_docx": docx_saida, "numero_proposta": v["numero"],
            "total_mensal": brl(v["mens_final"]),
            "ativacao": "ISENTO" if isento else brl(v["ativ_final"])}

def nome_arquivo(empresa, numero):
    """PropostaContrato_<Ingline|VoiceNet>_<nº da proposta> (ex.: PropostaContrato_Ingline_PDS.004),
    sem espaços nem caracteres proibidos no Windows."""
    n = re.sub(r'[\\/:*?"<>|]+', "-", str(numero))
    n = re.sub(r"\s+", "", n).strip(" .-")
    return f"PropostaContrato_{empresa}_{n}"

def main():
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    j = json.load(open(sys.argv[1], encoding="utf8"))
    saida = sys.argv[2] if len(sys.argv) > 2 else "/mnt/user-data/outputs"
    os.makedirs(saida, exist_ok=True)
    d = normalizar(j)
    if d.get("so_voicenet"):
        print(json.dumps({"voicenet": gerar_voicenet(d, saida)}, ensure_ascii=False, indent=1)); return

    w, total, seq = montar_proposta(d)
    n_proposta = len(w.pages)

    chave = "ambos" if d["linepbx"] and d["linechat"] else ("pbx" if d["linepbx"] else "chat")
    tmp = tempfile.mkdtemp()
    nome_base = nome_arquivo("Ingline", d["numero_proposta"])
    docx = os.path.join(tmp, nome_base + ".docx")
    preencher_contrato(achar(MODELOS[chave]), {
        "RAZAO_SOCIAL": d["razao_social"], "CNPJ": d["cnpj"], "ENDERECO": d["endereco"],
        "EMAIL_COMUNICACOES": d["email_comunicacoes"] or "-", "EMAIL_FINANCEIRO": d["email_financeiro"] or "-",
        "DATA_EXTENSO": d["data_txt"], "NUMERO_PROPOSTA": d["numero_proposta"],
        "CLIENTE": d["cliente"]}, docx)
    ajustar_paginacao(docx)
    pdf_contrato, palavras, avisos = contrato_pdf(docx, d, chave, tmp)
    n_contrato = len(PdfReader(pdf_contrato).pages)
    for pg in PdfReader(pdf_contrato).pages:
        w.add_page(pg)

    w.add_metadata({"/Title": f"Proposta {d['numero_proposta']} - {d['cliente']}", "/Author": "Ingline Systems"})
    final = os.path.join(saida, nome_base + ".pdf")
    with open(final, "wb") as f: w.write(f)
    shutil.copy(docx, os.path.join(saida, os.path.basename(docx)))
    res = {"pdf": final, "contrato_docx": os.path.join(saida, os.path.basename(docx)),
           "modelo_contrato": MODELOS[chave], "paginas_proposta": n_proposta, "paginas_contrato": n_contrato,
           "contrato_layout": "tema da proposta" if palavras else "Word (LibreOffice)",
           "contrato_palavras_conferidas": palavras,
           "sequencia": [s for s, _ in seq], "total_mensal": brl(total),
           "ativacao": "ISENTO" if d["ativacao"].get("isento") else brl(d["ativacao"]["final"])}
    if avisos:
        res["avisos"] = avisos
    if d["vn_docs"]:
        res["voicenet"] = gerar_voicenet(d, saida)
    print(json.dumps(res, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    main()
