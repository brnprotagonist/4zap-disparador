import { redirect } from 'next/navigation';
import { CabecalhoPagina, Vazio } from '@/components/ui';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { hojeEmBrasilia } from '@/lib/painel/datas';
import { linhaDeAvisoPausa } from '@/lib/respostas/conversas';
import { carregarCaixaDeRespostas } from '@/lib/respostas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { CaixaRespostas } from './caixa-respostas';
import estilos from './respostas.module.css';

export const dynamic = 'force-dynamic';

export default async function PaginaRespostas({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }
  const conta = await obterContaIdDoUsuario(usuario.id);
  const parametros = await searchParams;
  const idBruto = Array.isArray(parametros.id) ? parametros.id[0] : parametros.id;
  const idInicial = typeof idBruto === 'string' && idBruto.length > 0 ? idBruto : null;

  const { respostas, avisos, erroCarregar } = await carregarCaixaDeRespostas(conta);
  const hoje = hojeEmBrasilia(new Date());

  return (
    <div className={`ui-page ${estilos.pagina}`} data-page="conversas">
      <CabecalhoPagina titulo="Respostas" />

      {erroCarregar ? (
        <Vazio
          tom="erro"
          icone="alerta"
          titulo="Não foi possível carregar as respostas"
          descricao={
            <span role="alert" className="ui-field-error">
              {erroCarregar}
            </span>
          }
        />
      ) : (
        <>
          {avisos.length > 0 ? (
            <section className={estilos.avisoPausa} role="alert" aria-label="Avisos de pausa">
              {avisos.map((aviso) => (
                <p key={aviso.campanhaId}>{linhaDeAvisoPausa(aviso)}</p>
              ))}
            </section>
          ) : null}
          <CaixaRespostas respostas={respostas} idInicial={idInicial} hoje={hoje} />
        </>
      )}
    </div>
  );
}
