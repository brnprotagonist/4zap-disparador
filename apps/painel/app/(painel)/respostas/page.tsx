import { redirect } from 'next/navigation';
import { ehRotuloOptOut, ROTULOS_RESPOSTA } from '@/lib/respostas/classificador';
import { carregarCaixaDeRespostas } from '@/lib/respostas/servidor';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';
import type { RespostaGuardada } from '@/lib/respostas/tipos';

// A página renderiza no servidor, e a Vercel roda em UTC.
const FUSO_BRASILIA = { timeZone: 'America/Sao_Paulo' } as const;

export const dynamic = 'force-dynamic';

function rotuloDaResposta(resposta: RespostaGuardada): string {
  if (resposta.classificacao === null) return 'aguardando classificação';
  return ROTULOS_RESPOSTA[resposta.classificacao];
}

export default async function PaginaRespostas() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }
  const conta = await obterContaIdDoUsuario(usuario.id);

  const { respostas, avisos, erroCarregar } = await carregarCaixaDeRespostas(conta);

  return (
    <>
      <h1>Respostas</h1>
      <p>
        Caixa de entrada só de leitura: aqui aparecem as mensagens que as empresas mandaram de
        volta. Não há envio de texto livre nesta aba — quem responde é você, pelo app WhatsApp
        Business no celular, no número da conversa. Respostas como “sair”, “parar” ou “não tenho
        interesse” entram sozinhas em “não aceitou contato”, sem nenhuma mensagem de volta.
      </p>

      {erroCarregar ? <p role="alert">{erroCarregar}</p> : null}

      {avisos.length > 0 ? (
        <section aria-label="Avisos de pausa">
          <h2>Avisos de pausa</h2>
          <ul role="alert">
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

      <section aria-label="Mensagens recebidas">
        <h2>Mensagens recebidas</h2>
        {respostas.length === 0 && !erroCarregar ? (
          <p>Nenhuma resposta recebida ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Quem</th>
                <th>Empresa</th>
                <th>Mensagem</th>
                <th>Hora</th>
                <th>Campanha</th>
                <th>Classificação</th>
              </tr>
            </thead>
            <tbody>
              {respostas.map((resposta) => (
                <tr key={resposta.id}>
                  <td>{resposta.telefoneE164}</td>
                  <td>{resposta.razaoSocial || '—'}</td>
                  <td>{resposta.texto || '(sem texto)'}</td>
                  <td>{new Date(resposta.recebidaEm).toLocaleString('pt-BR', FUSO_BRASILIA)}</td>
                  <td>{resposta.nomeCampanha ?? '—'}</td>
                  <td>
                    {rotuloDaResposta(resposta)}
                    {resposta.classificacao !== null && ehRotuloOptOut(resposta.classificacao)
                      ? ' — entrou em “não aceitou contato”'
                      : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
