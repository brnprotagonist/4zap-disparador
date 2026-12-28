import type { Metadata } from 'next';
import PainelCampanhas from './painel-campanhas';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Disparos — 4zap',
};

export default async function PaginaCampanhas({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const parametros = await searchParams;
  const abrirNovoInicial = parametros.novo === '1';
  const listaInicial =
    typeof parametros.lista === 'string' && parametros.lista.length > 0 ? parametros.lista : null;

  return <PainelCampanhas abrirNovoInicial={abrirNovoInicial} listaInicial={listaInicial} />;
}
