/**
 * A escolha dos arquivos de uma proposta (PDF ou Word, até 20 MB): no Anexar da feita fora (2.6.1), até 4; no Substituir o arquivo de
 * uma versão (2.6.5), um.
 */
import { useState } from 'react';
import { FileUp, Paperclip, X } from 'lucide-react';
import { MAX_ANEXOS_DA_PROPOSTA, MAX_BYTES_DO_ANEXO_DA_PROPOSTA } from '@gestor/shared';
import { tamanhoDoArquivo } from './comum.js';

export type Escolhido = { nome: string; bytes: number; conteudo: string };

/** Os arquivos escolhidos, lidos como data URL; o que não é PDF nem Word, ou passa de 20 MB, já avisa aqui (o servidor confere de novo). */
function lerArquivos(lista: FileList): Promise<{ ok: Escolhido[]; erros: string[] }> {
  const erros: string[] = [];
  const bons = [...lista].filter((f) => {
    if (!/\.(pdf|docx)$/i.test(f.name)) { erros.push(`"${f.name}" não é PDF nem Word (.docx).`); return false; }
    if (f.size > MAX_BYTES_DO_ANEXO_DA_PROPOSTA) { erros.push(`"${f.name}" passa de 20 MB.`); return false; }
    return true;
  });
  return Promise.all(bons.map((f) => new Promise<Escolhido>((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok({ nome: f.name, bytes: f.size, conteudo: String(r.result) });
    r.onerror = () => falha(new Error(`Não deu para ler "${f.name}".`));
    r.readAsDataURL(f);
  }))).then((ok) => ({ ok, erros }));
}

/** A escolha dos arquivos (até 4; no Substituir, um), com a lista e o tirar. */
export function EscolherArquivos({ arquivos, mudar, max = MAX_ANEXOS_DA_PROPOSTA, titulo = 'Os arquivos da proposta' }: {
  arquivos: Escolhido[]; mudar: (a: Escolhido[]) => void; max?: number; titulo?: string;
}) {
  const [erros, setErros] = useState<string[]>([]);
  const cabe = max - arquivos.length;
  const varios = max > 1;
  return (
    <div className="flex flex-col gap-2">
      <span className="label mb-0">{titulo}</span>
      {!!arquivos.length && (
        <ul className="flex flex-col gap-1" id="anexar-escolhidos">
          {arquivos.map((a, i) => (
            <li key={`${a.nome}-${i}`} className="flex items-center gap-2 text-[13px] rounded-lg bg-surface-2 px-2.5 py-1.5 min-w-0">
              <Paperclip size={14} className="text-muted shrink-0" aria-hidden />
              <span className="truncate flex-1 min-w-0" title={a.nome}>{a.nome}</span>
              <span className="text-muted tabular-nums shrink-0">{tamanhoDoArquivo(a.bytes)}</span>
              <button type="button" className="btn-ghost btn-xs px-1" onClick={() => mudar(arquivos.filter((_, j) => j !== i))} aria-label={`Tirar ${a.nome}`}><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      {cabe > 0 && (
        <label className="btn-secondary btn-sm self-start cursor-pointer">
          <FileUp size={14} aria-hidden /> {arquivos.length ? 'Mais um arquivo' : 'Escolher o PDF ou o Word'}
          <input type="file" className="sr-only" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple={varios} id="anexar-arquivo"
            onChange={(e) => {
              const lista = e.target.files;
              if (!lista?.length) return;
              void lerArquivos(lista).then(({ ok, erros: e2 }) => { setErros(e2); mudar([...arquivos, ...ok].slice(0, max)); });
              e.target.value = '';
            }} />
        </label>
      )}
      <p className="text-[12px] text-muted">{varios ? `PDF ou Word (.docx), até 20 MB cada, até ${max} arquivos (a proposta, o contrato…).` : 'PDF ou Word (.docx), até 20 MB.'}</p>
      {!!erros.length && <ul className="text-bad text-[13px]" role="alert">{erros.map((e) => <li key={e}>{e}</li>)}</ul>}
    </div>
  );
}
