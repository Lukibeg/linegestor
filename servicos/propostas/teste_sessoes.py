"""
Os testes das pastas de trabalho da IA (2.6.1): a IA da conversa das Propostas muda o gerador de uma proposta (o pedido do Luan,
18/12: "qualquer coisa, inclusive a estrutura"), gera e confere. Roda o gerador de verdade (o Chrome e o LibreOffice daqui).

    python3 -m unittest teste_sessoes      (na pasta servicos/propostas)
"""
import base64
import json
import os
import unittest

import sessoes
import servidor

AQUI = os.path.dirname(os.path.abspath(__file__))
DADOS = json.load(open(os.path.join(AQUI, "exemplos", "exemplo2_linepbx_comodato.json"), encoding="utf-8"))


def b64(t):
    return base64.b64encode(t.encode("utf-8")).decode("ascii")


class Sessoes(unittest.TestCase):
    def tearDown(self):
        sessoes.fechar_todas()

    def test_ferramentas_mudam_o_gerador_desta_proposta_e_o_fim_devolve_so_o_que_mudou(self):
        s = sessoes.abrir([], DADOS)
        lista = sessoes.ferramenta(s, "listar_arquivos", {})
        self.assertIn("gerador/gerar_proposta.py", lista["texto"])
        self.assertIn("referencia/GUIA_DA_PROPOSTA.md", lista["texto"])
        self.assertIn("dados.json", lista["texto"])
        achou = sessoes.ferramenta(s, "buscar", {"padrao": "def rodape", "caminho": "gerador/gerar_proposta.py"})
        self.assertIn("gerador/gerar_proposta.py:274:", achou["texto"])
        lido = sessoes.ferramenta(s, "ler_arquivo", {"caminho": "gerador/gerar_proposta.py", "linha_inicial": 274, "linhas": 2})
        self.assertIn("274\tdef rodape(c, d, n_pag):", lido["texto"])
        # a troca: o texto tem de aparecer uma vez só
        dup = sessoes.ferramenta(s, "trocar_texto", {"caminho": "gerador/gerar_proposta.py", "antigo": "import", "novo": "x"})
        self.assertFalse(dup["ok"])
        self.assertIn("aparece", dup["texto"])
        r = sessoes.ferramenta(s, "trocar_texto", {
            "caminho": "gerador/gerar_proposta.py",
            "antigo": "texto(c, 45, H - 31 - 8, f\"Proposta {d['numero_proposta']}  ·  {d['cliente']}\"",
            "novo": "texto(c, 45, H - 31 - 8, f\"Proposta {d['numero_proposta']}  ·  {d['cliente']}  ·  VALIDA ATE O NATAL\"",
        })
        self.assertTrue(r["ok"], r["texto"])
        g = sessoes.ferramenta(s, "gerar_proposta", {})
        self.assertTrue(g["ok"], g["texto"])
        self.assertIn("total_mensal", g["texto"])
        pdf = [a for a in g["arquivos"] if a.endswith(".pdf")][0]
        texto = sessoes.ferramenta(s, "ler_texto_pdf", {"arquivo": pdf, "pagina": 2})
        self.assertIn("VALIDA ATE O NATAL", texto["texto"])
        imgs = sessoes.ferramenta(s, "ver_paginas", {"arquivo": pdf, "de": 1, "ate": 2})
        self.assertTrue(imgs["ok"], imgs["texto"])
        self.assertEqual(len(imgs["imagens"]), 2)
        self.assertTrue(base64.b64decode(imgs["imagens"][0]).startswith(b"\x89PNG"))
        # rodar Python na pasta: pode criar arquivo novo no gerador
        py = sessoes.ferramenta(s, "rodar_python", {"codigo": "open('gerador/nota.txt','w').write('oi'); print(2+2)"})
        self.assertTrue(py["ok"])
        self.assertIn("4", py["texto"])
        fim = sessoes.fim(s)
        self.assertEqual(sorted(a["nome"] for a in fim["ajustes"]), ["gerar_proposta.py", "nota.txt"])
        self.assertEqual(sorted(a["nome"] for a in fim["arquivos"]), sorted(g["arquivos"]))
        self.assertIn("total_mensal", fim["resumo"])
        with self.assertRaises(KeyError):
            sessoes.ferramenta(s, "listar_arquivos", {})

    def test_caminho_fora_da_pasta_e_a_referencia_nao_se_mexem(self):
        s = sessoes.abrir([], DADOS)
        fora = sessoes.ferramenta(s, "ler_arquivo", {"caminho": "../../etc/passwd"})
        self.assertFalse(fora["ok"])
        ref = sessoes.ferramenta(s, "escrever_arquivo", {"caminho": "referencia/GUIA_DA_PROPOSTA.md", "conteudo": "x"})
        self.assertFalse(ref["ok"])
        self.assertIn("gerador/", ref["texto"])

    def test_os_dados_trocam_e_o_ajuste_entra_por_cima_do_pacote_no_gerar(self):
        s = sessoes.abrir([], DADOS)
        sessoes.trocar_dados(s, {**DADOS, "cliente": "Cliente Trocado"})
        sessoes.ferramenta(s, "trocar_texto", {
            "caminho": "gerador/gerar_proposta.py",
            "antigo": "texto(c, 45, H - 31 - 8, f\"Proposta {d['numero_proposta']}  ·  {d['cliente']}\"",
            "novo": "texto(c, 45, H - 31 - 8, f\"Proposta {d['numero_proposta']}  ·  {d['cliente']}  ·  AJUSTE DA IA\"",
        })
        ajustes = sessoes.fim(s)["ajustes"]
        status, r = servidor.gerar(DADOS, ajustes)
        self.assertTrue(r["ok"], r.get("erro"))
        pdf = [a for a in r["arquivos"] if a["tipo"] == "pdf"][0]
        caminho = os.path.join(sessoes.PASTA_DE_TESTE, "p.pdf")
        os.makedirs(sessoes.PASTA_DE_TESTE, exist_ok=True)
        open(caminho, "wb").write(base64.b64decode(pdf["base64"]))
        self.assertIn("AJUSTE DA IA", sessoes.texto_do_pdf(caminho, 2))
        # sem ajuste, o pacote de sempre
        status, r2 = servidor.gerar(DADOS, [])
        open(caminho, "wb").write(base64.b64decode([a for a in r2["arquivos"] if a["tipo"] == "pdf"][0]["base64"]))
        self.assertNotIn("AJUSTE DA IA", sessoes.texto_do_pdf(caminho, 2))

    def test_o_script_quebrado_volta_com_o_fim_do_erro_para_a_ia_consertar(self):
        s = sessoes.abrir([], DADOS)
        sessoes.ferramenta(s, "escrever_arquivo", {"caminho": "gerador/gerar_proposta.py", "conteudo": "raise SystemExit('quebrei de proposito')\n"})
        g = sessoes.ferramenta(s, "gerar_proposta", {})
        self.assertFalse(g["ok"])
        self.assertIn("quebrei de proposito", g["texto"])


if __name__ == "__main__":
    unittest.main()
