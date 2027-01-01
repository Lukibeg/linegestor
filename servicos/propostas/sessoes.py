"""
As PASTAS DE TRABALHO da IA das Propostas (2.6.1, o pedido do Luan de 18/12: "eu quero que ela possa alterar qualquer coisa…
inclusive a estrutura de como é feita a proposta"). A conversa roda no Gestão (o laço com a IA e a chave ficam lá); aqui fica a
pasta onde a IA mexe, com as ferramentas que ela usa. Uma pasta por pedido:

    gerador/      a cópia do pacote (o gerar_proposta.py, os modelos), com os ajustes que a proposta já tem por cima — a IA muda
    referencia/   o guia da proposta, só para ler
    imagens/      as imagens que a pessoa mandou no pedido (2.6.5)
    dados.json    o que a ficha montou (muda pelo Gestão: a ficha é quem manda nos valores)
    saida/        o que o último "gerar" fez
    _bom/         a última vez que gerou sem erro (2.6.5): se a mudança seguinte quebrar o gerador, o fim volta para cá

No fim, volta só o que mudou no gerador (o que a proposta passa a guardar) e os arquivos gerados. Sem internet e sem banco: o que a
pasta sabe é o que o pedido trouxe. A pasta parada há 30 minutos some.

O `panorama` (2.6.5) é o que o Gestão manda para a IA junto com o pedido: a proposta de agora, página por página, e o gerador com o
número das linhas. Antes ela gastava os passos procurando no escuro, e parava no meio.
"""
import ast
import base64
import difflib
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
import zipfile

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


def _texto_de(caminho):
    """O texto de um arquivo, ou nada se ele não é texto. Lê inteiro: o começo de um PDF parece texto, e o resto não é."""
    try:
        with open(caminho, "rb") as f:
            t = f.read().decode("utf-8")
        return None if "\0" in t else t
    except (UnicodeDecodeError, OSError):
        return None


def _eh_texto(caminho):
    return _texto_de(caminho) is not None


# o Word (os modelos do contrato): o texto de cada parágrafo vem em pedaços (o negrito parte a frase)

_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _partes_do_docx(caminho):
    """As partes com texto (o corpo, os cabeçalhos e os rodapés), abertas: {nome: árvore}."""
    from lxml import etree
    with zipfile.ZipFile(caminho) as z:
        return {n: etree.fromstring(z.read(n)) for n in sorted(z.namelist(), key=lambda n: (n != "word/document.xml", n))
                if n == "word/document.xml" or re.match(r"word/(header|footer)\d*\.xml$", n)}


def _pedacos(paragrafo):
    """Os <w:t> do parágrafo (os de uma caixa de texto dentro dele são de outro parágrafo)."""
    return [t for t in paragrafo.iter(_W + "t") if next(t.iterancestors(_W + "p")) is paragrafo]


def _textos_do_docx(caminho):
    """Cada parágrafo com texto, na ordem, como a lista dos pedaços dele."""
    paras = [[t.text or "" for t in _pedacos(p)] for raiz in _partes_do_docx(caminho).values() for p in raiz.iter(_W + "p")]
    return [ts for ts in paras if "".join(ts).strip()]


def _trocar_no_docx(caminho, antigo, novo):
    """Troca o trecho no Word, mesmo partido em pedaços: o novo entra no primeiro (com a letra dele). Devolve quantas vezes achou."""
    from lxml import etree
    partes = _partes_do_docx(caminho)
    achados = [(nome, ts) for nome, raiz in partes.items() for p in raiz.iter(_W + "p") for ts in [_pedacos(p)]
               for _ in range("".join(t.text or "" for t in ts).count(antigo))]
    if len(achados) != 1:
        return len(achados)
    nome, ts = achados[0]
    ini = "".join(t.text or "" for t in ts).index(antigo)
    fim_, pos = ini + len(antigo), 0
    for t in ts:
        texto = t.text or ""
        a, b = max(ini - pos, 0), min(fim_ - pos, len(texto))
        if a < b:
            t.text = texto[:a] + (novo if pos + a == ini else "") + texto[b:]
            t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
        pos += len(texto)
    with zipfile.ZipFile(caminho) as z:
        itens = [(i, z.read(i.filename)) for i in z.infolist()]
    with zipfile.ZipFile(caminho, "w", zipfile.ZIP_DEFLATED) as z:
        for i, dados in itens:
            z.writestr(i, etree.tostring(partes[nome], xml_declaration=True, encoding="UTF-8", standalone=True) if i.filename == nome else dados)
    return 1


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

def _guardar_imagens(base, imagens):
    pasta = os.path.join(base, "imagens")
    for i, im in enumerate(imagens or [], 1):
        nome = os.path.basename(str(im.get("nome") or "").replace("\\", "/")).strip() or f"imagem-{i}.png"
        os.makedirs(pasta, exist_ok=True)
        if os.path.exists(os.path.join(pasta, nome)):
            nome = f"{i}-{nome}"
        with open(os.path.join(pasta, nome), "wb") as f:
            f.write(base64.b64decode(im["base64"]))


def abrir(ajustes, dados, imagens=None):
    _limpar_paradas()
    sessao = uuid.uuid4().hex
    base = os.path.join(PASTA, sessao)
    os.makedirs(base)
    shutil.copytree(GERADOR, os.path.join(base, "gerador"))
    aplicar_ajustes(os.path.join(base, "gerador"), ajustes)
    if os.path.isdir(REFERENCIA):
        shutil.copytree(REFERENCIA, os.path.join(base, "referencia"))
    os.makedirs(os.path.join(base, "saida"))
    _guardar_imagens(base, imagens)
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


def fim(sessao, voltar=False):
    """
    O que mudou no gerador (para a proposta guardar), os arquivos do último gerar e o resumo dele. A pasta some. `voltar`: a última
    mudança deixou o gerador com erro, e vale a última vez que gerou direito (sem nenhuma, a proposta como estava: nada).
    """
    base = _pasta(sessao)
    pasta = base
    try:
        if voltar:
            if not os.path.isdir(os.path.join(base, "_bom")):
                return {"ajustes": [], "arquivos": [], "resumo": None}
            base = os.path.join(base, "_bom")
        ajustes = []
        for rel, caminho in _mudados(os.path.join(base, "gerador")):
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
        shutil.rmtree(pasta, ignore_errors=True)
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
    for pasta in ("gerador", "referencia", "imagens", "saida"):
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


_paginas_fixas = {}


def _paginas_do_pdf(caminho):
    """O texto das páginas de um PDF do gerador (o proposta_base.pdf, das páginas fixas), guardado: ele quase nunca muda."""
    sha = _sha(caminho)
    if sha not in _paginas_fixas:
        from pypdf import PdfReader
        _paginas_fixas.clear()
        _paginas_fixas[sha] = [p.extract_text() or "" for p in PdfReader(caminho).pages]
    return _paginas_fixas[sha]


def _linhas_para_buscar(caminho):
    """O que a busca olha num arquivo: (onde, texto). O texto linha a linha, o Word por parágrafo, o PDF por página."""
    ext = caminho.rsplit(".", 1)[-1].lower()
    if ext == "docx":
        return [(f" (parágrafo {i})", "".join(ts)) for i, ts in enumerate(_textos_do_docx(caminho), 1)]
    if ext == "pdf":
        return [(f" (página {i})", l) for i, t in enumerate(_paginas_do_pdf(caminho), 1) for l in t.splitlines()]
    return [(f":{i}", l) for i, l in enumerate((_texto_de(caminho) or "").splitlines(), 1)]


def _buscar(base, a):
    try:
        rx = re.compile(str(a.get("padrao") or ""), re.I)
    except re.error as e:
        return {"ok": False, "texto": f"A expressão não vale: {e}."}
    if a.get("caminho"):
        alvos = [_seguro(base, a["caminho"])]
    else:
        alvos = [c for p in ("gerador", "referencia") for c in glob.glob(os.path.join(base, p, "**", "*"), recursive=True)]
    achados = []
    for caminho in sorted(alvos):
        if not os.path.isfile(caminho) or "__pycache__" in caminho:
            continue
        rel = os.path.relpath(caminho, base).replace(os.sep, "/")
        for onde, linha in _linhas_para_buscar(caminho):
            if rx.search(linha):
                achados.append(f"{rel}{onde}: {linha.strip()[:400]}")
                if len(achados) >= 200:
                    return {"ok": True, "texto": "\n".join(achados) + "\n… (parei em 200)"}
    return {"ok": True, "texto": "\n".join(achados) or "Nada encontrado."}


def _trocar(base, a):
    alvo = _gravavel(base, a.get("caminho"))
    word = alvo.lower().endswith(".docx")
    if not os.path.isfile(alvo) or not (word or _eh_texto(alvo)):
        return {"ok": False, "texto": "Esse arquivo não existe ou não é texto nem Word. As páginas fixas do proposta_base.pdf não se trocam: "
                                      "cubra o trecho e escreva por cima, em montar_proposta."}
    antigo, novo = str(a.get("antigo") or ""), str(a.get("novo") if a.get("novo") is not None else "")
    if word:
        n = _trocar_no_docx(alvo, antigo, novo) if antigo else 0
    else:
        t = _texto_de(alvo)
        n = t.count(antigo) if antigo else 0
    if n != 1:
        return {"ok": False, "texto": f"O trecho antigo aparece {n} vezes no arquivo; tem de aparecer uma vez só. Inclua mais texto em volta."}
    if not word:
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


def _imagens_das_paginas(caminho, de, ate, dpi=90):
    pasta = tempfile.mkdtemp(prefix="paginas_")
    try:
        subprocess.run(["pdftoppm", "-png", "-r", str(dpi), "-f", str(de), "-l", str(ate), caminho, os.path.join(pasta, "p")],
                       check=True, capture_output=True, timeout=60)
        imagens = []
        for nome in sorted(os.listdir(pasta)):
            with open(os.path.join(pasta, nome), "rb") as f:
                imagens.append(f.read())
        return imagens
    finally:
        shutil.rmtree(pasta, ignore_errors=True)


def _retrato(base):
    """Cada PDF da saida/, página por página, desenhado pequeno e resumido num código: para saber quais páginas mudaram."""
    return {nome: [hashlib.sha256(i).hexdigest() for i in _imagens_das_paginas(caminho, 1, 999, 40)]
            for nome, ext, caminho in _arquivos_da_saida(base) if ext == "pdf"}


def _o_que_mudou(base, antes, agora):
    """O que o gerar diz e mostra à IA: as páginas diferentes da geração anterior (as 4 primeiras, já nas imagens)."""
    linhas, imagens = [], []
    for nome, paginas in agora.items():
        de_antes = antes.get(nome, [])
        mudaram = [i for i, h in enumerate(paginas, 1) if i > len(de_antes) or de_antes[i - 1] != h]
        if not mudaram:
            continue
        mostra = mudaram[:MAX_PAGINAS_POR_VEZ - len(imagens)]
        for i in mostra:
            imagens += [base64.b64encode(b).decode("ascii") for b in _imagens_das_paginas(os.path.join(base, "saida", nome), i, i)]
        como = "nas imagens a seguir, em ordem" if len(mostra) == len(mudaram) else \
               f"as {len(mostra)} primeiras nas imagens a seguir, em ordem; as outras, com ver_paginas" if mostra else "veja com ver_paginas"
        linhas.append(f"Páginas que mudaram em {nome}: {', '.join(map(str, mudaram))} ({como}).")
    return "\n".join(linhas) or "Nenhuma página mudou desde a geração anterior.", imagens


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
    bom = os.path.join(base, "_bom")
    agora, mudou, imagens = _retrato(base), "", []
    try:
        with open(os.path.join(bom, "retrato.json"), encoding="utf-8") as f:
            mudou, imagens = _o_que_mudou(base, json.load(f), agora)
    except (OSError, ValueError):
        pass
    shutil.rmtree(bom, ignore_errors=True)
    for pasta in ("gerador", "saida"):
        shutil.copytree(os.path.join(base, pasta), os.path.join(bom, pasta), ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copy(os.path.join(base, "resumo.json"), os.path.join(bom, "resumo.json"))
    with open(os.path.join(bom, "retrato.json"), "w", encoding="utf-8") as f:
        json.dump(agora, f)
    nomes = [n for n, _e, _c in _arquivos_da_saida(base)]
    return {"ok": True, "texto": "Gerou: " + ", ".join(nomes) + "\nResumo do gerador: " + json.dumps(resumo, ensure_ascii=False) + (f"\n{mudou}" if mudou else ""),
            "arquivos": nomes, **({"imagens": imagens} if imagens else {})}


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
    return {"ok": True, "texto": f"Páginas {de} a {ate} de {total} de {a.get('arquivo')}, nas imagens a seguir, em ordem.",
            "imagens": [base64.b64encode(b).decode("ascii") for b in _imagens_das_paginas(alvo, de, ate)]}


# as seções do gerador que só interessam a quem mexe na paginação ou no visual do contrato: no panorama, só a lista das funções
SO_A_LISTA = ("paginação do contrato", "contrato no tema da proposta")


def _gerador_com_as_linhas(caminho):
    linhas = (_texto_de(caminho) or "").splitlines()
    titulos = [(i, m.group(1)) for i, l in enumerate(linhas, 1) for m in [re.match(r"^# -{20,}\s*(\S.*?)\s*(?:\(.*)?$", l)] if m]
    fora = {}
    for k, (ini, nome) in enumerate(titulos):
        if nome in SO_A_LISTA:
            fim_ = titulos[k + 1][0] - 1 if k + 1 < len(titulos) else len(linhas)
            fora.update({n: (ini, fim_, nome) for n in range(ini, fim_ + 1)})
    try:
        funcoes = {n.lineno: n for n in ast.parse("\n".join(linhas)).body if isinstance(n, ast.FunctionDef)}
    except SyntaxError:
        fora, funcoes = {}, {}
    r = []
    for i, l in enumerate(linhas, 1):
        if i not in fora:
            r.append(f"{i}\t{l}")
            continue
        ini, fim_, nome = fora[i]
        if i == ini:
            r.append(f"[linhas {ini} a {fim_}: {nome}. Só a lista das funções; para mexer nelas, leia com ler_arquivo]")
        if i in funcoes:
            f = funcoes[i]
            doc = (ast.get_docstring(f) or "").split("\n")[0]
            r.append(f"  linha {i}: def {f.name}({', '.join(x.arg for x in f.args.args)})" + (f": {doc}" if doc else ""))
    return len(linhas), "\n".join(r)


def _em_frases(texto):
    """O texto justificado sai do PDF com uma palavra por linha: junta de volta (de 4 em diante), e deixa o resto como está."""
    r, soltas = [], []
    for l in [*(x.strip() for x in texto.splitlines()), None]:
        if l is not None and l and " " not in l:
            soltas.append(l)
            continue
        r += [re.sub(r" ([.,;:!?])", r"\1", " ".join(soltas))] if len(soltas) >= 4 else soltas
        soltas = []
        if l:
            r.append(l)
    return "\n".join(r)


def _paginas_da_proposta(base, nome, textos):
    """Quantas páginas são da proposta (o contrato vem depois delas, no mesmo PDF)."""
    if "_VoiceNet_" in nome:
        return next((i for i, t in enumerate(textos) if re.search(r"CL[ÁA]USULA PRIMEIRA", t)), len(textos))
    try:
        with open(os.path.join(base, "resumo.json"), encoding="utf-8") as f:
            return min(int(json.load(f)["paginas_proposta"]), len(textos))
    except (OSError, ValueError, KeyError, TypeError):
        return len(textos)


def _mudados(g):
    """Os arquivos do gerador diferentes dos do pacote (ou novos): [(nome, caminho)]."""
    r = []
    for caminho in sorted(glob.glob(os.path.join(g, "**", "*"), recursive=True)):
        if os.path.isfile(caminho) and "__pycache__" not in caminho:
            rel = os.path.relpath(caminho, g).replace(os.sep, "/")
            original = os.path.join(GERADOR, rel)
            if not os.path.isfile(original) or _sha(original) != _sha(caminho):
                r.append((rel, caminho))
    return r


def _diferencas(base):
    """O que os pedidos de antes já mudaram nesta proposta, linha a linha (no Word, parágrafo a parágrafo): para desfazer ou continuar."""
    partes = []
    for rel, caminho in _mudados(os.path.join(base, "gerador")):
        original = os.path.join(GERADOR, rel)
        if not os.path.isfile(original):
            partes.append(f"gerador/{rel}: arquivo novo")
            continue
        if rel.lower().endswith(".docx"):
            de, para = (["".join(ts) for ts in _textos_do_docx(c)] for c in (original, caminho))
        else:
            de, para = ((_texto_de(c) or "").splitlines() for c in (original, caminho))
        linhas = list(difflib.unified_diff(de, para, lineterm="", n=1))[2:]
        partes.append(f"gerador/{rel}:\n" + ("\n".join(l[:600] for l in linhas) or "(mudou só o que não é texto)"))
    return _corta("\n".join(partes), 30000)


def _panorama(base, _a):
    """O que o Gestão manda para a IA com o pedido: a proposta de agora (gera, se ainda não gerou) e o gerador com as linhas."""
    partes = []
    if not _arquivos_da_saida(base):
        g = _gerar(base, {})
        if not g["ok"]:
            partes.append("A PROPOSTA DE AGORA não gerou:\n" + g["texto"])
    saida = _arquivos_da_saida(base)
    for nome, ext, caminho in saida:
        if ext != "pdf":
            continue
        from pypdf import PdfReader
        textos = [p.extract_text() or "" for p in PdfReader(caminho).pages]
        total, dela = len(textos), _paginas_da_proposta(base, nome, textos)
        partes.append("\n".join([
            f"A PROPOSTA DE AGORA, saida/{nome}: {total} páginas" + (f" ({dela} da proposta e {total - dela} do contrato)" if dela < total else ""),
            *(f"--- página {i} de {total} ---\n{_em_frases(t)}" for i, t in enumerate(textos[:dela], 1))]))
    for nome, ext, caminho in saida:
        if ext == "docx" and "_VoiceNet_" not in nome:
            titulos = [t for t in ("".join(ts).strip() for ts in _textos_do_docx(caminho)) if re.match(r"(CLÁUSULA|ANEXO|TERMO)\b", t)]
            partes.append("OS TÍTULOS DO CONTRATO (o texto inteiro está no modelo .docx: ache com buscar, mude com trocar_texto):\n" + "\n".join(titulos))
    mudou = _diferencas(base)
    if mudou:
        partes.append("O QUE ESTA PROPOSTA JÁ TEM DE DIFERENTE DO GERADOR ORIGINAL (- como era, + como está), dos pedidos de antes:\n" + mudou)
    n, script = _gerador_com_as_linhas(os.path.join(base, "gerador", "gerar_proposta.py"))
    partes.append(f"O GERADOR, gerador/gerar_proposta.py ({n} linhas), com o número de cada linha:\n{script}")
    return {"ok": True, "texto": _corta("\n\n".join(partes), 220000)}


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
    "panorama": _panorama,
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
