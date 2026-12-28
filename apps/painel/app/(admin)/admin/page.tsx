import Link from 'next/link';
import { CabecalhoPagina, Cartao, Etiqueta } from '@/components/ui';
import { exigirAdminOuNotFound } from '@/lib/admin/guarda';
import { listarContas } from '@/lib/admin/servidor';
import AcoesConta from './acoes-conta';
import estilos from './admin.module.css';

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
    <div className="ui-page" data-page="admin">
      <CabecalhoPagina
        titulo="Admin da plataforma"
        descricao="Todas as Contas. Bloquear uma Conta tira o painel dela do ar e deixa os envios parados."
        acoes={
          <Link href="/hoje" className="ui-button">
            Voltar ao painel
          </Link>
        }
      />
      <Cartao className={estilos.cartao ?? ''}>
        {contas.length === 0 ? (
          <p className={estilos.vazio}>Nenhuma Conta cadastrada.</p>
        ) : (
          <div className={estilos.tabelaWrap}>
            <table className={estilos.tabela}>
              <thead>
                <tr>
                  <th scope="col">Conta</th>
                  <th scope="col">Criada em</th>
                  <th scope="col">Usuários</th>
                  <th scope="col">Campanhas ativas</th>
                  <th scope="col">Envios 24h</th>
                  <th scope="col">Status</th>
                  <th scope="col">Busca de CNPJ (IA)</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {contas.map((conta) => {
                  const buscaLigada = conta.recursos.includes('busca_cnpj');
                  return (
                    <tr key={conta.id}>
                      <td data-rotulo="Conta">
                        <strong>{conta.nome}</strong>
                      </td>
                      <td data-rotulo="Criada em">{formatarData(conta.criadoEm)}</td>
                      <td data-rotulo="Usuários">{conta.usuarios}</td>
                      <td data-rotulo="Campanhas ativas">{conta.campanhasAtivas}</td>
                      <td data-rotulo="Envios 24h">{conta.enviosUltimas24h}</td>
                      <td data-rotulo="Status">
                        <span className={estilos.celulaStatus}>
                          {conta.bloqueada ? (
                            <>
                              <Etiqueta tom="perigo">Bloqueada</Etiqueta>
                              {conta.bloqueadaEm ? (
                                <span className={estilos.detalhe}>
                                  desde {formatarData(conta.bloqueadaEm)}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <Etiqueta tom="sucesso">Ativa</Etiqueta>
                          )}
                        </span>
                      </td>
                      <td data-rotulo="Busca de CNPJ (IA)">
                        <span className={estilos.celulaStatus}>
                          <Etiqueta tom={buscaLigada ? 'info' : 'neutro'}>
                            {buscaLigada ? 'Ligada' : 'Desligada'}
                          </Etiqueta>
                        </span>
                      </td>
                      <td className={estilos.celulaAcoes} data-rotulo="Ações">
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
          </div>
        )}
      </Cartao>
    </div>
  );
}
