"""
Os arquivos de exemplo das Propostas na PRÉVIA (Patch 2.6). Na prévia o gerador não roda (é Python, no servidor): o "Gerar"
devolve sempre estes arquivos, feitos pelo gerador DE VERDADE (servicos/propostas/gerador) para a Padaria Estrela — a
negociação "PABX em nuvem — 40 ramais" do Comercial de exemplo. Para o arquivo não pesar na prévia, a proposta da Ingline vai
com a capa, o resumo, o investimento e o aceite, e a da VoiceNet com as duas primeiras páginas.

    python3 scripts/midia-das-propostas-demo.py      (escreve apps/web/src/api/propostas-demo-midia.ts)
"""
import base64, io, json, os, subprocess, sys, tempfile
from pypdf import PdfReader, PdfWriter

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = {
    "numero_proposta": "PES.002", "cliente": "Padaria Estrela", "razao_social": "PADARIA ESTRELA LTDA", "cnpj": "00.793.490/0001-20",
    "endereco": "Rua das Flores, 120, Pituba, Salvador - BA, CEP 41810-000", "email_comunicacoes": "rosa@padariaestrela.exemplo.com.br",
    "data_emissao": "10/12/2026",
    "linepbx": {"ramais": 40, "agentes_voz": 0, "servidores": 1, "comodato": {"telefones_ip": 32, "headsets": 8}, "valor_mensal": "980,00"},
    "voicenet": {"canais": 10, "ddrs": 40, "valor_mensal": "270,00", "numero_proposta": "BA-PES.002", "operadora_doadora": "Vivo",
                 "ativacao": {"valor_cheio": "600,00", "valor_final": "ISENTO"}},
    "ativacao": {"valor_cheio": "1.900,00", "valor_final": "1.710,00", "parcelas": 2},
}

def paginas(pdf, quais):
    r = PdfReader(io.BytesIO(pdf))
    w = PdfWriter()
    for i in quais(r):
        w.add_page(r.pages[i])
    w.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
    b = io.BytesIO(); w.write(b); return b.getvalue()

def da_ingline(r):
    titulos = [(p.extract_text() or "").replace(" ", "").upper()[:40] for p in r.pages]
    achar = lambda t: next(i for i, x in enumerate(titulos) if t in x)
    return [0, 1, achar("INVESTIMENTO"), achar("ACEITE")]

with tempfile.TemporaryDirectory() as d:
    entrada = os.path.join(d, "dados.json"); json.dump(DADOS, open(entrada, "w"), ensure_ascii=False)
    saida = os.path.join(d, "saida"); os.makedirs(saida)
    subprocess.run([sys.executable, "-I", os.path.join(RAIZ, "servicos/propostas/gerador/gerar_proposta.py"), entrada, saida], check=True, capture_output=True)
    ler = lambda n: open(os.path.join(saida, n), "rb").read()
    ingline = paginas(ler("PropostaContrato_Ingline_PES.002.pdf"), da_ingline)
    voicenet = paginas(ler("PropostaContrato_VoiceNet_BA-PES.002.pdf"), lambda r: [0, 1])
    docx = ler("PropostaContrato_Ingline_PES.002.docx")

url = lambda tipo, b: f"data:{tipo};base64,{base64.b64encode(b).decode()}"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
ts = f"""/**
 * Os arquivos de exemplo das Propostas na prévia (Patch 2.6), feitos pelo gerador de verdade para a Padaria Estrela
 * (scripts/midia-das-propostas-demo.py). Na prévia o "Gerar" devolve sempre estes: a proposta da Ingline com a capa, o resumo,
 * o investimento e o aceite; a da VoiceNet com as duas primeiras páginas; e o .docx do contrato.
 */
export const PROPOSTA_INGLINE_DEMO = '{url('application/pdf', ingline)}';
export const PROPOSTA_VOICENET_DEMO = '{url('application/pdf', voicenet)}';
export const CONTRATO_DOCX_DEMO = '{url(DOCX, docx)}';
export const BYTES_DOS_ARQUIVOS_DEMO = {{ ingline: {len(ingline)}, voicenet: {len(voicenet)}, docx: {len(docx)} }};
"""
open(os.path.join(RAIZ, "apps/web/src/api/propostas-demo-midia.ts"), "w").write(ts)
print("ingline", len(ingline), "voicenet", len(voicenet), "docx", len(docx))
