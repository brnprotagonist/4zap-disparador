'use client';

import { ROTULOS_MOTIVO_RECUSA_CSV, type ResultadoAnaliseCsv } from '@/lib/listas/csv';
import { mascararTelefonesNoTexto } from '@/lib/listas/operacoes';
import { mascararTelefone } from '@/lib/telefone';
import estilos from './listas.module.css';

interface PreviaCsvProps {
  analise: ResultadoAnaliseCsv;
}

export function PreviaCsv({ analise }: PreviaCsvProps) {
  const aceitas = analise.aceitas;
  const recusadas = analise.recusadas;

  return (
    <div className={estilos.bloco}>
      <h3 className={estilos.tituloSecao}>Prévia da planilha</h3>
      <p>
        {analise.totalLinhas} linha(s): {aceitas.length} aceita(s), {recusadas.length} recusada(s).
      </p>

      {aceitas.length > 0 ? (
        <div className={estilos.tabelaWrap}>
          <table className={estilos.tabela}>
            <thead>
              <tr>
                <th>Razão social</th>
                <th>CNPJ</th>
                <th>Celular</th>
                <th>Cidade</th>
              </tr>
            </thead>
            <tbody>
              {aceitas.slice(0, 10).map((empresa) => (
                <tr key={empresa.cnpj}>
                  <td>{empresa.razaoSocial}</td>
                  <td>{empresa.cnpj}</td>
                  <td>{mascararTelefone(empresa.celular)}</td>
                  <td>{empresa.cidade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {recusadas.length > 0 ? (
        <>
          <h3 className={estilos.tituloSecao}>Linhas recusadas</h3>
          <div className={estilos.tabelaWrap}>
            <table className={estilos.tabela}>
              <thead>
                <tr>
                  <th>Linha</th>
                  <th>Motivo</th>
                  <th>Conteúdo</th>
                </tr>
              </thead>
              <tbody>
                {recusadas.map((recusada) => (
                  <tr key={`${recusada.linha}-${recusada.motivo}`}>
                    <td>{recusada.linha}</td>
                    <td>{ROTULOS_MOTIVO_RECUSA_CSV[recusada.motivo]}</td>
                    <td>{mascararTelefonesNoTexto(recusada.conteudo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
