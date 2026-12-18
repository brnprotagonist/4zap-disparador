'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  FRASE_SAIDA,
  LIMITE_LEGENDA,
  garantirFraseSaida,
  termosPromocionaisEm,
} from '@/lib/modelos/validacao';
import type { ModeloGuardado } from '@/lib/modelos/tipos';
import { PrevisualizacaoModelo } from './previsualizacao';

const AVISO_BALOES =
  'Aviso: cada balão de marketing é cobrado separado. Para quem nunca respondeu, o 2º balão pode voltar com o erro 131049 (limite de marketing por pessoa da Meta).';

export default function PaginaModelos() {
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState<'marketing' | 'utilidade'>('marketing');
  const [imagemUrl, setImagemUrl] = useState('');
  const [legenda, setLegenda] = useState('');
  const [temBalao2, setTemBalao2] = useState(false);
  const [temBalao3, setTemBalao3] = useState(false);
  const [balao2, setBalao2] = useState('');
  const [balao3, setBalao3] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const [ultimo, setUltimo] = useState<ModeloGuardado | null>(null);
  const [modelos, setModelos] = useState<ModeloGuardado[]>([]);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const resposta = await fetch('/api/modelos');
        if (!resposta.ok) return;
        const corpo = (await resposta.json()) as { modelos?: ModeloGuardado[] };
        if (ativo && Array.isArray(corpo.modelos)) setModelos(corpo.modelos);
      } catch {
        // Sem lista guardada por enquanto: o formulário continua utilizável.
      }
    })();
    return () => {
      ativo = false;
    };
  }, []);

  const termosPromocionais =
    categoria === 'utilidade'
      ? termosPromocionaisEm([legenda, temBalao2 ? balao2 : '', temBalao3 ? balao3 : ''].join(' '))
      : [];

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErros([]);
    const legendaFinal = garantirFraseSaida(legenda);
    setLegenda(legendaFinal);
    setEnviando(true);
    try {
      const resposta = await fetch('/api/modelos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: nome.trim(),
          categoria,
          imagemUrl: imagemUrl.trim(),
          legenda: legendaFinal,
          balao2: temBalao2 ? balao2.trim() : '',
          balao3: temBalao3 ? balao3.trim() : '',
        }),
      });
      const corpo = (await resposta.json()) as { modelo?: ModeloGuardado; erros?: string[] };
      if (!resposta.ok || !corpo.modelo) {
        setErros(corpo.erros ?? ['Não foi possível enviar o modelo para aprovação.']);
        return;
      }
      setUltimo(corpo.modelo);
      setModelos((atuais) => [corpo.modelo as ModeloGuardado, ...atuais]);
    } catch {
      setErros(['Não foi possível falar com o servidor. Tente de novo.']);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <h1>Modelos</h1>
      <p>
        Crie o modelo com foto no topo e o texto completo na legenda (até {LIMITE_LEGENDA}{' '}
        caracteres), sem botões. Marketing nunca se disfarça de utilidade: texto de promoção ou
        oferta não pode ser salvo como utilidade — utilidade é só assunto de pedido (orçamento
        enviado, pedido confirmado, entrega), e o servidor recusa o resto.
      </p>

      <form onSubmit={aoEnviar}>
        <p>
          <label htmlFor="nome-modelo">Nome do modelo</label>{' '}
          <input
            id="nome-modelo"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="promocoes_outubro"
          />{' '}
          <span>letras minúsculas, números e _, sem espaços</span>
        </p>

        <fieldset>
          <legend>Categoria</legend>
          <label>
            <input
              type="radio"
              name="categoria"
              value="marketing"
              checked={categoria === 'marketing'}
              onChange={() => setCategoria('marketing')}
            />{' '}
            Marketing
          </label>{' '}
          <label>
            <input
              type="radio"
              name="categoria"
              value="utilidade"
              checked={categoria === 'utilidade'}
              onChange={() => setCategoria('utilidade')}
            />{' '}
            Utilidade
          </label>
        </fieldset>
        {termosPromocionais.length > 0 ? (
          <p role="alert">
            Este texto tem cara de promoção/oferta ({termosPromocionais.join(', ')}) e não pode ser
            utilidade. Marque como marketing.
          </p>
        ) : null}

        <p>
          <label htmlFor="imagem-modelo">URL da foto do cabeçalho</label>{' '}
          <input
            id="imagem-modelo"
            type="url"
            value={imagemUrl}
            onChange={(e) => setImagemUrl(e.target.value)}
            placeholder="https://exemplo.com/foto.jpg"
          />
        </p>

        <p>
          <label htmlFor="legenda-modelo">Legenda do 1º balão</label>{' '}
          <span>
            {legenda.trim().length}/{LIMITE_LEGENDA} caracteres
          </span>
          <br />
          <textarea
            id="legenda-modelo"
            value={legenda}
            onChange={(e) => setLegenda(e.target.value)}
            rows={5}
            cols={60}
            maxLength={LIMITE_LEGENDA}
          />
          <br />
          <button type="button" onClick={() => setLegenda((texto) => garantirFraseSaida(texto))}>
            Adicionar frase de saída discreta
          </button>{' '}
          <span>O modelo termina com: “{FRASE_SAIDA}”</span>
        </p>

        <p>
          <label>
            <input
              type="checkbox"
              checked={temBalao2}
              onChange={(e) => {
                setTemBalao2(e.target.checked);
                if (!e.target.checked) {
                  setTemBalao3(false);
                  setBalao3('');
                }
              }}
            />{' '}
            Adicionar 2º balão (opcional)
          </label>
          {temBalao2 ? (
            <>
              <br />
              <label htmlFor="balao2-modelo">Texto do 2º balão</label>{' '}
              <textarea
                id="balao2-modelo"
                value={balao2}
                onChange={(e) => setBalao2(e.target.value)}
                rows={3}
                cols={60}
                maxLength={LIMITE_LEGENDA}
              />
            </>
          ) : null}
        </p>

        {temBalao2 ? (
          <p>
            <label>
              <input
                type="checkbox"
                checked={temBalao3}
                onChange={(e) => setTemBalao3(e.target.checked)}
              />{' '}
              Adicionar 3º balão (opcional)
            </label>
            {temBalao3 ? (
              <>
                <br />
                <label htmlFor="balao3-modelo">Texto do 3º balão</label>{' '}
                <textarea
                  id="balao3-modelo"
                  value={balao3}
                  onChange={(e) => setBalao3(e.target.value)}
                  rows={3}
                  cols={60}
                  maxLength={LIMITE_LEGENDA}
                />
              </>
            ) : null}
          </p>
        ) : null}

        {temBalao2 ? <p>{AVISO_BALOES}</p> : null}

        <p>Sem botões.</p>

        {erros.length > 0 ? (
          <ul role="alert">
            {erros.map((erro) => (
              <li key={erro}>{erro}</li>
            ))}
          </ul>
        ) : null}

        <button type="submit" disabled={enviando}>
          {enviando ? 'Enviando…' : 'Enviar modelo para aprovação'}
        </button>
      </form>

      <PrevisualizacaoModelo
        imagemUrl={imagemUrl}
        legenda={legenda}
        balao2={temBalao2 ? balao2 : ''}
        balao3={temBalao3 ? balao3 : ''}
      />

      {ultimo ? (
        <section aria-label="Resultado do envio">
          <h2>Modelo enviado para aprovação</h2>
          <p>
            Status: {ultimo.status} · Categoria aprovada: {ultimo.categoriaAprovada ?? '—'} ·
            Categoria escolhida: {ultimo.categoria}
          </p>
          {ultimo.simulado ? (
            <p>
              Modo sandbox: criação simulada, nenhuma chamada à Kapso/Meta foi feita. A criação real
              na Meta precisa de autorização do Brian.
            </p>
          ) : null}
        </section>
      ) : null}

      <section aria-label="Modelos guardados">
        <h2>Modelos guardados</h2>
        {modelos.length === 0 ? (
          <p>Nenhum modelo guardado ainda.</p>
        ) : (
          <ul>
            {modelos.map((modelo) => (
              <li key={modelo.id}>
                {modelo.nome} — status: {modelo.status} · categoria aprovada:{' '}
                {modelo.categoriaAprovada ?? '—'} · categoria: {modelo.categoria}
                {modelo.simulado ? ' (simulado no sandbox)' : ''}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
