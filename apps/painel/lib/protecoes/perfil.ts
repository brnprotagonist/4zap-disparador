/**
 * Checklist de perfil completo do Número (spec: logo, descrição, horário,
 * endereço e site). O @4zap/whatsapp não lê o perfil comercial, então a
 * pessoa marca cada item à mão (tabela perfis_numero, migration 0008).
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

export function itensFaltando(checklist: ChecklistPerfil): string[] {
  return ITENS_CHECKLIST_PERFIL.filter((item) => !checklist[item.chave]).map((item) => item.rotulo);
}

/** Lê o checklist de um corpo JSON qualquer: só `true` marca o item. */
export function checklistDeCorpo(corpo: unknown): ChecklistPerfil {
  const registro =
    typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>) : {};
  const checklist = checklistVazio();
  for (const item of ITENS_CHECKLIST_PERFIL) checklist[item.chave] = registro[item.chave] === true;
  return checklist;
}
