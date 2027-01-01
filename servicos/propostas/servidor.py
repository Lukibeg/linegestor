"""
O GERADOR DE PROPOSTAS do Ingline Gestão (Patch 2.6, decisão 0072), num contêiner só dele.

Quem faz o documento é o `gerador/gerar_proposta.py`, do jeito que veio do projeto "Luan - Propostas": este servidor só recebe
o JSON do Gestão, roda o script numa pasta temporária e devolve o resumo que ele imprime e os arquivos (o PDF e o .docx, da
Ingline e, quando há, da VoiceNet). Erro de dados (código 1) volta com a mensagem do script, em português.

- Uma geração por vez: o servidor atende um pedido de cada vez (duas conversões do LibreOffice ao mesmo tempo falham).
- Só na rede de dentro (o Gestão chama; ninguém de fora chega aqui) e sem saída para a internet.
- Sem banco e sem chave nenhuma: o que ele sabe é o que o pedido traz.

    GET  /saude   -> {"ok": true, "gerador": "<sha256 dos arquivos>", "versao": "<1ª linha do VERSAO.txt>"}
    POST /gerar   {"dados": {...}, "ajustes": [{"nome", "base64"}]?} -> {"ok": true, "resumo": {...}, "arquivos": [{"nome", "tipo", "empresa", "base64"}]}
                                   ou {"ok": false, "erro": "Campo obrigatório vazio: cnpj"}

A conversa com a IA (2.6.1, `sessoes.py`): "ajustes" são os arquivos do gerador que a IA mudou numa proposta; entram por cima do
pacote só na geração dela.

    POST /sessao                 {"dados", "ajustes", "imagens"?}  -> {"ok": true, "sessao": "<id>"}
    POST /sessao/<id>/ferramenta {"nome", "args"}      -> {"ok", "texto", "imagens"?, "arquivos"?}
    POST /sessao/<id>/dados      {"dados"}             -> {"ok": true}
    POST /sessao/<id>/fim        {"voltar"?}           -> {"ok": true, "ajustes", "arquivos", "resumo"}
"""
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer

import sessoes

AQUI = os.path.dirname(os.path.abspath(__file__))
GERADOR = os.path.join(AQUI, "gerador")
SCRIPT = os.path.join(GERADOR, "gerar_proposta.py")
# os ajustes de uma proposta podem trazer o PDF base ou os modelos .docx mudados
MAX_PEDIDO = int(os.environ.get("MAX_PEDIDO", str(80 * 1024 * 1024)))
PRAZO = int(os.environ.get("PRAZO_DA_GERACAO", "180"))


def versao_do_gerador():
    """O sha256 dos arquivos do gerador juntos (o que cada versão de proposta guarda) e a 1ª linha do VERSAO.txt."""
    h = hashlib.sha256()
    for nome in sorted(os.listdir(GERADOR)):
        if nome == "VERSAO.txt" or nome.startswith("."):
            continue
        with open(os.path.join(GERADOR, nome), "rb") as f:
            h.update(nome.encode() + b"\0" + hashlib.sha256(f.read()).digest())
    versao = ""
    try:
        with open(os.path.join(GERADOR, "VERSAO.txt"), encoding="utf-8") as f:
            versao = f.readline().strip()
    except OSError:
        pass
    return h.hexdigest(), versao


SHA, VERSAO = versao_do_gerador()


def mensagem_do_erro(stderr):
    """A última linha do stderr; o texto depois de 'ValueError: ' é o que a pessoa lê."""
    linhas = [l for l in (stderr or "").strip().splitlines() if l.strip()]
    if not linhas:
        return "O gerador parou sem dizer por quê."
    ultima = linhas[-1].strip()
    for prefixo in ("ValueError: ", "RuntimeError: "):
        if ultima.startswith(prefixo):
            return ultima[len(prefixo):]
    return ultima


def gerar(dados, ajustes=None):
    pasta = tempfile.mkdtemp(prefix="proposta_")
    try:
        script = SCRIPT
        if ajustes:
            # a proposta tem o gerador ajustado pela IA: uma cópia do pacote com os ajustes por cima
            copia = os.path.join(pasta, "gerador")
            shutil.copytree(GERADOR, copia)
            sessoes.aplicar_ajustes(copia, ajustes)
            script = os.path.join(copia, "gerar_proposta.py")
        entrada = os.path.join(pasta, "dados.json")
        saida = os.path.join(pasta, "saida")
        os.makedirs(saida)
        with open(entrada, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False)
        try:
            r = subprocess.run([sys.executable, "-I", script, entrada, saida], capture_output=True, text=True, timeout=PRAZO, cwd=pasta)
        except subprocess.TimeoutExpired:
            return 200, {"ok": False, "erro": f"O gerador passou de {PRAZO} segundos e foi parado. Tente de novo."}
        if r.returncode != 0:
            return 200, {"ok": False, "erro": mensagem_do_erro(r.stderr)}
        texto = r.stdout.strip()
        try:
            resumo = json.loads(texto[texto.index("{"):])
        except ValueError:
            return 200, {"ok": False, "erro": "O gerador terminou, mas o resumo dele não veio como esperado."}
        arquivos = []
        for nome in sorted(os.listdir(saida)):
            caminho = os.path.join(saida, nome)
            if not os.path.isfile(caminho):
                continue
            ext = nome.rsplit(".", 1)[-1].lower()
            if ext not in ("pdf", "docx"):
                continue
            with open(caminho, "rb") as f:
                arquivos.append({
                    "nome": nome, "tipo": ext, "empresa": "VoiceNet" if "_VoiceNet_" in nome else "Ingline",
                    "base64": base64.b64encode(f.read()).decode("ascii"),
                })
        return 200, {"ok": True, "resumo": resumo, "arquivos": arquivos, "gerador": SHA}
    finally:
        shutil.rmtree(pasta, ignore_errors=True)


class Pedido(BaseHTTPRequestHandler):
    server_version = "propostas"

    def _responder(self, status, corpo):
        b = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if self.path == "/saude":
            return self._responder(200, {"ok": True, "gerador": SHA, "versao": VERSAO})
        return self._responder(404, {"ok": False, "erro": "Não existe."})

    def _corpo(self):
        tamanho = int(self.headers.get("Content-Length") or 0)
        if tamanho <= 0 or tamanho > MAX_PEDIDO:
            raise ValueError("O pedido veio vazio ou grande demais.")
        try:
            corpo = json.loads(self.rfile.read(tamanho).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise ValueError("O pedido não veio em JSON.")
        if not isinstance(corpo, dict):
            raise ValueError("O pedido não veio em JSON.")
        return corpo

    def do_POST(self):
        try:
            corpo = self._corpo()
        except ValueError as e:
            return self._responder(400, {"ok": False, "erro": str(e)})
        ajustes = corpo.get("ajustes") or []
        if not isinstance(ajustes, list):
            return self._responder(400, {"ok": False, "erro": "Os ajustes vieram num formato errado."})
        if self.path == "/gerar":
            if not isinstance(corpo.get("dados"), dict):
                return self._responder(400, {"ok": False, "erro": "O pedido não trouxe os dados da proposta."})
            try:
                status, resposta = gerar(corpo["dados"], ajustes)
            except (ValueError, KeyError) as e:
                return self._responder(400, {"ok": False, "erro": f"Os ajustes da proposta não valem: {e}"})
            return self._responder(status, resposta)
        if self.path == "/sessao":
            if not isinstance(corpo.get("dados"), dict):
                return self._responder(400, {"ok": False, "erro": "O pedido não trouxe os dados da proposta."})
            try:
                return self._responder(200, {"ok": True, "sessao": sessoes.abrir(ajustes, corpo["dados"], corpo.get("imagens"))})
            except (ValueError, KeyError) as e:
                return self._responder(400, {"ok": False, "erro": f"Os ajustes da proposta não valem: {e}"})
        partes = self.path.strip("/").split("/")
        if len(partes) == 3 and partes[0] == "sessao":
            sessao, acao = partes[1], partes[2]
            try:
                if acao == "ferramenta":
                    return self._responder(200, sessoes.ferramenta(sessao, str(corpo.get("nome") or ""), corpo.get("args") or {}))
                if acao == "dados" and isinstance(corpo.get("dados"), dict):
                    sessoes.trocar_dados(sessao, corpo["dados"])
                    return self._responder(200, {"ok": True})
                if acao == "fim":
                    return self._responder(200, {"ok": True, **sessoes.fim(sessao, voltar=bool(corpo.get("voltar")))})
            except KeyError:
                return self._responder(404, {"ok": False, "erro": "A pasta de trabalho dessa conversa não existe mais (passou de 30 minutos parada)."})
        return self._responder(404, {"ok": False, "erro": "Não existe."})

    def log_message(self, formato, *args):
        sys.stderr.write("[propostas] " + (formato % args) + "\n")


def main():
    porta = int(os.environ.get("PORTA", "8080"))
    # HTTPServer (e não o Threading): um pedido de cada vez
    servidor = HTTPServer(("0.0.0.0", porta), Pedido)
    sys.stderr.write(f"[propostas] pronto na porta {porta}, gerador {SHA[:12]} ({VERSAO})\n")
    servidor.serve_forever()


if __name__ == "__main__":
    main()
