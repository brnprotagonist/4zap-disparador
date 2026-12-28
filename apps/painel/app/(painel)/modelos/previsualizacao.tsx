'use client';

import { Icone, iniciaisDoNome } from '@/components/ui';
import { baloesDaPrevia } from '@/lib/modelos/apresentacao';
import estilos from './modelos.module.css';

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
}: {
  contaNome: string;
  imagemUrl: string;
  legenda: string;
  balao2: string;
  balao3: string;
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
                <img
                  src={balao.imagemUrl}
                  alt="Foto do cabeçalho do modelo"
                  className={estilos.imagem}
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
