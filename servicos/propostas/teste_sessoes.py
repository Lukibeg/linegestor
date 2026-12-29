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

    # ---- 2.6.5: a IA começa sabendo a proposta, mexe no contrato em Word, usa a imagem que a pessoa mandou e não perde o que já gerou

    def test_o_panorama_traz_a_proposta_de_agora_e_o_gerador_com_o_numero_das_linhas(self):
        s = sessoes.abrir([], DADOS)
        r = sessoes.ferramenta(s, "panorama", {})
        self.assertTrue(r["ok"], r["texto"])
        t = r["texto"]
        # o PDF de agora: o texto de cada página da proposta e, do contrato, os títulos das cláusulas
        self.assertIn("PropostaContrato_Ingline_EXE.002.pdf: 16 páginas (7 da proposta e 9 do contrato)", t)
        self.assertIn("--- página 6 de 16 ---", t)
        self.assertIn("Total mensal", t)
        # o texto justificado sai do PDF com uma palavra por linha: aqui vem em frase
        self.assertIn("O aceite desta proposta e a assinatura do contrato são feitos juntos, no Termo Único", t)
        self.assertIn("CLÁUSULA QUINTA – DO REAJUSTE", t)
        # o gerador: a função dos valores inteira, com as linhas; do visual do contrato, só a lista das funções
        self.assertIn("438\tdef _investimento(d, L, gap_cond, pad_cima, pad_baixo, gap_item, th, gap_total):", t)
        self.assertIn("2067\tdef main():", t)
        self.assertIn("linha 1458: def contrato_html(docx_path, d, chave, assets)", t)
        self.assertNotIn("1458\tdef contrato_html", t)
        self.assertLess(len(t), 110000)

    def test_o_panorama_diz_o_que_os_pedidos_de_antes_ja_mudaram_no_gerador(self):
        s = sessoes.abrir([], DADOS)
        self.assertNotIn("JÁ TEM DE DIFERENTE", sessoes.ferramenta(s, "panorama", {})["texto"])
        sessoes.ferramenta(s, "trocar_texto", {"caminho": "gerador/gerar_proposta.py", "antigo": '"Total mensal", "Inter-600"', "novo": '"Total por mês", "Inter-600"'})
        sessoes.ferramenta(s, "trocar_texto", {"caminho": "gerador/contrato_linepbx.docx", "antigo": "Índice Geral de Preços do Mercado (IGP-M)", "novo": "IPCA"})
        sessoes.ferramenta(s, "escrever_arquivo", {"caminho": "gerador/nota.txt", "conteudo": "oi"})
        ajustes = sessoes.fim(s)["ajustes"]
        t = sessoes.ferramenta(sessoes.abrir(ajustes, DADOS), "panorama", {})["texto"]
        self.assertIn("O QUE ESTA PROPOSTA JÁ TEM DE DIFERENTE DO GERADOR ORIGINAL", t)
        self.assertIn('-    texto(c, x + 18, t + 17 + dy, "Total mensal", "Inter-600", 11, WHITE)', t)
        self.assertIn('+    texto(c, x + 18, t + 17 + dy, "Total por mês", "Inter-600", 11, WHITE)', t)
        self.assertIn("+As partes, desde já elegem como critério de reajuste o IPCA, divulgado", t)
        self.assertIn("gerador/nota.txt: arquivo novo", t)

    def test_no_panorama_com_a_voicenet_o_contrato_dela_nao_entra(self):
        with open(os.path.join(sessoes.AQUI, "exemplos", "exemplo5_voicenet_docs.json"), encoding="utf-8") as f:
            s = sessoes.abrir([], json.load(f))
        t = sessoes.ferramenta(s, "panorama", {})["texto"]
        self.assertRegex(t, r"PropostaContrato_VoiceNet_BA-EXE\.005\.pdf: 11 páginas \(\d da proposta e \d+ do contrato\)")
        self.assertNotIn("CLÁUSULA PRIMEIRA -", t.split("PropostaContrato_VoiceNet_BA-EXE.005.pdf")[1].split("OS TÍTULOS DO CONTRATO")[0])
        self.assertLess(len(t), 110000)

    def test_buscar_e_trocar_tambem_no_contrato_em_word_e_nas_paginas_fixas(self):
        s = sessoes.abrir([], DADOS)
        achou = sessoes.ferramenta(s, "buscar", {"padrao": "IGP-M"})
        self.assertIn("gerador/contrato_linepbx.docx (parágrafo 29): ", achou["texto"])
        # a página fixa, que só tem no PDF base
        self.assertRegex(sessoes.ferramenta(s, "buscar", {"padrao": "Hospital Sotero"})["texto"], r"gerador/proposta_base\.pdf \(página \d+\)")
        r = sessoes.ferramenta(s, "trocar_texto", {
            "caminho": "gerador/contrato_linepbx.docx", "antigo": "o Índice Geral de Preços do Mercado (IGP-M), divulgado pela Fundação Getúlio Vargas (FGV)",
            "novo": "o Índice Nacional de Preços ao Consumidor Amplo (IPCA), divulgado pelo IBGE"})
        self.assertTrue(r["ok"], r["texto"])
        g = sessoes.ferramenta(s, "gerar_proposta", {})
        self.assertTrue(g["ok"], g["texto"])
        pdf = [a for a in g["arquivos"] if a.endswith(".pdf")][0]
        self.assertIn("IPCA", sessoes.ferramenta(s, "ler_texto_pdf", {"arquivo": pdf})["texto"])
        self.assertEqual([a["nome"] for a in sessoes.fim(s)["ajustes"]], ["contrato_linepbx.docx"])

    def test_trocar_no_word_um_trecho_partido_em_pedacos_e_recusar_o_que_aparece_mais_de_uma_vez(self):
        s = sessoes.abrir([], DADOS)
        # o e-mail do suporte é um pedaço à parte do Word (o link): o trecho passa por três
        antigo = "E-Mail (suporte@inglinesystems.com.br)"
        base = os.path.join(sessoes.PASTA, s, "gerador", "contrato_linepbx.docx")
        partido = [ts for ts in sessoes._textos_do_docx(base) if antigo in "".join(ts)]
        self.assertTrue(partido and all(antigo not in t for t in partido[0]), "o exemplo deixou de estar partido")
        r = sessoes.ferramenta(s, "trocar_texto", {"caminho": "gerador/contrato_linepbx.docx", "antigo": antigo, "novo": "telefone (71) 3034-8350"})
        self.assertTrue(r["ok"], r["texto"])
        self.assertTrue(any("telefone (71) 3034-8350" in "".join(ts) for ts in sessoes._textos_do_docx(base)))
        dup = sessoes.ferramenta(s, "trocar_texto", {"caminho": "gerador/contrato_linepbx.docx", "antigo": "CONTRATANTE", "novo": "X"})
        self.assertFalse(dup["ok"])
        self.assertIn("aparece", dup["texto"])

    def test_a_imagem_que_a_pessoa_mandou_fica_na_pasta_e_entra_na_proposta(self):
        ponto = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
        s = sessoes.abrir([], DADOS, [{"nome": "../logo do cliente.png", "base64": ponto}])
        self.assertIn("imagens/logo do cliente.png", sessoes.ferramenta(s, "listar_arquivos", {})["texto"])
        py = sessoes.ferramenta(s, "rodar_python", {"codigo": "import shutil; shutil.copy('imagens/logo do cliente.png', 'gerador/logo_cliente.png')"})
        self.assertTrue(py["ok"], py["texto"])
        # só o que vai para gerador/ fica com a proposta
        self.assertEqual([a["nome"] for a in sessoes.fim(s)["ajustes"]], ["logo_cliente.png"])

    def test_o_gerar_ja_mostra_as_paginas_que_mudaram_e_diz_quando_nada_mudou(self):
        s = sessoes.abrir([], DADOS)
        # a 1ª vez não tem com o que comparar
        self.assertNotIn("mudaram", sessoes.ferramenta(s, "gerar_proposta", {})["texto"])
        igual = sessoes.ferramenta(s, "gerar_proposta", {})
        self.assertIn("Nenhuma página mudou desde a geração anterior.", igual["texto"])
        self.assertNotIn("imagens", igual)
        # a cor também conta (o texto da página é o mesmo): a do rodapé muda em todas as páginas da proposta, menos na capa
        sessoes.ferramenta(s, "trocar_texto", {"caminho": "gerador/gerar_proposta.py", "antigo": '"Total mensal", "Inter-600", 11, WHITE', "novo": '"Total mensal", "Inter-600", 11, NAVY'})
        g = sessoes.ferramenta(s, "gerar_proposta", {})
        self.assertIn("Páginas que mudaram em PropostaContrato_Ingline_EXE.002.pdf: 6 (nas imagens a seguir, em ordem).", g["texto"])
        self.assertEqual(len(g["imagens"]), 1)
        self.assertTrue(base64.b64decode(g["imagens"][0]).startswith(b"\x89PNG"))
        sessoes.ferramenta(s, "trocar_texto", {"caminho": "gerador/gerar_proposta.py", "antigo": '"Inter-600", 7.6, MUTED, alinhamento="dir")', "novo": '"Inter-600", 7.6, BLUE, alinhamento="dir")'})
        g = sessoes.ferramenta(s, "gerar_proposta", {})
        self.assertIn(": 2, 3, 4, 5, 6, 7 (as 4 primeiras nas imagens a seguir, em ordem; as outras, com ver_paginas).", g["texto"])
        self.assertEqual(len(g["imagens"]), 4)

    def test_volta_ao_ultimo_que_gerou_quando_a_mudanca_seguinte_quebrou_o_gerador(self):
        s = sessoes.abrir([], DADOS)
        sessoes.ferramenta(s, "trocar_texto", {"caminho": "gerador/gerar_proposta.py", "antigo": '"Total mensal", "Inter-600"', "novo": '"Total por mês", "Inter-600"'})
        self.assertTrue(sessoes.ferramenta(s, "gerar_proposta", {})["ok"])
        sessoes.ferramenta(s, "escrever_arquivo", {"caminho": "gerador/gerar_proposta.py", "conteudo": "raise SystemExit('quebrei')\n"})
        self.assertFalse(sessoes.ferramenta(s, "gerar_proposta", {})["ok"])
        fim = sessoes.fim(s, voltar=True)
        self.assertEqual([a["nome"] for a in fim["ajustes"]], ["gerar_proposta.py"])
        self.assertIn("Total por mês", base64.b64decode(fim["ajustes"][0]["base64"]).decode("utf-8"))
        self.assertTrue([a for a in fim["arquivos"] if a["tipo"] == "pdf"])
        self.assertIn("total_mensal", fim["resumo"])

    def test_sem_nenhuma_mudanca_que_gerou_o_voltar_devolve_a_proposta_como_estava(self):
        s = sessoes.abrir([], DADOS)
        sessoes.ferramenta(s, "panorama", {})
        sessoes.ferramenta(s, "escrever_arquivo", {"caminho": "gerador/gerar_proposta.py", "conteudo": "raise SystemExit('quebrei')\n"})
        self.assertEqual(sessoes.fim(s, voltar=True)["ajustes"], [])


if __name__ == "__main__":
    unittest.main()
