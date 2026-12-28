'use client';

import { useRef, useState } from 'react';
import { Etiqueta } from '@/components/ui';
import {
  ITENS_CHECKLIST_PERFIL,
  itensFaltando,
  perfilCompleto,
  type ChecklistPerfil,
  type ChaveItemPerfil,
} from '@/lib/protecoes/perfil';
import { alternarItemPerfil, contarItensMarcados, reverterItemSeAinda } from '@/lib/numero/tela';
import estilos from './numero.module.css';

interface PerfilWhatsAppProps {
  perfilInicial: ChecklistPerfil;
}

export function PerfilWhatsApp({ perfilInicial }: PerfilWhatsAppProps) {
  const [perfil, setPerfil] = useState<ChecklistPerfil>(perfilInicial);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const perfilRef = useRef<ChecklistPerfil>(perfilInicial);
  const filaRef = useRef<Promise<void>>(Promise.resolve());
  const pendentesRef = useRef(0);
  const ultimoErroRef = useRef<string | null>(null);

  function alternar(chave: ChaveItemPerfil) {
    const valorAnterior = perfilRef.current[chave];
    const proximo = alternarItemPerfil(perfilRef.current, chave);
    const valorAplicado = proximo[chave];
    perfilRef.current = proximo;
    setPerfil(proximo);
    setMensagem(null);
    setErro(null);
    ultimoErroRef.current = null;
    pendentesRef.current += 1;

    const salvar = async () => {
      let salvou = false;
      try {
        const resposta = await fetch('/api/numero/perfil', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(perfilRef.current),
        });
        const corpo = (await resposta.json().catch(() => ({}))) as { erros?: string[] };
        if (!resposta.ok) {
          throw new Error(corpo.erros?.[0] ?? 'Não foi possível salvar.');
        }
        salvou = true;
      } catch (falha) {
        const texto =
          falha instanceof TypeError
            ? 'Não foi possível falar com o servidor.'
            : falha instanceof Error
              ? falha.message
              : 'Não foi possível salvar.';
        ultimoErroRef.current = texto;
        setErro(texto);
        const revertido = reverterItemSeAinda(
          perfilRef.current,
          chave,
          valorAplicado,
          valorAnterior,
        );
        if (revertido !== perfilRef.current) {
          perfilRef.current = revertido;
          setPerfil(revertido);
        }
      } finally {
        pendentesRef.current -= 1;
        if (salvou && pendentesRef.current === 0 && ultimoErroRef.current === null) {
          setMensagem('Checklist salvo.');
        }
      }
    };

    filaRef.current = filaRef.current.then(salvar, salvar);
  }

  const faltando = itensFaltando(perfil);

  return (
    <section className="perfil-block" aria-labelledby="titulo-perfil">
      <div className="perfil-block-head">
        <h2 id="titulo-perfil">Perfil no WhatsApp</h2>
        <Etiqueta>{contarItensMarcados(perfil)} de 5</Etiqueta>
      </div>
      <p className="ui-metric-hint">
        Confira no app WhatsApp Business e marque o que já está preenchido.{' '}
        {perfilCompleto(perfil) ? 'Perfil completo.' : `Falta: ${faltando.join(', ')}.`}
      </p>
      <fieldset className={estilos.checklist} aria-label="Checklist do perfil">
        {ITENS_CHECKLIST_PERFIL.map((item) => (
          <label key={item.chave} className="check-line">
            <input
              type="checkbox"
              checked={perfil[item.chave]}
              onChange={() => alternar(item.chave)}
            />
            {item.rotulo}
          </label>
        ))}
      </fieldset>
      {erro ? (
        <p className={`ui-field-error ${estilos.erro}`} role="alert">
          {erro}
        </p>
      ) : null}
      {mensagem ? (
        <p className={estilos.status} role="status">
          {mensagem}
        </p>
      ) : null}
    </section>
  );
}
