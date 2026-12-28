/**
 * Submissão de um Modelo ao canal de WhatsApp (@4zap/whatsapp).
 *
 * No Modo sandbox (KAPSO_MODO=sandbox) a criação é simulada: nenhuma
 * chamada de rede acontece e o status guardado é simulado. Fora do sandbox
 * a criação real passa pelo canal — criar um Modelo na Meta exige
 * autorização explícita do Brian, por isso este caminho só roda quando o
 * servidor está configurado em produção.
 *
 * Só o 1º balão (foto no topo + legenda) vira o Modelo aprovado pela Meta.
 * O 2º e o 3º balão são opcionais e ficam guardados: cada balão de
 * marketing é cobrado separado e enviado depois, na Campanha.
 */

import type { CanalWhatsApp, CategoriaModelo, ModoCanal, StatusModelo } from '@4zap/whatsapp';
import { IDIOMA_MODELO, type ModeloValidado } from './validacao';

export interface ResultadoSubmissao {
  simulado: boolean;
  status: StatusModelo;
  /** Categoria solicitada; em produção, substituída pela aprovada pela Meta. */
  categoriaSolicitada: ModeloValidado['categoria'];
  categoriaAprovada: CategoriaModelo;
  idExterno: string | null;
}

export async function submeterModelo(
  canal: CanalWhatsApp | null,
  modo: ModoCanal,
  modelo: ModeloValidado,
): Promise<ResultadoSubmissao> {
  if (modo === 'sandbox') {
    // Simulação: o canal nem é consultado (zero chamadas de rede). Sem Meta
    // para aprovar, nasce aprovado; o claim da fila só libera `aprovado`.
    return {
      simulado: true,
      status: 'aprovado',
      categoriaSolicitada: modelo.categoria,
      categoriaAprovada: modelo.categoria,
      idExterno: null,
    };
  }

  if (canal === null) {
    // Detalhe técnico só no código: faltam KAPSO_API_KEY, KAPSO_PHONE_NUMBER_ID
    // e KAPSO_WABA_ID no ambiente do servidor.
    throw new Error('Canal de WhatsApp não configurado para enviar mensagens reais nesta conta.');
  }

  const criado = await canal.criarModelo({
    nome: modelo.nome,
    categoria: modelo.categoria,
    idioma: IDIOMA_MODELO,
    corpo: modelo.legenda,
    imagemExemplo: modelo.imagemUrl,
  });

  // A categoria que vale é a que a Meta aprovou, não a solicitada.
  let categoriaAprovada: CategoriaModelo = modelo.categoria;
  let status: StatusModelo = criado.status;
  try {
    const info = await canal.lerModelo(modelo.nome);
    categoriaAprovada = info.categoria;
    status = info.status;
  } catch {
    // Criação aceita mas leitura falhou: mantém a categoria solicitada.
  }

  return {
    simulado: false,
    status,
    categoriaSolicitada: modelo.categoria,
    categoriaAprovada,
    idExterno: criado.id,
  };
}
