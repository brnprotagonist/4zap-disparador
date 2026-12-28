'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  Aviso,
  Botao,
  CabecalhoPagina,
  Campo,
  Etiqueta,
  ListaLinhas,
  Vazio,
  type TomEtiqueta,
} from '@/components/ui';
import {
  apresentarStatus,
  categoriaFoiReclassificada,
  fotoImpedeEnvio,
  mensagemFotoPendente,
  rotuloCategoria,
  textoPareceOferta,
  type StatusFotoPrevia,
  type TomStatus,
} from '@/lib/modelos/apresentacao';
import { OPCOES_TIPO, classificarErros, type CampoFormulario } from '@/lib/modelos/formulario';
import type { ModeloGuardado } from '@/lib/modelos/tipos';
import {
  FRASE_SAIDA,
  LIMITE_LEGENDA,
  garantirFraseSaida,
  validarModelo,
} from '@/lib/modelos/validacao';
import { ErroPedido, pedirJson } from '@/lib/painel/pedir-json';
import { PrevisualizacaoModelo } from './previsualizacao';
import estilos from './modelos.module.css';

const AVISO_BALOES =
  'Aviso: cada balão de marketing é cobrado separado. Para quem nunca respondeu, o 2º balão pode voltar com o erro 131049 (limite de marketing por pessoa da Meta).';

const EXPLICACAO_MODELO = `Crie a mensagem com foto no topo e o texto completo na legenda (até ${LIMITE_LEGENDA} caracteres), sem botões. Marketing nunca se disfarça de utilidade: texto de promoção ou oferta não pode ser salvo como utilidade — utilidade é só assunto de pedido (orçamento enviado, pedido confirmado, entrega), e o servidor recusa o resto.`;

const TOM_ETIQUETA: Record<TomStatus, TomEtiqueta> = {
  sucesso: 'sucesso',
  info: 'info',
  perigo: 'perigo',
  aviso: 'aviso',
};

type ErrosCampo = Partial<Record<CampoFormulario, string>>;

export function PainelModelos({ contaNome }: { contaNome: string }) {
  const [modelos, setModelos] = useState<ModeloGuardado[] | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [avisoLista, setAvisoLista] = useState<string | null>(null);
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState<'marketing' | 'utilidade'>('marketing');
  const [imagemUrl, setImagemUrl] = useState('');
  const [statusFoto, setStatusFoto] = useState<StatusFotoPrevia>('sem-url');
  const [legenda, setLegenda] = useState('');
  const [temBalao2, setTemBalao2] = useState(false);
  const [temBalao3, setTemBalao3] = useState(false);
  const [balao2, setBalao2] = useState('');
  const [balao3, setBalao3] = useState('');
  const [errosCampo, setErrosCampo] = useState<ErrosCampo>({});
  const [errosGerais, setErrosGerais] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);

  async function carregar() {
    setCarregando(true);
    setErroLista(null);
    try {
      const corpo = await pedirJson('/api/modelos', undefined, {
        erroPadrao: 'Não foi possível carregar as mensagens.',
      });
      const lista = Array.isArray(corpo.modelos) ? (corpo.modelos as ModeloGuardado[]) : [];
      setModelos(lista);
      setAvisoLista(typeof corpo.aviso === 'string' ? corpo.aviso : null);
      setSelecionadoId((atual) =>
        atual && lista.some((modelo) => modelo.id === atual) ? atual : (lista[0]?.id ?? null),
      );
    } catch (falha) {
      setErroLista(
        falha instanceof ErroPedido ? falha.message : 'Não foi possível falar com o servidor.',
      );
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  const textosParaOferta = [legenda, temBalao2 ? balao2 : '', temBalao3 ? balao3 : ''];
  const pareceOferta = textoPareceOferta(categoria, textosParaOferta);

  const modeloSelecionado =
    modelos === null
      ? null
      : (modelos.find((modelo) => modelo.id === selecionadoId) ?? modelos[0] ?? null);
  const idSelecionado = modeloSelecionado?.id ?? null;

  function limparFormulario() {
    setNome('');
    setCategoria('marketing');
    setImagemUrl('');
    setStatusFoto('sem-url');
    setLegenda('');
    setTemBalao2(false);
    setTemBalao3(false);
    setBalao2('');
    setBalao3('');
    setErrosCampo({});
    setErrosGerais([]);
  }

  function mudarImagemUrl(valor: string) {
    setImagemUrl(valor);
    setStatusFoto(valor.trim().length > 0 ? 'carregando' : 'sem-url');
    setErrosCampo((atuais) => {
      if (!atuais.foto) return atuais;
      const { foto: _foto, ...resto } = atuais;
      return resto;
    });
  }

  function abrirFormulario() {
    limparFormulario();
    setToast(null);
    setCriando(true);
  }

  function cancelar() {
    limparFormulario();
    setCriando(false);
  }

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErrosCampo({});
    setErrosGerais([]);

    const legendaFinal = legenda.trim().length > 0 ? garantirFraseSaida(legenda) : '';
    if (legendaFinal !== legenda) setLegenda(legendaFinal);

    const validacao = validarModelo({
      nome,
      categoria,
      imagemUrl,
      legenda: legendaFinal,
      balao2: temBalao2 ? balao2 : '',
      balao3: temBalao3 ? balao3 : '',
    });
    if (imagemUrl.trim().length > 0 && fotoImpedeEnvio(statusFoto)) {
      const avisoFoto = mensagemFotoPendente(imagemUrl, statusFoto);
      const classificados = classificarErros(
        validacao.ok ? [avisoFoto ?? 'A foto do cabeçalho não abriu.'] : validacao.erros,
      );
      setErrosCampo(classificados.campos);
      setErrosGerais(classificados.gerais);
      return;
    }
    if (!validacao.ok) {
      const classificados = classificarErros(validacao.erros);
      setErrosCampo(classificados.campos);
      setErrosGerais(classificados.gerais);
      return;
    }

    setEnviando(true);
    try {
      const corpo = await pedirJson(
        '/api/modelos',
        {
          nome: validacao.valor.nome,
          categoria: validacao.valor.categoria,
          imagemUrl: validacao.valor.imagemUrl,
          legenda: validacao.valor.legenda,
          balao2: validacao.valor.balao2 ?? '',
          balao3: validacao.valor.balao3 ?? '',
        },
        { erroPadrao: 'Não foi possível enviar a mensagem para aprovação.' },
      );
      const novo = corpo.modelo as ModeloGuardado | undefined;
      if (!novo) {
        const classificados = classificarErros([
          'Não foi possível enviar a mensagem para aprovação.',
        ]);
        setErrosCampo(classificados.campos);
        setErrosGerais(classificados.gerais);
        return;
      }
      setModelos((atuais) => [novo, ...(atuais ?? [])]);
      setSelecionadoId(novo.id);
      setCriando(false);
      limparFormulario();
      setToast(
        novo.simulado
          ? 'Mensagem criada em modo de teste.'
          : 'Enviada para aprovação da Meta.',
      );
    } catch (falha) {
      if (falha instanceof ErroPedido) {
        const classificados = classificarErros(
          falha.erros.length > 0 ? falha.erros : [falha.message],
        );
        setErrosCampo(classificados.campos);
        setErrosGerais(classificados.gerais);
        return;
      }
      setErrosGerais(['Não foi possível falar com o servidor. Tente de novo.']);
    } finally {
      setEnviando(false);
    }
  }

  const previa = criando
    ? {
        imagemUrl,
        legenda,
        balao2: temBalao2 ? balao2 : '',
        balao3: temBalao3 ? balao3 : '',
      }
    : modeloSelecionado
      ? {
          imagemUrl: modeloSelecionado.imagemUrl,
          legenda: modeloSelecionado.legenda,
          balao2: modeloSelecionado.balao2 ?? '',
          balao3: modeloSelecionado.balao3 ?? '',
        }
      : { imagemUrl: '', legenda: '', balao2: '', balao3: '' };

  const mostrarAcaoNova = !criando && !carregando && !erroLista && (modelos?.length ?? 0) > 0;

  return (
    <div className="ui-page" data-page="mensagens">
      <CabecalhoPagina
        titulo="Mensagens"
        acoes={
          mostrarAcaoNova ? (
            <Botao variante="primario" icone="mais" onClick={abrirFormulario}>
              Nova mensagem
            </Botao>
          ) : undefined
        }
      />

      <Aviso texto={toast} tom="sucesso" />

      {avisoLista ? <p role="alert">{avisoLista}</p> : null}

      <div className="msgs">
        <div className={estilos.colunaLista}>
          {carregando ? (
            <p role="status">Carregando…</p>
          ) : erroLista ? (
            <Vazio
              tom="erro"
              icone="alerta"
              titulo="Não foi possível carregar as mensagens"
              descricao={<span role="alert">{erroLista}</span>}
              acoes={<Botao onClick={() => void carregar()}>Tentar de novo</Botao>}
            />
          ) : criando ? (
            <form className="perfil-block" onSubmit={aoEnviar} noValidate>
              <p className={estilos.explicacao}>{EXPLICACAO_MODELO}</p>

              <Campo
                rotulo="Nome"
                htmlFor="nome-modelo"
                dica="letras minúsculas, números e _, sem espaços"
                erro={errosCampo.nome}
              >
                <input
                  id="nome-modelo"
                  className="ui-input"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="promocoes_outubro"
                />
              </Campo>

              <Campo rotulo="Tipo" htmlFor="tipo-modelo" erro={errosCampo.tipo}>
                <select
                  id="tipo-modelo"
                  className="ui-select"
                  value={categoria}
                  onChange={(e) =>
                    setCategoria(e.target.value === 'utilidade' ? 'utilidade' : 'marketing')
                  }
                >
                  {OPCOES_TIPO.map((opcao) => (
                    <option key={opcao.valor} value={opcao.valor}>
                      {opcao.rotulo}
                    </option>
                  ))}
                </select>
              </Campo>

              {pareceOferta ? (
                <p className="ui-field-error" role="alert">
                  Isto parece oferta. Escolha o tipo Marketing.
                </p>
              ) : null}

              <Campo
                rotulo="Texto"
                htmlFor="texto-modelo"
                dica={`${legenda.trim().length}/${LIMITE_LEGENDA} caracteres`}
                erro={errosCampo.texto}
              >
                <textarea
                  id="texto-modelo"
                  className="ui-textarea"
                  rows={6}
                  maxLength={LIMITE_LEGENDA}
                  value={legenda}
                  onChange={(e) => setLegenda(e.target.value)}
                />
              </Campo>
              <div>
                <Botao
                  variante="fantasma"
                  tamanho="pequeno"
                  onClick={() => setLegenda((texto) => garantirFraseSaida(texto))}
                >
                  Adicionar frase de saída discreta
                </Botao>
                <p className={estilos.hint}>A mensagem termina com: “{FRASE_SAIDA}”</p>
              </div>

              <Campo
                rotulo="URL da foto do cabeçalho"
                htmlFor="imagem-modelo"
                dica="Foto do cabeçalho obrigatória: URL pública http(s)."
                erro={errosCampo.foto ?? mensagemFotoPendente(imagemUrl, statusFoto)}
              >
                <input
                  id="imagem-modelo"
                  className="ui-input"
                  type="url"
                  value={imagemUrl}
                  onChange={(e) => mudarImagemUrl(e.target.value)}
                  placeholder="https://exemplo.com/foto.jpg"
                />
              </Campo>

              <details className={estilos.maisCampos}>
                <summary>Foto e mais balões</summary>
                <div className={estilos.maisCamposConteudo}>
                  <div>
                    <label className={estilos.checkLabel} htmlFor="tem-balao2">
                      <input
                        id="tem-balao2"
                        type="checkbox"
                        checked={temBalao2}
                        onChange={(e) => {
                          const marcado = e.target.checked;
                          setTemBalao2(marcado);
                          if (!marcado) {
                            setTemBalao3(false);
                            setBalao3('');
                          }
                        }}
                      />
                      Adicionar 2º balão (opcional)
                    </label>
                    {temBalao2 ? (
                      <div className={estilos.campoInterno}>
                        <Campo
                          rotulo="Texto do 2º balão"
                          htmlFor="balao2-modelo"
                          erro={errosCampo.balao2}
                        >
                          <textarea
                            id="balao2-modelo"
                            className="ui-textarea"
                            rows={3}
                            maxLength={LIMITE_LEGENDA}
                            value={balao2}
                            onChange={(e) => setBalao2(e.target.value)}
                          />
                        </Campo>
                      </div>
                    ) : null}
                  </div>

                  {temBalao2 ? (
                    <div>
                      <label className={estilos.checkLabel} htmlFor="tem-balao3">
                        <input
                          id="tem-balao3"
                          type="checkbox"
                          checked={temBalao3}
                          onChange={(e) => setTemBalao3(e.target.checked)}
                        />
                        Adicionar 3º balão (opcional)
                      </label>
                      {temBalao3 ? (
                        <div className={estilos.campoInterno}>
                          <Campo
                            rotulo="Texto do 3º balão"
                            htmlFor="balao3-modelo"
                            erro={errosCampo.balao3}
                          >
                            <textarea
                              id="balao3-modelo"
                              className="ui-textarea"
                              rows={3}
                              maxLength={LIMITE_LEGENDA}
                              value={balao3}
                              onChange={(e) => setBalao3(e.target.value)}
                            />
                          </Campo>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {temBalao2 ? <p className={estilos.aviso}>{AVISO_BALOES}</p> : null}
                </div>
              </details>

              <p className={estilos.hint}>Sem botões.</p>

              {errosGerais.length > 0 ? (
                <ul className={estilos.listaErros} role="alert">
                  {errosGerais.map((erro) => (
                    <li key={erro}>{erro}</li>
                  ))}
                </ul>
              ) : null}

              <div className={estilos.botoesForm}>
                <Botao
                  type="submit"
                  variante="primario"
                  icone="enviar"
                  pendente={enviando}
                  disabled={
                    enviando ||
                    pareceOferta ||
                    (imagemUrl.trim().length > 0 && fotoImpedeEnvio(statusFoto))
                  }
                >
                  {enviando ? 'Enviando…' : 'Enviar para aprovação'}
                </Botao>
                <Botao variante="fantasma" onClick={cancelar}>
                  Cancelar
                </Botao>
              </div>
            </form>
          ) : (modelos?.length ?? 0) === 0 ? (
            <Vazio
              icone="documento"
              titulo="Nenhuma mensagem ainda"
              descricao="Crie uma mensagem para enviar para aprovação da Meta."
              acoes={
                <Botao variante="primario" icone="mais" onClick={abrirFormulario}>
                  Nova mensagem
                </Botao>
              }
            />
          ) : (
            <ListaLinhas>
              {(modelos ?? []).map((modelo) => {
                const selecionado = modelo.id === idSelecionado;
                const status = apresentarStatus(modelo.status);
                return (
                  <li key={modelo.id}>
                    <button
                      type="button"
                      className={selecionado ? 'ui-list-row sel' : 'ui-list-row'}
                      aria-pressed={selecionado}
                      onClick={() => setSelecionadoId(modelo.id)}
                    >
                      <span className="ui-list-main">
                        <span className="ui-list-title">{modelo.nome}</span>
                      </span>
                      <Etiqueta tom={TOM_ETIQUETA[status.tom]}>{status.rotulo}</Etiqueta>
                    </button>
                  </li>
                );
              })}
            </ListaLinhas>
          )}
        </div>

        <div className={estilos.colunaPrevia}>
          <PrevisualizacaoModelo
            contaNome={contaNome}
            {...previa}
            aoMudarStatusImagem={criando ? setStatusFoto : undefined}
          />

          {modeloSelecionado && !criando ? (
            <section className={estilos.detalhes} aria-label="Detalhes da mensagem">
              <h2>{modeloSelecionado.nome}</h2>
              <p>
                Status:{' '}
                <Etiqueta tom={TOM_ETIQUETA[apresentarStatus(modeloSelecionado.status).tom]}>
                  {apresentarStatus(modeloSelecionado.status).rotulo}
                </Etiqueta>
                {modeloSelecionado.simulado ? ' (simulado no sandbox)' : ''}
              </p>
              <p>
                Categoria aprovada: {rotuloCategoria(modeloSelecionado.categoriaAprovada)} ·
                Categoria escolhida: {rotuloCategoria(modeloSelecionado.categoria)}
              </p>
              {categoriaFoiReclassificada(modeloSelecionado) ? (
                <p role="alert">
                  A Meta reclassificou esta mensagem: categoria aprovada{' '}
                  {rotuloCategoria(modeloSelecionado.categoriaAprovada)}, diferente da categoria
                  escolhida ({rotuloCategoria(modeloSelecionado.categoria)}).
                </p>
              ) : null}
              {modeloSelecionado.simulado ? (
                <p>Modo de teste: a mensagem não foi enviada para a Meta.</p>
              ) : null}
              {modeloSelecionado.balao2 ? <p>{AVISO_BALOES}</p> : null}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
