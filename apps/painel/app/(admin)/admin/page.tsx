import { exigirAdminOuNotFound } from '@/lib/admin/guarda';
import { listarContas } from '@/lib/admin/servidor';
import AcoesConta from './acoes-conta';

export const dynamic = 'force-dynamic';

const FORMATO_DATA = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function formatarData(iso: string): string {
  return FORMATO_DATA.format(new Date(iso));
}

export default async function PaginaAdmin() {
  // O layout não roda de novo a cada navegação interna: a página confere também.
  await exigirAdminOuNotFound();
  const contas = await listarContas();

  return (
    <>
      <h1>Admin da plataforma</h1>
      <p>Todas as Contas. Bloquear uma Conta tira o painel dela do ar e deixa os envios parados.</p>
      <table>
        <thead>
          <tr>
            <th>Conta</th>
            <th>Criada em</th>
            <th>Usuários</th>
            <th>Campanhas ativas</th>
            <th>Envios 24h</th>
            <th>Status</th>
            <th>Busca de CNPJ (IA)</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          {contas.map((conta) => {
            const buscaLigada = conta.recursos.includes('busca_cnpj');
            return (
              <tr key={conta.id}>
                <td>{conta.nome}</td>
                <td>{formatarData(conta.criadoEm)}</td>
                <td>{conta.usuarios}</td>
                <td>{conta.campanhasAtivas}</td>
                <td>{conta.enviosUltimas24h}</td>
                <td>
                  {conta.bloqueada && conta.bloqueadaEm
                    ? `Bloqueada desde ${formatarData(conta.bloqueadaEm)}`
                    : conta.bloqueada
                      ? 'Bloqueada'
                      : 'Ativa'}
                </td>
                <td>{buscaLigada ? 'Ligada' : 'Desligada'}</td>
                <td>
                  <AcoesConta
                    contaId={conta.id}
                    nome={conta.nome}
                    bloqueada={conta.bloqueada}
                    buscaLigada={buscaLigada}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {contas.length === 0 ? <p>Nenhuma Conta cadastrada.</p> : null}
    </>
  );
}
