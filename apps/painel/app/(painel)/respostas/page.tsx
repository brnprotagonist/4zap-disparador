import { redirect } from 'next/navigation';
import { CabecalhoPagina, Vazio } from '@/components/ui';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { hojeEmBrasilia } from '@/lib/painel/datas';
import { carregarCaixaDeRespostas } from '@/lib/respostas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { CaixaRespostas } from './caixa-respostas';
import estilos from './respostas.module.css';

// A página renderiza no servidor, e a Vercel roda em UTC.
const FUSO_BRASILIA = { timeZone: 'America/Sao_Paulo' } as const;

const TEXTO_SO_LEITURA =
  'Caixa de entrada só de leitura: aqui aparecem as mensagens que as empresas mandaram de volta. Não há envio de texto livre nesta aba — quem responde é você, pelo app WhatsApp Business no celular, no número da conversa. Respostas como “sair”, “parar” ou “não tenho interesse” entram sozinhas em “não aceitou contato”, sem nenhuma mensagem de volta.';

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
    <div className="ui-page" data-page="conversas">
      <CabecalhoPagina titulo="Respostas" descricao={TEXTO_SO_LEITURA} />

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
            <section className={`ui-section ${estilos.avisoBloco}`} aria-label="Avisos de pausa">
              <h2 className="ui-section-title">Avisos de pausa</h2>
              <ul role="alert" className={estilos.listaAvisos}>
                {avisos.map((aviso) => (
                  <li key={aviso.campanhaId}>
                    <strong>{aviso.nomeCampanha}</strong>
                    {aviso.codigoErro !== null ? ` (erro ${aviso.codigoErro})` : ''}: {aviso.aviso}
                    {aviso.pausaEm
                      ? ` — pausou em ${new Date(aviso.pausaEm).toLocaleString('pt-BR', FUSO_BRASILIA)}`
                      : ''}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <CaixaRespostas respostas={respostas} idInicial={idInicial} hoje={hoje} />
        </>
      )}
    </div>
  );
}
