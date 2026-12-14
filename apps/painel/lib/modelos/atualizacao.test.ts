import { criarCanalKapso, type FuncaoFetch } from '@4zap/whatsapp';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { atualizarModelosPendentes } from './atualizacao';
import reclassificado from './fixtures/modelo-reclassificado.json' with { type: 'json' };
import type { ModeloGuardado } from './tipos';

function modelo(
  extra: Partial<ModeloGuardado> & Pick<ModeloGuardado, 'id' | 'nome'>,
): ModeloGuardado {
  return {
    categoria: 'utilidade',
    categoriaAprovada: 'utilidade',
    status: 'pendente',
    simulado: false,
    imagemUrl: 'https://exemplo.com/foto.jpg',
    legenda: 'Seu orçamento está pronto. Se não for do seu interesse, é só me avisar.',
    balao2: null,
    balao3: null,
    criadoEm: '2026-12-14T12:00:00.000Z',
    ...extra,
  };
}

function criarSupabaseFalso() {
  const atualizacoes: Array<{
    valores: Record<string, unknown>;
    filtros: Array<[string, string]>;
  }> = [];
  const cliente = {
    from(tabela: string) {
      expect(tabela).toBe('modelos');
      return {
        update(valores: Record<string, unknown>) {
          const registro = { valores, filtros: [] as Array<[string, string]> };
          atualizacoes.push(registro);
          const builder = {
            eq(coluna: string, valor: string) {
              registro.filtros.push([coluna, valor]);
              return builder;
            },
            then<T>(resolver: (resposta: { error: null }) => T) {
              return Promise.resolve(resolver({ error: null }));
            },
          };
          return builder;
        },
      };
    },
  };
  return { supabase: cliente as unknown as SupabaseClient, atualizacoes };
}

function criarCanal(modo: 'sandbox' | 'producao') {
  const buscar = vi.fn<FuncaoFetch>(
    async () =>
      new Response(JSON.stringify(reclassificado), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  );
  const canal = criarCanalKapso({
    chaveApi: 'chave-de-teste',
    idNumeroTelefone: '123',
    idContaWhatsApp: '456',
    modo,
    buscar,
  });
  return { canal, buscar };
}

const MODELOS = [
  modelo({ id: 'm-1', nome: 'aviso_pedido' }),
  modelo({ id: 'm-2', nome: 'rascunho_sandbox', simulado: true }),
  modelo({ id: 'm-3', nome: 'oferta_embalagens', status: 'aprovado', categoria: 'marketing' }),
];

describe('atualizarModelosPendentes', () => {
  it('grava status e categoria reclassificada (utilidade → marketing) só da Conta', async () => {
    const { canal, buscar } = criarCanal('producao');
    const { supabase, atualizacoes } = criarSupabaseFalso();

    const modelos = await atualizarModelosPendentes(
      supabase,
      'conta-1',
      canal,
      'producao',
      MODELOS,
    );

    expect(buscar).toHaveBeenCalledTimes(1);
    expect(String(buscar.mock.calls[0]?.[0])).toContain('name=aviso_pedido');
    expect(atualizacoes).toEqual([
      {
        valores: expect.objectContaining({ status: 'aprovado', categoria_aprovada: 'marketing' }),
        filtros: [
          ['conta_id', 'conta-1'],
          ['id', 'm-1'],
        ],
      },
    ]);
    expect(modelos[0]).toMatchObject({ status: 'aprovado', categoriaAprovada: 'marketing' });
    expect(modelos.slice(1)).toEqual(MODELOS.slice(1));
  });

  it('no Modo sandbox não chama a rede nem grava nada', async () => {
    const { canal, buscar } = criarCanal('sandbox');
    const { supabase, atualizacoes } = criarSupabaseFalso();

    const modelos = await atualizarModelosPendentes(supabase, 'conta-1', canal, 'sandbox', MODELOS);

    expect(buscar).toHaveBeenCalledTimes(0);
    expect(atualizacoes).toEqual([]);
    expect(modelos).toEqual(MODELOS);
  });

  it('leitura que falha deixa o Modelo como está', async () => {
    const { supabase, atualizacoes } = criarSupabaseFalso();
    const { canal } = criarCanal('producao');
    vi.spyOn(canal, 'lerModelo').mockRejectedValue(new Error('rede fora'));

    const modelos = await atualizarModelosPendentes(
      supabase,
      'conta-1',
      canal,
      'producao',
      MODELOS,
    );

    expect(atualizacoes).toEqual([]);
    expect(modelos).toEqual(MODELOS);
  });
});
