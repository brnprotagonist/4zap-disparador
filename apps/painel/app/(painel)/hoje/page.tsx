import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Icone, Vazio } from '@/components/ui';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import {
  dataEmBrasilia,
  fraseDePendencias,
  lerPeriodo,
  montarMetricas,
  PERIODOS,
  saudacaoEmBrasilia,
} from '@/lib/painel/hoje';
import { obterMetricas, type Metricas } from '@/lib/painel/metricas';
import { obterResumoPainel } from '@/lib/painel/resumo';
import type { ResumoPainel } from '@/lib/painel/tipos';
import { getUsuarioAtual } from '@/lib/supabase/server';
import estilos from './hoje.module.css';
import { Pendencias } from './pendencias';

export const dynamic = 'force-dynamic';

function EstadoDeErro({ mensagem }: { mensagem: string }) {
  return (
    <div className="ui-page" data-page="hoje">
      <Vazio
        tom="erro"
        icone="alerta"
        titulo="Não foi possível carregar o Hoje"
        descricao={
          <span role="alert" className="ui-field-error">
            {mensagem}
          </span>
        }
      />
    </div>
  );
}

export default async function PaginaHoje({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }

  const parametros = await searchParams;
  const periodo = lerPeriodo(parametros.periodo);
  const abrirPendencias = parametros.pendencias === '1';

  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao !== 'ok') {
    return (
      <EstadoDeErro
        mensagem={
          conta.situacao === 'bloqueada' ? MENSAGEM_CONTA_BLOQUEADA : 'Usuário sem conta vinculada.'
        }
      />
    );
  }

  const agora = new Date();
  let resumo: ResumoPainel;
  let metricas: Metricas;
  try {
    [resumo, metricas] = await Promise.all([
      obterResumoPainel(conta.contaId, agora),
      obterMetricas(conta.contaId, periodo, agora),
    ]);
  } catch (causa) {
    return (
      <EstadoDeErro
        mensagem={
          causa instanceof Error && causa.message
            ? causa.message
            : 'Não foi possível carregar o Hoje.'
        }
      />
    );
  }

  const cartoes = montarMetricas({ metricas, periodo, limiteHoje: resumo.limiteHoje });

  return (
    <div className="ui-page" data-page="hoje">
      <div className="today-hero">
        <span className="date">
          <Icone nome="sol" /> {dataEmBrasilia(agora)}
        </span>
        <div className="today-hero-row">
          <h1>
            {saudacaoEmBrasilia(agora)} <em>{fraseDePendencias(resumo.pendencias.length)}</em>
          </h1>
          <Link
            href="/campanhas?novo=1"
            className="ui-button"
            data-variant="primary"
            data-size="lg"
          >
            <Icone nome="enviar" /> Novo disparo
          </Link>
        </div>
      </div>

      <section className="ui-section" aria-label="Como foi">
        <div className="ui-section-head">
          <h2 className="ui-section-title">Como foi</h2>
          <div className="ui-tablist" role="group" aria-label="Período">
            {PERIODOS.map((opcao) => (
              <Link
                key={opcao.valor}
                href={`/hoje?periodo=${opcao.valor}`}
                className={`ui-tab ${estilos.abaPeriodo}`}
                aria-current={periodo === opcao.valor ? 'page' : undefined}
              >
                {opcao.rotulo}
              </Link>
            ))}
          </div>
        </div>
        <div className="metrics">
          {cartoes.map((cartao) => (
            <div className="ui-metric" key={cartao.chave}>
              <span className="ui-metric-label">{cartao.rotulo}</span>
              <span className="ui-metric-value">{cartao.valor}</span>
              <span className="ui-metric-hint">{cartao.dica}</span>
            </div>
          ))}
        </div>
      </section>

      <Pendencias resumo={resumo} abrirInicial={abrirPendencias} />
    </div>
  );
}
