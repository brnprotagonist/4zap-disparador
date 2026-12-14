import { describe, expect, it, vi } from 'vitest';
import { criarCanalKapso, type CanalWhatsApp } from '@4zap/whatsapp';
import { submeterModelo } from './servico.ts';
import { FRASE_SAIDA, type ModeloValidado } from './validacao.ts';

const modelo: ModeloValidado = {
  nome: 'promocoes_outubro',
  categoria: 'marketing',
  imagemUrl: 'https://exemplo.com/foto.jpg',
  legenda: `Conheça nossa linha de embalagens. ${FRASE_SAIDA}`,
  balao2: null,
  balao3: null,
};

describe('submeterModelo', () => {
  it('no Modo sandbox simula a criação sem nenhuma chamada de rede (fetch = 0)', async () => {
    const buscar = vi.fn(async () => new Response('{}', { status: 200 }));
    const canal = criarCanalKapso({
      chaveApi: 'chave-de-teste',
      idNumeroTelefone: '123',
      idContaWhatsApp: '456',
      modo: 'sandbox',
      buscar,
    });

    const resultado = await submeterModelo(canal, 'sandbox', modelo);

    expect(buscar).toHaveBeenCalledTimes(0);
    expect(resultado.simulado).toBe(true);
    expect(resultado.status).toBe('pendente');
    expect(resultado.categoriaAprovada).toBe('marketing');
    expect(resultado.idExterno).toBeNull();
  });

  it('no Modo sandbox nem precisa de canal configurado', async () => {
    const resultado = await submeterModelo(null, 'sandbox', modelo);
    expect(resultado.simulado).toBe(true);
    expect(resultado.status).toBe('pendente');
  });

  it('em produção cria pelo canal e devolve status e categoria aprovada lidos da Meta', async () => {
    const criarModelo = vi.fn(async () => ({ id: 'ext-1', status: 'pendente' as const }));
    const lerModelo = vi.fn(async () => ({
      id: 'ext-1',
      nome: 'promocoes_outubro',
      idioma: 'pt_BR',
      status: 'aprovado' as const,
      categoria: 'marketing' as const,
      qualidade: 'verde' as const,
    }));
    const canal: CanalWhatsApp = {
      criarModelo,
      lerModelo,
      enviarModelo: vi.fn(),
      enviarTextoLivre: vi.fn(),
      enviarImagemLivre: vi.fn(),
      lerQualidadeNumero: vi.fn(),
      lerUsoMes: vi.fn(),
    };

    const resultado = await submeterModelo(canal, 'producao', modelo);

    expect(criarModelo).toHaveBeenCalledTimes(1);
    expect(criarModelo).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: 'promocoes_outubro',
        categoria: 'marketing',
        corpo: modelo.legenda,
        imagemExemplo: modelo.imagemUrl,
      }),
    );
    expect(resultado.simulado).toBe(false);
    expect(resultado.status).toBe('aprovado');
    expect(resultado.categoriaAprovada).toBe('marketing');
    expect(resultado.idExterno).toBe('ext-1');
  });

  it('em produção sem canal configurado falha sem fingir envio', async () => {
    await expect(submeterModelo(null, 'producao', modelo)).rejects.toThrow('não configurado');
  });
});
