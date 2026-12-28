'use client';

import { useState } from 'react';
import { Icone, iniciaisDoNome } from '@/components/ui';
import {
  baloesDaPrevia,
  TEXTO_FOTO_NAO_ENCONTRADA,
  type StatusFotoPrevia,
} from '@/lib/modelos/apresentacao';
import estilos from './modelos.module.css';

type EstadoImagem = 'carregando' | 'carregada' | 'erro';

/**
 * A imagem é checada no próprio navegador: se não abrir, mostra um bloco
 * neutro no lugar do ícone quebrado e avisa o formulário pelo callback.
 */
function ImagemDoBalao({
  url,
  aoMudarStatus,
}: {
  url: string;
  aoMudarStatus?: ((status: StatusFotoPrevia) => void) | undefined;
}) {
  const [estado, setEstado] = useState<EstadoImagem>('carregando');

  if (estado === 'erro') {
    return (
      <span className={estilos.fotoNaoEncontrada} role="img" aria-label={TEXTO_FOTO_NAO_ENCONTRADA}>
        {TEXTO_FOTO_NAO_ENCONTRADA}
      </span>
    );
  }

  return (
    <img
      src={url}
      alt="Foto do cabeçalho da mensagem"
      className={estilos.imagem}
      onLoad={() => {
        setEstado('carregada');
        aoMudarStatus?.('carregada');
      }}
      onError={() => {
        setEstado('erro');
        aoMudarStatus?.('erro');
      }}
    />
  );
}

/**
 * Prévia de como o Modelo chega no celular: foto + texto do 1º balão e os
 * balões extras preenchidos. O cabeçalho mostra o nome da Conta da sessão.
 */
export function PrevisualizacaoModelo({
  contaNome,
  imagemUrl,
  legenda,
  balao2,
  balao3,
  aoMudarStatusImagem,
}: {
  contaNome: string;
  imagemUrl: string;
  legenda: string;
  balao2: string;
  balao3: string;
  aoMudarStatusImagem?: ((status: StatusFotoPrevia) => void) | undefined;
}) {
  const baloes = baloesDaPrevia({ imagemUrl, legenda, balao2, balao3 });

  return (
    <section aria-labelledby="titulo-previa-modelo">
      <h2 id="titulo-previa-modelo" className="sr-only">
        Prévia — como chega no celular
      </h2>
      <div className="wa" role="group" aria-label="Prévia no WhatsApp" data-testid="previa-celular">
        <div className="wa-head">
          <span className="wa-back" aria-hidden="true">
            <Icone nome="seta-esquerda" />
          </span>
          <span
            className="wa-avatar"
            aria-hidden="true"
            style={{ color: '#1650D0', fontWeight: 800, fontSize: 14 }}
          >
            {iniciaisDoNome(contaNome)}
          </span>
          <div className="wa-id">
            <strong>{contaNome}</strong>
            <span>Conta comercial</span>
          </div>
        </div>
        <div className="wa-body">
          <span className="wa-day">Hoje</span>
          {baloes.map((balao, indice) => (
            <div
              key={`${indice}-${balao.texto.slice(0, 12)}`}
              className={`wa-msg tail ${estilos.msg}`}
              data-dir="in"
            >
              {balao.imagemUrl ? (
                <ImagemDoBalao
                  key={balao.imagemUrl}
                  url={balao.imagemUrl}
                  aoMudarStatus={aoMudarStatusImagem}
                />
              ) : null}
              <span className={`wa-text ${estilos.texto}`} style={{ whiteSpace: 'pre-line' }}>
                {balao.texto.length > 0 ? balao.texto : 'Texto do balão aparece aqui.'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
