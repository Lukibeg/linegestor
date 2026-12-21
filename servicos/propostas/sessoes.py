"""
As PASTAS DE TRABALHO da IA das Propostas (2.6.1, o pedido do Luan de 18/12: "eu quero que ela possa alterar qualquer coisa…
inclusive a estrutura de como é feita a proposta"). A conversa roda no Gestão (o laço com a IA e a chave ficam lá); aqui fica a
pasta onde a IA mexe, com as ferramentas que ela usa. Uma pasta por pedido:

    gerador/      a cópia do pacote (o gerar_proposta.py, os modelos), com os ajustes que a proposta já tem por cima — a IA muda
    referencia/   o guia da proposta, só para ler
    dados.json    o que a ficha montou (muda pelo Gestão: a ficha é quem manda nos valores)
    saida/        o que o último "gerar" fez

No fim, volta só o que mudou no gerador (o que a proposta passa a guardar) e os arquivos gerados. Sem internet e sem banco: o que a
pasta sabe é o que o pedido trouxe. A pasta parada há 30 minutos some.
"""
import base64
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid

AQUI = os.path.dirname(os.path.abspath(__file__))
GERADOR = os.path.join(AQUI, "gerador")
REFERENCIA = os.path.join(AQUI, "referencia")
PASTA = os.environ.get("SESSOES_DIR") or os.path.join(tempfile.gettempdir(), "sessoes_propostas")
PASTA_DE_TESTE = os.path.join(tempfile.gettempdir(), "sessoes_propostas_teste")
PRAZO_DO_GERADOR = int(os.environ.get("PRAZO_DA_GERACAO", "180"))
PRAZO_DO_PYTHON = 120
PARADA = 30 * 60
MAX_TEXTO = 20000
MAX_PAGINAS_POR_VEZ = 4

_vistas = {}


# ---------------------------------------------------------------- caminhos

def _pasta(sessao):
    if sessao not in _vistas or not os.path.isdir(os.path.join(PASTA, sessao)):
        raise KeyError(sessao)
    _vistas[sessao] = time.time()
    return os.path.join(PASTA, sessao)


def _seguro(base, rel):
    """O caminho dentro da pasta (nada de "..", nem caminho absoluto)."""
    rel = str(rel or "").replace("\\", "/").strip()
    if not rel or rel.startswith("/") or re.match(r"^[a-zA-Z]:", rel):
        raise ValueError(f"Caminho inválido: {rel or '(vazio)'}. Use um caminho dentro da pasta, como gerador/gerar_proposta.py.")
    alvo = os.path.normpath(os.path.join(base, rel))
    if not (alvo == base or alvo.startswith(base + os.sep)):
        raise ValueError(f"O caminho {rel} sai da pasta de trabalho.")
    return alvo


def _gravavel(base, rel):
    alvo = _seguro(base, rel)
    if not alvo.startswith(os.path.join(base, "gerador") + os.sep):
        raise ValueError("Só dá para mudar arquivos em gerador/. Os dados vêm da ficha (use mudar_ficha) e a referencia/ é só para ler.")
    return alvo


def _corta(t, n=MAX_TEXTO):
    t = t or ""
    return t if len(t) <= n else t[:n] + f"\n… (cortado: mais {len(t) - n} caracteres)"


def _eh_texto(caminho):
    try:
        with open(caminho, "rb") as f:
            pedaco = f.read(4096)
        pedaco.decode("utf-8")
        return b"\0" not in pedaco
    except (UnicodeDecodeError, OSError):
        return False


def _sha(caminho):
    with open(caminho, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def aplicar_ajustes(destino, ajustes):
    """Os arquivos que a proposta já tem ajustados entram por cima da cópia do pacote."""
    for a in ajustes or []:
        alvo = _seguro(destino, a["nome"])
        os.makedirs(os.path.dirname(alvo), exist_ok=True)
        with open(alvo, "wb") as f:
            f.write(base64.b64decode(a["base64"]))


def _limpar_paradas():
    agora = time.time()
    for s, quando in list(_vistas.items()):
        if agora - quando > PARADA:
            shutil.rmtree(os.path.join(PASTA, s), ignore_errors=True)
            _vistas.pop(s, None)


# ---------------------------------------------------------------- abrir, dados, fim

def abrir(ajustes, dados):
    _limpar_paradas()
    sessao = uuid.uuid4().hex
    base = os.path.join(PASTA, sessao)
    os.makedirs(base)
    shutil.copytree(GERADOR, os.path.join(base, "gerador"))
    aplicar_ajustes(os.path.join(base, "gerador"), ajustes)
    if os.path.isdir(REFERENCIA):
        shutil.copytree(REFERENCIA, os.path.join(base, "referencia"))
    os.makedirs(os.path.join(base, "saida"))
    with open(os.path.join(base, "dados.json"), "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=2)
    _vistas[sessao] = time.time()
    return sessao


def trocar_dados(sessao, dados):
    with open(os.path.join(_pasta(sessao), "dados.json"), "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=2)


def _arquivos_da_saida(base):
    saida = os.path.join(base, "saida")
    r = []
    for nome in sorted(os.listdir(saida)):
        caminho = os.path.join(saida, nome)
        ext = nome.rsplit(".", 1)[-1].lower()
        if os.path.isfile(caminho) and ext in ("pdf", "docx"):
            r.append((nome, ext, caminho))
    return r


def fim(sessao):
    """O que mudou no gerador (para a proposta guardar), os arquivos do último gerar e o resumo dele. A pasta some."""
    base = _pasta(sessao)
    try:
        ajustes = []
        g = os.path.join(base, "gerador")
        for caminho in sorted(glob.glob(os.path.join(g, "**", "*"), recursive=True)):
            if not os.path.isfile(caminho) or "__pycache__" in caminho:
                continue
            rel = os.path.relpath(caminho, g).replace(os.sep, "/")
            original = os.path.join(GERADOR, rel)
            if os.path.isfile(original) and _sha(original) == _sha(caminho):
                continue
            with open(caminho, "rb") as f:
                ajustes.append({"nome": rel, "base64": base64.b64encode(f.read()).decode("ascii")})
        arquivos = []
        for nome, ext, caminho in _arquivos_da_saida(base):
            with open(caminho, "rb") as f:
                arquivos.append({"nome": nome, "tipo": ext, "empresa": "VoiceNet" if "_VoiceNet_" in nome else "Ingline",
                                 "base64": base64.b64encode(f.read()).decode("ascii")})
        resumo = None
        try:
            with open(os.path.join(base, "resumo.json"), encoding="utf-8") as f:
                resumo = json.load(f)
        except (OSError, ValueError):
            pass
        return {"ajustes": ajustes, "arquivos": arquivos, "resumo": resumo}
    finally:
        shutil.rmtree(base, ignore_errors=True)
        _vistas.pop(sessao, None)


def fechar_todas():
    for s in list(_vistas):
        shutil.rmtree(os.path.join(PASTA, s), ignore_errors=True)
        _vistas.pop(s, None)


# ---------------------------------------------------------------- as ferramentas

def texto_do_pdf(caminho, pagina=None):
    from pypdf import PdfReader
    leitor = PdfReader(caminho)
    total = len(leitor.pages)
    paginas = [pagina] if pagina else range(1, total + 1)
    partes = []
    for p in paginas:
        if p < 1 or p > total:
            raise ValueError(f"O PDF tem {total} páginas.")
        partes.append(f"--- página {p} de {total} ---\n" + (leitor.pages[p - 1].extract_text() or ""))
    return "\n".join(partes)


def _listar(base, _a):
    linhas = []
    for pasta in ("gerador", "referencia", "saida"):
        raiz = os.path.join(base, pasta)
        if not os.path.isdir(raiz):
            continue
        for caminho in sorted(glob.glob(os.path.join(raiz, "**", "*"), recursive=True)):
            if not os.path.isfile(caminho) or "__pycache__" in caminho:
                continue
            rel = os.path.relpath(caminho, base).replace(os.sep, "/")
            marca = ""
            if pasta == "gerador":
                original = os.path.join(GERADOR, os.path.relpath(caminho, raiz))
                marca = " (novo)" if not os.path.isfile(original) else (" (mudado)" if _sha(original) != _sha(caminho) else "")
            linhas.append(f"{rel}  {os.path.getsize(caminho)} bytes{marca}")
    linhas.append(f"dados.json  {os.path.getsize(os.path.join(base, 'dados.json'))} bytes (os dados da ficha; mudam com mudar_ficha)")
    return {"ok": True, "texto": "\n".join(linhas)}


def _ler(base, a):
    alvo = _seguro(base, a.get("caminho"))
    if not os.path.isfile(alvo):
        return {"ok": False, "texto": f"Não existe: {a.get('caminho')}."}
    if not _eh_texto(alvo):
        return {"ok": False, "texto": "Esse arquivo não é texto (um .docx, um .pdf, uma fonte…). Use rodar_python para abrir (zipfile, lxml, pypdf)."}
    with open(alvo, encoding="utf-8") as f:
        todas = f.read().splitlines()
    ini = max(1, int(a.get("linha_inicial") or 1))
    n = max(1, min(int(a.get("linhas") or 400), 800))
    trecho = todas[ini - 1:ini - 1 + n]
    corpo = "\n".join(f"{ini + i}\t{l}" for i, l in enumerate(trecho))
    return {"ok": True, "texto": _corta(f"{a.get('caminho')}: linhas {ini} a {ini + len(trecho) - 1} de {len(todas)}\n{corpo}", 60000)}


def _buscar(base, a):
    try:
        rx = re.compile(str(a.get("padrao") or ""))
    except re.error as e:
        return {"ok": False, "texto": f"A expressão não vale: {e}."}
    if a.get("caminho"):
        alvos = [_seguro(base, a["caminho"])]
    else:
        alvos = [c for p in ("gerador", "referencia") for c in glob.glob(os.path.join(base, p, "**", "*"), recursive=True)]
    achados = []
    for caminho in sorted(alvos):
        if not os.path.isfile(caminho) or not _eh_texto(caminho):
            continue
        rel = os.path.relpath(caminho, base).replace(os.sep, "/")
        with open(caminho, encoding="utf-8") as f:
            for i, linha in enumerate(f, 1):
                if rx.search(linha):
                    achados.append(f"{rel}:{i}: {linha.rstrip()[:240]}")
                    if len(achados) >= 200:
                        return {"ok": True, "texto": "\n".join(achados) + "\n… (parei em 200)"}
    return {"ok": True, "texto": "\n".join(achados) or "Nada encontrado."}


def _trocar(base, a):
    alvo = _gravavel(base, a.get("caminho"))
    if not os.path.isfile(alvo) or not _eh_texto(alvo):
        return {"ok": False, "texto": "Esse arquivo não existe ou não é texto. Para .docx e .pdf, use rodar_python."}
    antigo, novo = str(a.get("antigo") or ""), str(a.get("novo") if a.get("novo") is not None else "")
    with open(alvo, encoding="utf-8") as f:
        t = f.read()
    n = t.count(antigo) if antigo else 0
    if n != 1:
        return {"ok": False, "texto": f"O trecho antigo aparece {n} vezes no arquivo; tem de aparecer uma vez só. Inclua mais texto em volta."}
    with open(alvo, "w", encoding="utf-8") as f:
        f.write(t.replace(antigo, novo, 1))
    return {"ok": True, "texto": f"Trocado em {a.get('caminho')}."}


def _escrever(base, a):
    alvo = _gravavel(base, a.get("caminho"))
    os.makedirs(os.path.dirname(alvo), exist_ok=True)
    with open(alvo, "w", encoding="utf-8") as f:
        f.write(str(a.get("conteudo") or ""))
    return {"ok": True, "texto": f"Gravado: {a.get('caminho')}."}


def _python(base, a):
    caminho = os.path.join(base, "_codigo.py")
    with open(caminho, "w", encoding="utf-8") as f:
        f.write(str(a.get("codigo") or ""))
    try:
        r = subprocess.run([sys.executable, "-I", caminho], capture_output=True, text=True, timeout=PRAZO_DO_PYTHON, cwd=base)
    except subprocess.TimeoutExpired:
        return {"ok": False, "texto": f"Passou de {PRAZO_DO_PYTHON} segundos e foi parado."}
    finally:
        try:
            os.remove(caminho)
        except OSError:
            pass
    saida = (r.stdout or "") + (("\n[stderr]\n" + r.stderr) if r.stderr else "")
    return {"ok": r.returncode == 0, "texto": _corta(f"(código {r.returncode})\n{saida}".strip(), 12000)}


def _gerar(base, _a):
    saida = os.path.join(base, "saida")
    shutil.rmtree(saida, ignore_errors=True)
    os.makedirs(saida)
    try:
        os.remove(os.path.join(base, "resumo.json"))
    except OSError:
        pass
    try:
        r = subprocess.run([sys.executable, "-I", os.path.join(base, "gerador", "gerar_proposta.py"), "dados.json", "saida"],
                           capture_output=True, text=True, timeout=PRAZO_DO_GERADOR, cwd=base)
    except subprocess.TimeoutExpired:
        return {"ok": False, "texto": f"O gerador passou de {PRAZO_DO_GERADOR} segundos e foi parado."}
    if r.returncode != 0:
        fim_do_erro = "\n".join((r.stderr or r.stdout or "").strip().splitlines()[-40:])
        return {"ok": False, "texto": "O gerador parou com erro:\n" + fim_do_erro}
    texto = (r.stdout or "").strip()
    try:
        resumo = json.loads(texto[texto.index("{"):])
    except ValueError:
        return {"ok": False, "texto": "O gerador terminou, mas não imprimiu o resumo (JSON) no fim. A saída foi:\n" + _corta(texto, 4000)}
    with open(os.path.join(base, "resumo.json"), "w", encoding="utf-8") as f:
        json.dump(resumo, f, ensure_ascii=False)
    nomes = [n for n, _e, _c in _arquivos_da_saida(base)]
    return {"ok": True, "texto": "Gerou: " + ", ".join(nomes) + "\nResumo do gerador: " + json.dumps(resumo, ensure_ascii=False), "arquivos": nomes}


def _pdf_da_saida(base, a):
    alvo = _seguro(os.path.join(base, "saida"), a.get("arquivo"))
    if not os.path.isfile(alvo) or not alvo.lower().endswith(".pdf"):
        raise ValueError(f"Não existe esse PDF na saida/: {a.get('arquivo')}. Gere antes (gerar_proposta).")
    return alvo


def _texto_pdf(base, a):
    alvo = _pdf_da_saida(base, a)
    return {"ok": True, "texto": _corta(texto_do_pdf(alvo, int(a["pagina"]) if a.get("pagina") else None))}


def _ver(base, a):
    alvo = _pdf_da_saida(base, a)
    from pypdf import PdfReader
    total = len(PdfReader(alvo).pages)
    de = max(1, int(a.get("de") or 1))
    ate = min(total, int(a.get("ate") or de), de + MAX_PAGINAS_POR_VEZ - 1)
    if de > total:
        return {"ok": False, "texto": f"O PDF tem {total} páginas."}
    pasta = tempfile.mkdtemp(prefix="paginas_")
    try:
        subprocess.run(["pdftoppm", "-png", "-r", "60", "-f", str(de), "-l", str(ate), alvo, os.path.join(pasta, "p")],
                       check=True, capture_output=True, timeout=60)
        imagens = []
        for nome in sorted(os.listdir(pasta)):
            with open(os.path.join(pasta, nome), "rb") as f:
                imagens.append(base64.b64encode(f.read()).decode("ascii"))
        return {"ok": True, "texto": f"Páginas {de} a {ate} de {total} de {a.get('arquivo')}, nas imagens a seguir, em ordem.", "imagens": imagens}
    finally:
        shutil.rmtree(pasta, ignore_errors=True)


FERRAMENTAS = {
    "listar_arquivos": _listar,
    "ler_arquivo": _ler,
    "buscar": _buscar,
    "trocar_texto": _trocar,
    "escrever_arquivo": _escrever,
    "rodar_python": _python,
    "gerar_proposta": _gerar,
    "ler_texto_pdf": _texto_pdf,
    "ver_paginas": _ver,
}


def ferramenta(sessao, nome, args):
    """Roda uma ferramenta na pasta. Erro de uso (caminho, arquivo) volta como {"ok": False} para a IA corrigir."""
    base = _pasta(sessao)
    f = FERRAMENTAS.get(nome)
    if not f:
        return {"ok": False, "texto": f"Não existe a ferramenta {nome}."}
    try:
        return f(base, args or {})
    except (ValueError, OSError, subprocess.CalledProcessError) as e:
        return {"ok": False, "texto": str(e)}
