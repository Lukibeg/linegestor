# O gerador de propostas (Patch 2.6, decisão 0072). A base é a imagem oficial do Playwright para Python (Ubuntu 24.04), que já
# traz o Playwright 1.63 e o Chromium dele — o mesmo que o gerar_proposta.py usa para desenhar o contrato no visual da
# proposta. Por cima: o LibreOffice (os documentos da VoiceNet e a reserva do contrato), as fontes que os .docx da VoiceNet
# pedem e os pacotes do gerador, nas versões em que ele foi testado. Roda com o usuário sem poder nenhum da imagem (pwuser);
# só na rede de dentro, sem internet.
FROM mcr.microsoft.com/playwright/python:v1.63.0-noble
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-writer fonts-liberation fonts-crosextra-carlito fonts-inter fonts-montserrat fontconfig poppler-utils \
 && fc-cache -f \
 && rm -rf /var/lib/apt/lists/*
COPY gerador/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --break-system-packages -r /tmp/requirements.txt
# 2.6.1: a conversa com a IA (sessoes.py): o pdftoppm (poppler-utils, acima) mostra as páginas à IA, e o python-docx ajuda a
# mexer nos modelos .docx
RUN pip install --no-cache-dir --break-system-packages python-docx==1.1.2
WORKDIR /app
COPY servidor.py sessoes.py testar_exemplos.py teste_sessoes.py ./
COPY referencia/ ./referencia/
COPY gerador/ ./gerador/
COPY exemplos/ ./exemplos/
USER pwuser
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD python3 -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8080/saude',timeout=4)"
CMD ["python3", "servidor.py"]
