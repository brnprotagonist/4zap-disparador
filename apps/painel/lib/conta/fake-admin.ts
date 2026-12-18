// Helper de teste: não é importado por código de produção, só por *.test.ts.
// Cliente administrativo falso só para testes dos resolvedores de Conta:
// responde conta_usuarios (vínculo) e contas (bloqueio) a partir de um cenário.
export interface CenarioConta {
  vinculo: { conta_id: string } | null;
  bloqueada: boolean;
  falhaNoBloqueio?: boolean;
}

export function clienteAdminFalso(cenario: CenarioConta) {
  return {
    from(tabela: string) {
      const consulta = {
        select: () => consulta,
        eq: () => consulta,
        limit: () => consulta,
        maybeSingle: async () => {
          if (tabela === 'conta_usuarios') return { data: cenario.vinculo, error: null };
          if (cenario.falhaNoBloqueio) return { data: null, error: { message: 'timeout' } };
          return { data: { bloqueada: cenario.bloqueada }, error: null };
        },
      };
      return consulta;
    },
  };
}
