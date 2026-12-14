/**
 * Checklist de perfil completo do Número: logo, descrição, horário,
 * endereço e site. O pacote @4zap/whatsapp não lê o perfil comercial
 * (business profile) da Conta, então a conferência é manual, guardada
 * por Conta na tabela `perfis_numero` (migração 0008).
 */

export const ITENS_CHECKLIST_PERFIL = [
  { chave: 'logo', rotulo: 'Logo' },
  { chave: 'descricao', rotulo: 'Descrição' },
  { chave: 'horario', rotulo: 'Horário' },
  { chave: 'endereco', rotulo: 'Endereço' },
  { chave: 'site', rotulo: 'Site' },
] as const;

export type ChaveItemPerfil = (typeof ITENS_CHECKLIST_PERFIL)[number]['chave'];

export type ChecklistPerfil = Record<ChaveItemPerfil, boolean>;

export function checklistVazio(): ChecklistPerfil {
  return { logo: false, descricao: false, horario: false, endereco: false, site: false };
}

export function perfilCompleto(checklist: ChecklistPerfil): boolean {
  return ITENS_CHECKLIST_PERFIL.every((item) => checklist[item.chave]);
}

/** Rótulos dos itens ainda não conferidos, na ordem do checklist. */
export function itensFaltando(checklist: ChecklistPerfil): string[] {
  return ITENS_CHECKLIST_PERFIL.filter((item) => !checklist[item.chave]).map(
    (item) => item.rotulo,
  );
}
