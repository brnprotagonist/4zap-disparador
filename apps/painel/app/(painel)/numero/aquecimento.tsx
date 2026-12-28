'use client';

import { useState } from 'react';
import { ETAPAS, type OrigemNumero } from '@/lib/aquecimento/trajetoria';
import type { DadosAquecimento } from '@/lib/numero/tipos';
import { ROTULOS_QUALIDADE } from '@/lib/protecoes/qualidade';
import estilos from './numero.module.css';

export function SinaisDoNumero({ sinais }: { sinais: DadosAquecimento['sinais'] }) {
  return (
    <section className={estilos.secao} aria-labelledby="titulo-sinais">
      <h2 id="titulo-sinais">Sinais do Número</h2>
      <dl>
        <dt>Limite diário</dt>
        <dd>
          {sinais.limiteDiario === 0
            ? 'Nenhuma empresa hoje'
            : `${sinais.limiteDiario} empresas por dia`}
        </dd>
        <dt>Dias seguidos de envio</dt>
        <dd>{sinais.diasSeguidosDeEnvio ?? 'não lido'}</dd>
        <dt>Qualidade</dt>
        <dd>{sinais.qualidade ? ROTULOS_QUALIDADE[sinais.qualidade] : 'não lida'}</dd>
      </dl>
    </section>
  );
}

function PerguntaDaConexao({ aoComecar }: { aoComecar: () => void }) {
  const [resposta, setResposta] = useState<OrigemNumero | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);

  async function comecar() {
    if (!resposta) return;
    setEnviando(true);
    try {
      const retorno = await fetch('/api/numero/aquecimento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resposta }),
      });
      const corpo = (await retorno.json()) as { erros?: string[] };
      if (!retorno.ok) {
        setMensagem(corpo.erros?.[0] ?? 'Não foi possível começar a trajetória.');
        return;
      }
      aoComecar();
    } catch {
      setMensagem('Não foi possível falar com o servidor.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <fieldset>
        <legend>Pergunta da conexão</legend>
        <p>
          Antes de conectar ao 4zap, este Número já conversava com clientes no WhatsApp Business?
        </p>
        <label>
          <input
            type="radio"
            name="resposta-conexao"
            checked={resposta === 'novo'}
            onChange={() => setResposta('novo')}
          />{' '}
          Número novo
        </label>
        <label>
          <input
            type="radio"
            name="resposta-conexao"
            checked={resposta === 'usado'}
            onChange={() => setResposta('usado')}
          />{' '}
          Número já usado
        </label>
      </fieldset>
      <p>
        O painel confere a resposta com a qualidade e o limite da Meta e com o histórico de envios.
        Na dúvida, o Número segue como novo.
      </p>
      <button type="button" disabled={!resposta || enviando} onClick={() => void comecar()}>
        {enviando ? 'Começando…' : 'Começar trajetória'}
      </button>
      {mensagem ? <p role="alert">{mensagem}</p> : null}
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
    <section className={estilos.secao} aria-labelledby="titulo-aquecimento">
      <h2 id="titulo-aquecimento">Trajetória de aquecimento</h2>
      <p>
        O 4zap não usa maturadores (robôs que conversam entre chips próprios): isso é engajamento
        falso e viola os termos do WhatsApp. O aquecimento é uso humano e envio em degraus.
      </p>
      {resumo === null ? (
        <PerguntaDaConexao aoComecar={aoMudar} />
      ) : (
        <>
          <p>
            {resumo.origem === 'usado' ? 'Número já usado' : 'Número novo'} · dia {resumo.dia} da
            trajetória · etapa: <strong>{resumo.etapa.titulo}</strong>
            {resumo.degrau !== null ? ` · degrau de ${resumo.degrau}` : ''}
          </p>
          <p role={resumo.parado ? 'alert' : undefined} aria-label="O que fazer hoje">
            O que fazer hoje: {resumo.oQueFazerHoje}
          </p>
          <p>
            A fila nunca passa do limite de hoje:{' '}
            {resumo.limiteDiario === 0
              ? 'nenhuma empresa sai pelo painel.'
              : `até ${resumo.limiteDiario} empresas.`}
          </p>
          <div className={estilos.tabelaWrap}>
            <table aria-label="Etapas da trajetória">
              <thead>
                <tr>
                  <th>Dias</th>
                  <th>Etapa</th>
                  <th>O que fazer</th>
                </tr>
              </thead>
              <tbody>
                {ETAPAS.map((etapa) => (
                  <tr
                    key={etapa.id}
                    aria-current={etapa.id === resumo.etapa.id ? 'step' : undefined}
                  >
                    <td>{etapa.dias}</td>
                    <td>{etapa.titulo}</td>
                    <td>{etapa.oQueFazer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
