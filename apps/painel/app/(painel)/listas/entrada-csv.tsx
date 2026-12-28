'use client';

import { Campo } from '@/components/ui';

interface EntradaCsvProps {
  idArquivo: string;
  idTexto: string;
  texto: string;
  aoMudarTexto: (texto: string) => void;
  dica?: string;
}

const DICA_PADRAO = 'Colunas: cnpj, razao_social, celular';

export function EntradaCsv({ idArquivo, idTexto, texto, aoMudarTexto, dica }: EntradaCsvProps) {
  async function aoEscolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    aoMudarTexto(await arquivo.text());
  }

  return (
    <>
      <Campo rotulo="Arquivo CSV" htmlFor={idArquivo} dica={dica ?? DICA_PADRAO}>
        <input
          id={idArquivo}
          className="ui-input"
          type="file"
          accept=".csv,text/csv"
          onChange={(evento) => void aoEscolherArquivo(evento.target.files?.[0])}
        />
      </Campo>
      <Campo rotulo="Texto da planilha CSV" htmlFor={idTexto}>
        <textarea
          id={idTexto}
          className="ui-textarea"
          rows={4}
          value={texto}
          onChange={(evento) => aoMudarTexto(evento.target.value)}
          placeholder={'cnpj,razao_social,celular\n11222333000181,Empresa Exemplo,(11) 98765-4321'}
        />
      </Campo>
    </>
  );
}

export const AJUDA_COLUNAS_CSV =
  'Colunas: cnpj, razao_social, celular (e, se quiser, nome_fantasia, cidade, uf, situacao, mei). O telefone é normalizado para E.164 e só celular é aceito.';
