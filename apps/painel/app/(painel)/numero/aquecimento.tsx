'use client';

import { useState } from 'react';
import { Botao, Etiqueta } from '@/components/ui';
import { ETAPAS, type OrigemNumero } from '@/lib/aquecimento/trajetoria';
import type { DadosAquecimento } from '@/lib/numero/tipos';
import { ErroPedido, pedirJson } from '@/lib/painel/pedir-json';
import estilos from './numero.module.css';

function PerguntaDaConexao({ aoComecar }: { aoComecar: () => void }) {
  const [resposta, setResposta] = useState<OrigemNumero | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);

  async function comecar() {
    if (!resposta) return;
    setEnviando(true);
    try {
      await pedirJson(
        '/api/numero/aquecimento',
        { resposta },
        { erroPadrao: 'Não foi possível começar a trajetória.' },
      );
      aoComecar();
    } catch (falha) {
      setMensagem(
        falha instanceof ErroPedido ? falha.message : 'Não foi possível falar com o servidor.',
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <fieldset className={estilos.conexao}>
        <legend className={estilos.conexaoTitulo}>Pergunta da conexão</legend>
        <p className={estilos.conexaoTexto}>
          Antes de conectar ao 4zap, este Número já conversava com clientes no WhatsApp Business?
        </p>
        <div className={estilos.conexaoOpcoes}>
          <label className="check-line">
            <input
              type="radio"
              name="resposta-conexao"
              checked={resposta === 'novo'}
              onChange={() => setResposta('novo')}
            />
            Número novo
          </label>
          <label className="check-line">
            <input
              type="radio"
              name="resposta-conexao"
              checked={resposta === 'usado'}
              onChange={() => setResposta('usado')}
            />
            Número já usado
          </label>
        </div>
      </fieldset>
      <p className={estilos.conexaoTexto}>
        O painel confere a resposta com a qualidade e o limite da Meta e com o histórico de envios.
        Na dúvida, o Número segue como novo.
      </p>
      <div className={estilos.acao}>
        <Botao
          variante="primario"
          disabled={!resposta || enviando}
          pendente={enviando}
          onClick={() => void comecar()}
        >
          {enviando ? 'Começando…' : 'Começar trajetória'}
        </Botao>
      </div>
      {mensagem ? (
        <p className="ui-field-error" role="alert">
          {mensagem}
        </p>
      ) : null}
    </>
  );
}

export function SecaoAquecimento({
  aquecimento,
  aoMudar,
}: {
  aquecimento: DadosAquecimento;
  aoMudar: () => void;
}) {
  const { resumo } = aquecimento;
  return (
    <section className="perfil-block" aria-labelledby="titulo-aquecimento">
      <div className="perfil-block-head">
        <h2 id="titulo-aquecimento">Trajetória de aquecimento</h2>
      </div>
      <p className="ui-metric-hint">
        O 4zap não usa maturadores: o aquecimento é uso humano e envio em degraus.
      </p>
      {resumo === null ? (
        <PerguntaDaConexao aoComecar={aoMudar} />
      ) : (
        <>
          <p className={estilos.status}>
            {resumo.origem === 'usado' ? 'Número já usado' : 'Número novo'} · dia {resumo.dia} da
            trajetória
          </p>
          <p
            className={estilos.hoje}
            role={resumo.parado ? 'alert' : undefined}
            aria-label="O que fazer hoje"
            data-parado={resumo.parado ? '' : undefined}
          >
            O que fazer hoje: {resumo.oQueFazerHoje}
          </p>
          <div className={estilos.tabelaWrap}>
            <table className={`tb ${estilos.tabelaEtapas ?? ''}`} aria-label="Etapas da trajetória">
              <thead>
                <tr>
                  <th scope="col">Dias</th>
                  <th scope="col">Etapa</th>
                  <th scope="col">O que fazer</th>
                </tr>
              </thead>
              <tbody>
                {ETAPAS.map((etapa) => {
                  const atual = etapa.id === resumo.etapa.id;
                  return (
                    <tr key={etapa.id} aria-current={atual ? 'step' : undefined}>
                      <td data-rotulo="Dias">
                        <span>{etapa.dias}</span>
                      </td>
                      <td data-rotulo="Etapa">
                        <span className={estilos.valorEtapa}>
                          <strong>{etapa.titulo}</strong>
                          {atual ? <Etiqueta tom="marca">Etapa atual</Etiqueta> : null}
                        </span>
                      </td>
                      <td data-rotulo="O que fazer">
                        <span>{etapa.oQueFazer}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
