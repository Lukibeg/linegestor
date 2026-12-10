/**
 * Portal do cliente — a Minha conta (Patch 1.8; a cara nova, 2.5): quem está logado e a troca da senha. O nome e o login são do
 * suporte (quem cria o acesso); a equipe, que entra com o login do Gestor, troca a senha no Gestor.
 */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, LogOut } from 'lucide-react';
import { api, logoSrc } from '../api/index.js';
import type { EuPortal } from '../api/types.js';
import { LogoCliente, mensagemErro, Spinner, useToast } from '../components/ui/index.js';
import { CampoSenha, RegrasDaSenha, regrasDaSenha, useTituloDaAba } from './comum.js';

export function Conta({ eu }: { eu: EuPortal }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirmar, setConfirmar] = useState('');
  useTituloDaAba('Minha conta', eu.portal.titulo);
  const regras = regrasDaSenha(nova, confirmar);
  const trocar = useMutation({
    mutationFn: () => api.portal.trocarSenha(atual, nova),
    onSuccess: () => { setAtual(''); setNova(''); setConfirmar(''); toast.push('ok', 'Senha trocada. Nos outros aparelhos, é preciso entrar de novo.'); },
  });
  const sair = useMutation({
    mutationFn: () => api.portal.sair(),
    onSettled: () => { qc.removeQueries({ queryKey: ['portal'] }); navigate('/portal/entrar', { replace: true }); },
  });
  return (
    <div className="max-w-[600px]">
      <h1 className="p-titulo">Minha conta</h1>
      <section className="p-superficie p-4 sm:p-5 mt-5 flex items-center gap-4" aria-label="Quem está logado">
        <LogoCliente src={logoSrc(eu.cliente.logo)} nome={eu.cliente.nome} tamanho={52} className="!rounded-2xl" />
        <div className="min-w-0">
          <p className="p-h3 break-words">{eu.nome}</p>
          <p className="text-[13.5px] text-ink-2 break-all font-mono">{eu.login}</p>
          <p className="p-miudo">{eu.cliente.nome}</p>
        </div>
      </section>
      <p className="p-miudo mt-2">{eu.equipe ? 'O nome e o e-mail são os do seu usuário no Ingline Gestão.' : 'Para mudar o nome ou o login, fale com o suporte.'}</p>

      {eu.equipe ? (
        // a senha da equipe é a do Gestor: troca lá (e o portal acompanha)
        <section className="p-superficie p-4 sm:p-5 mt-6 flex gap-3">
          <span className="p-azulejo p-azulejo-claro" aria-hidden><KeyRound size={19} /></span>
          <div className="min-w-0">
            <h2 className="p-h3">A senha é a do Ingline Gestão</h2>
            <p className="p-texto mt-1">Você entrou com o seu login da equipe. Para trocar a senha (ou ligar o código de 6 dígitos), use o Gestor, em <Link className="link" to="/conta">Minha conta</Link>: o portal acompanha.</p>
          </div>
        </section>
      ) : (
        <form className="p-superficie p-4 sm:p-6 mt-6 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (regras.every((r) => r.ok)) trocar.mutate(); }}>
          <h2 className="p-h3">Trocar a senha</h2>
          <input type="text" autoComplete="username" value={eu.login} readOnly hidden />
          <CampoSenha id="conta-atual" rotulo="Senha atual" valor={atual} onChange={setAtual} autoComplete="current-password" />
          <CampoSenha id="conta-nova" rotulo="Senha nova" valor={nova} onChange={setNova} autoComplete="new-password" />
          <CampoSenha id="conta-confirmar" rotulo="Repita a senha nova" valor={confirmar} onChange={setConfirmar} autoComplete="new-password" />
          <RegrasDaSenha regras={regras} />
          {trocar.error && <p className="text-bad text-[14px]" role="alert">{mensagemErro(trocar.error)}</p>}
          <button className="btn-primary self-start" disabled={!atual || !regras.every((r) => r.ok) || trocar.isPending}>{trocar.isPending ? <Spinner className="!text-current" /> : 'Salvar a senha nova'}</button>
          {/* 1.9, decisão 0045: a senha fica guardada para o suporte ajudar quando a pessoa esquecer — e a pessoa sabe disso */}
          <p className="p-miudo">O suporte da Ingline também vê esta senha, para te ajudar se você esquecer. Não use a mesma senha de outros lugares.</p>
        </form>
      )}

      <button type="button" className="btn-secondary mt-6" onClick={() => sair.mutate()} disabled={sair.isPending}><LogOut size={16} aria-hidden /> Sair do portal</button>
    </div>
  );
}
