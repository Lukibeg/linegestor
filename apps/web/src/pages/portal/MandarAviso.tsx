/**
 * Mandar de novo um aviso que está no ar, só para quem ainda não viu ou para todos os que têm acesso ao portal (Patch 2.6.6, decisões 0082 e
 * 0084; o Luan: "quero ter uma opção de enviar para quem ainda n visualizou"). O que é só para supervisores vai só para eles. O link é o mesmo
 * e nada muda no portal: sai só o e-mail e o WhatsApp.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { semNinguemParaMandar, type AvisoDoPortalNaEquipe } from '@gestor/shared';
import { api, IS_DEMO } from '../../api/index.js';
import { Carregando, Confirmar, mensagemErro, Modal, Spinner, useToast } from '../../components/ui/index.js';
import { mensagensQueSaem, paraQuemVai, quemNaoRecebe, SEM_WHATSAPP } from './contas.js';
import { CamposDoEnvio, ParaQuemMandar, PeloWhatsApp, useEnvioDoAviso, type Canais } from './EnvioDoAviso.js';
import { SoSupervisores } from './Supervisores.js';

export function JanelaDeMandar({ aviso, canais, onFechar }: { aviso: AvisoDoPortalNaEquipe; canais: Canais; onFechar: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['portal-admin', 'quem-viu', 'aviso', aviso.id], queryFn: () => api.portalAdmin.quemViuOAviso(aviso.id), staleTime: 0 });
  const [so, setSo] = useState(true);
  const [erro, setErro] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const envio = useEnvioDoAviso(canais, { whatsapp: true, link: aviso.link });
  const d = q.data;
  const conta = d ? (so ? d.envio.naoViram : d.envio.todos) : null;
  const naoRecebe = d && so ? quemNaoRecebe(d.naoViram, envio.dados) : null;

  const mandar = useMutation({
    mutationFn: () => api.portalAdmin.mandarAviso(aviso.id, { soQuemNaoViu: so, ...envio.dados }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['portal-admin', 'avisos'] }); toast.push('ok', 'O envio está saindo'); onFechar(); },
    onError: (e) => { setErro(mensagemErro(e)); setConfirmar(false); },
  });
  const conferir = () => {
    if (!envio.email && !envio.whatsapp) { setErro('Marque por onde mandar: o WhatsApp, o e-mail ou os dois.'); return; }
    if (envio.problema) { setErro(envio.problema); return; }
    const ninguem = d && conta && semNinguemParaMandar(envio.dados, conta, { pessoas: d.pessoas, faltam: so ? d.naoViram.length : null, soSupervisores: d.soSupervisores });
    if (ninguem) { setErro(ninguem); return; }
    setConfirmar(true);
  };
  const ninguem = !!d && !(so ? d.naoViram.length : d.pessoas);
  return (
    <>
      <Modal open onClose={onFechar} titulo={<span className="min-w-0">Mandar o aviso {aviso.soSupervisores && <SoSupervisores />}<span className="block text-[12.5px] font-normal text-muted">{aviso.titulo}</span></span>} largura="max-w-2xl"
        rodape={<>
          <button type="button" className="btn-secondary" onClick={onFechar}>Cancelar</button>
          <button type="button" className="btn-primary" id="mandar-agora" disabled={!d || mandar.isPending || ninguem} onClick={conferir}>{mandar.isPending ? <Spinner className="text-white" /> : 'Mandar'}</button>
        </>}>
        {q.isLoading ? <Carregando /> : q.isError || !d ? <p className="text-bad text-sm">{mensagemErro(q.error)}</p> : (
          <div className="flex flex-col gap-3.5" id="mandar-aviso">
            <div>
              <div className="label">Para quem</div>
              <ParaQuemMandar so={so} onChange={(v) => { setSo(v); setErro(''); }} />
              <p className="text-[12.5px] text-ink-2 mt-2" id="mandar-conta" role="status">
                {paraQuemVai(d, so)}
                {naoRecebe && <span className="block mt-1 text-signal" id="mandar-nao-recebe">{naoRecebe} <Link className="link" to={SEM_WHATSAPP} target={IS_DEMO ? undefined : '_blank'}>Completar nos acessos</Link></span>}
              </p>
            </div>
            <fieldset className="rounded-lg border border-line p-3 flex flex-col gap-2.5 min-w-0">
              <legend className="label px-1 mb-0">Por onde</legend>
              <CamposDoEnvio envio={envio} canais={canais} mensagem={{ titulo: aviso.titulo, texto: aviso.texto, tom: aviso.tom, artigoId: aviso.artigo?.noAr ? aviso.artigo.id : null }} conta={conta} aoMudar={() => setErro('')} />
              <p className="text-[12px] text-muted">Vai agora, com o mesmo link. No portal, o aviso continua como está.</p>
            </fieldset>
            {erro && <p className="text-bad text-[13.5px]" role="alert">{erro}</p>}
          </div>
        )}
      </Modal>
      {/* fora da janela: uma janela não mora dentro da outra */}
      {confirmar && conta && <Confirmar open onClose={() => setConfirmar(false)} loading={mandar.isPending} titulo="Mandar agora" botao="Mandar" onConfirm={() => mandar.mutate()}
        texto={<>
          O aviso <b>{aviso.titulo}</b> é mandado agora para {mensagensQueSaem(envio.dados, conta)}, {so ? 'só para quem ainda não viu' : 'também para quem já viu'}<PeloWhatsApp envio={envio} />. O que for mandado não tem como desfazer.
        </>} />}
    </>
  );
}
