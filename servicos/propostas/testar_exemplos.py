"""
O critério de aceite das Propostas (o pedido, seção 8): os 7 exemplos rodados no gerador DO SERVIDOR dão a tabela esperada
e o texto dos PDFs é igual ao dos PDFs de referência (exemplos/texto-de-referencia, o pdftotext -layout deles).

    python3 testar_exemplos.py [http://propostas:8080]

No servidor: docker compose -f docker-compose.prod.yml exec propostas python testar_exemplos.py (o pdftotext é opcional:
sem ele, confere só a tabela). Sai com código 1 se algum não bater.
"""
import base64, json, os, shutil, subprocess, sys, tempfile, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
URL = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8080").rstrip("/")
ESPERADO = {
    "exemplo1_completo": ("contrato_linepbx_linechat.docx", 10, 15, "R$ 4.440,40", "R$ 5.000,00"),
    "exemplo2_linepbx_comodato": ("contrato_linepbx.docx", 7, 9, "R$ 750,00", "R$ 2.500,00"),
    "exemplo3_so_linechat": ("contrato_linechat.docx", 6, 7, "R$ 420,00", "R$ 1.200,00"),
    "exemplo4_sem_comodato": ("contrato_linepbx.docx", 9, 9, "R$ 1.870,00", "R$ 4.000,00"),
    "exemplo5_voicenet_docs": ("contrato_linepbx.docx", 9, 9, "R$ 1.949,90", "R$ 3.000,00"),
    "exemplo6_ativacao_isenta": ("contrato_linepbx_linechat.docx", 9, 15, "R$ 1.917,00", "ISENTO"),
    "exemplo7_desconto_mensalidade": ("contrato_linepbx_linechat.docx", 10, 15, "R$ 4.440,40", "R$ 5.000,00"),
}

def pedir(dados):
    corpo = json.dumps({"dados": dados}).encode()
    req = urllib.request.Request(URL + "/gerar", data=corpo, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)

def texto_do_pdf(b64):
    if not shutil.which("pdftotext"):
        return None
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "a.pdf")
        open(p, "wb").write(base64.b64decode(b64))
        subprocess.run(["pdftotext", "-layout", p, os.path.join(d, "a.txt")], check=True)
        return open(os.path.join(d, "a.txt"), encoding="utf-8").read()

falhas = 0
for nome, (contrato, pp, pc, total, ativ) in ESPERADO.items():
    dados = json.load(open(os.path.join(AQUI, "exemplos", nome + ".json"), encoding="utf-8"))
    r = pedir(dados)
    if not r.get("ok"):
        print(f"FALHOU {nome}: {r.get('erro')}"); falhas += 1; continue
    s = r["resumo"]
    obtido = (s.get("modelo_contrato"), s.get("paginas_proposta"), s.get("paginas_contrato"), s.get("total_mensal"), s.get("ativacao"))
    certo = obtido == (contrato, pp, pc, total, ativ) and s.get("contrato_layout") == "tema da proposta" and not s.get("avisos")
    if nome == "exemplo5_voicenet_docs":
        vn = s.get("voicenet") or {}
        certo = certo and vn.get("total_mensal") == "R$ 749,90" and vn.get("ativacao") == "ISENTO"
    textos = []
    for a in r["arquivos"]:
        if a["tipo"] != "pdf":
            continue
        ref = os.path.join(AQUI, "exemplos", "texto-de-referencia", a["nome"][:-4] + ".txt")
        t = texto_do_pdf(a["base64"])
        if t is not None and os.path.exists(ref):
            igual = t == open(ref, encoding="utf-8").read()
            textos.append(f"{a['nome']} {'igual' if igual else 'DIFERENTE'}")
            certo = certo and igual
    print(f"{'ok    ' if certo else 'FALHOU'} {nome}: {obtido} layout={s.get('contrato_layout')} avisos={s.get('avisos')} {' · '.join(textos)}")
    falhas += 0 if certo else 1

r = pedir({**json.load(open(os.path.join(AQUI, "exemplos", "exemplo1_completo.json"), encoding="utf-8")), "cnpj": ""})
certo = not r.get("ok") and r.get("erro") == "Campo obrigatório vazio: cnpj"
print(f"{'ok    ' if certo else 'FALHOU'} sem CNPJ: {r.get('erro')}")
falhas += 0 if certo else 1
print("tudo certo" if not falhas else f"{falhas} falha(s)")
sys.exit(1 if falhas else 0)
